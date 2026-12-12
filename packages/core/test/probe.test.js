import assert from "node:assert/strict"
import { test } from "node:test"
import { probeEffort, routeKey, mergeEvidence, freshEvidence } from "../src/probe.js"
import { readFileSync } from "node:fs"

test("standalone package probes match the maintained source", () => {
  const source = readFileSync(new URL("../src/probe.js", import.meta.url), "utf8")
  for (const name of ["opencode", "claude-code", "codex", "dsh", "antigravity"]) {
    const copy = readFileSync(new URL(`../../${name}/scripts/shared.mjs`, import.meta.url), "utf8")
    assert.equal(copy.slice(copy.indexOf("\n") + 1), source, name)
  }
})

test("every subset of current effort names is preserved without guessed intermediate levels", async () => {
  const original = globalThis.fetch
  const names = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent", "custom"]
  try {
    for (let mask = 1; mask < 1 << names.length; mask++) {
      const levels = names.filter((_, i) => mask & 1 << i)
      globalThis.fetch = async () => new Response(`effort invalid; valid levels: ${levels.join(", ")}`, { status: 400 })
      const result = await probeEffort({ baseURL: "https://test.invalid/v1", modelID: `fixture-${mask}` })
      assert.deepEqual(result.levels, levels, `subset ${mask}`)
    }
  } finally { globalThis.fetch = original }
})

test("schema enums, mixed acceptance, auth failures and unrelated errors never become support", async () => {
  const original = globalThis.fetch
  try {
    for (const [statuses, texts, source] of [
      [[400,400], ["unknown variant `x`, expected one of `low`, `high`", "unknown variant `y`, expected one of `low`, `high`"], "schema-enum"],
      [[400,200], ["effort invalid; valid levels: low, high", "{}"], "inconsistent"],
      [[400,400], ["effort invalid; valid levels: low, high", "effort invalid; valid levels: low, medium, high"], "inconsistent"],
      [[200,200], ["{}","{}"], "no-validation"],
      [[401], ["effort invalid; valid levels: low, high"], "http-401"],
      [[404,404], ["unknown model", "unknown model"], "http-404"],
    ]) {
      let i = 0
      globalThis.fetch = async () => new Response(texts[i], { status: statuses[i++] })
      const result = await probeEffort({ baseURL: "https://test.invalid/v1", modelID: "m" })
      assert.equal(result.source, source)
      assert.equal(result.levels, null)
    }
  } finally { globalThis.fetch = original }
})

test("evidence fingerprints routes and keeps original history timestamps on repeated failures", () => {
  const input = { baseURL: "https://one.test/v1", api: "openai", apiKey: "test-key", headers: { "x-route": "one" } }
  const route = routeKey(input)
  for (const diff of [{ baseURL: "https://two.test/v1" }, { api: "responses" }, { apiKey: "other" }, { headers: { "x-route": "two" } }]) assert.notEqual(routeKey({ ...input, ...diff }), route)
  assert.equal(routeKey({ ...input, baseURL: input.baseURL + "/" }), route)
  const old = { source: "validated", levels: ["low", "high"], at: 100, evidenceVersion: 3 }
  const fresh = { source: "no-validation", levels: null, at: 200, evidenceVersion: 3 }
  const kept = mergeEvidence(fresh, old, true)
  const again = mergeEvidence({ ...fresh, at: 300 }, kept, true)
  assert.deepEqual(again.historical, { source: "validated", levels: ["low", "high"], at: 100 })
  assert.equal(freshEvidence(again, 300), false)
  assert.equal(mergeEvidence(fresh, old, false).historical, undefined)
})
