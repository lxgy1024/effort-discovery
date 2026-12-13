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
      globalThis.fetch = async (_, options) => levels.includes(JSON.parse(options.body).reasoning_effort)
        ? Response.json({ choices: [{ message: { content: "ok" } }] })
        : new Response(`effort invalid; valid levels: ${levels.join(", ")}`, { status: 400 })
      const result = await probeEffort({ baseURL: "https://test.invalid/v1", modelID: `fixture-${mask}` })
      assert.deepEqual(result.levels, levels, `subset ${mask}`)
    }
  } finally { globalThis.fetch = original }
})

test("Chat declarations need a working positive control, including on migration", async t => {
  let response
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const value = JSON.parse(options.body).reasoning_effort
    if (value === "low") return response
    return new Response("valid levels: none, low, medium, high", { status: 400 })
  })
  const input = { baseURL: "https://one.test/v1", modelID: "proxy" }
  for (const [status, body, source] of [
    [400, { error: { message: "Unrecognized request argument supplied: reasoning_effort" } }, "inconsistent"],
    [429, { error: "rate limit" }, "http-429"],
    [200, { choices: [] }, "inconclusive"],
    [200, { error: "upstream", choices: [{}] }, "inconclusive"],
  ]) {
    response = Response.json(body, { status })
    const result = await probeEffort(input)
    assert.equal(result.source, source)
    assert.equal(result.levels, null)
    assert.equal(result.observations.length, 2)
    assert.equal(result.checks[0].status, status)
    assert.equal(freshEvidence(result), false)
  }
  response = Response.json({ choices: [{ message: { content: "ok" } }] })
  const result = await probeEffort(input)
  assert.equal(freshEvidence(result), true)
  assert.equal(freshEvidence({ ...result, checks: undefined }), false)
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

test("Responses candidate checks need two explicit rejections, a working baseline and conclusive replies", async t => {
  const input = { baseURL: "https://one.test/v1", api: "responses", modelID: "m", candidateLevels: ["none", "medium", "high"] }
  const sent = []
  let failure
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const value = JSON.parse(options.body).reasoning?.effort ?? "baseline"
    sent.push(value)
    if (failure === value) return Response.json({ error: "busy" }, { status: 503 })
    if (failure === "malformed" && value === "high") return Response.json({})
    if (value.startsWith("effort-discovery") || value === "medium") {
      return Response.json({ error: { message: `reasoning.effort invalid: ${value}` } }, { status: 400 })
    }
    return Response.json(value === "high" ? { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] } : { status: "completed", output: [] })
  })
  assert.equal((await probeEffort(input)).levels, null)
  assert.equal(sent.length, 2)
  const result = await probeEffort({ ...input, verifyCandidates: true })
  assert.equal(result.source, "candidate-tested")
  assert.deepEqual(result.levels, ["none", "high"])
  assert.deepEqual(result.checks.map(c => c.outcome), ["completed", "completed", "rejected", "incomplete", "rejected"])
  for (failure of ["baseline", "high", "malformed", "effort-discovery-invalid-final"]) {
    const partial = await probeEffort({ ...input, verifyCandidates: true })
    assert.equal(partial.source, "inconclusive")
    assert.equal(partial.levels, null)
  }
})

test("redacted Responses controls require a matching final rejection after the baseline and candidates", async t => {
  let finalOk = false
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const value = JSON.parse(options.body).reasoning?.effort
    if (value?.startsWith("effort-discovery") && !(finalOk && value.endsWith("final"))) {
      return Response.json({ error: { type: "invalid_request_error", message: "Upstream rejected the request as invalid [trace]" } }, { status: 400 })
    }
    return Response.json({ status: "incomplete", incomplete_details: { reason: "length" }, output: [] })
  })
  const input = { baseURL: "https://one.test/v1", api: "responses", modelID: "m", candidateLevels: ["low", "high"], verifyCandidates: true }
  assert.deepEqual((await probeEffort(input)).levels, ["low", "high"])
  finalOk = true
  assert.equal((await probeEffort(input)).levels, null)
})

test("duplicate sentinels and unrelated 400s cannot trigger a declaration or a paid ladder", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => new Response("invalid input", { status: 400 }))
  const input = { baseURL: "https://one.test/v1", api: "responses", modelID: "m", verifyCandidates: true }
  assert.equal((await probeEffort({ ...input, sentinels: ["same", "same"] })).levels, null)
  assert.equal((await probeEffort(input)).levels, null)
  assert.equal(mock.mock.callCount(), 2)
})
