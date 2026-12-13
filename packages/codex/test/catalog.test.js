import assert from "node:assert/strict"
import { test } from "node:test"
import { patchCatalog, probeCatalogEntry } from "../scripts/lib.mjs"
test("Codex 0.177 preserves none, ultra, persistent and custom values by exact slug", () => {
  const catalog = { models: ["provider/model", "other/model"].map(slug => ({ slug, default_reasoning_level: "medium", supported_reasoning_levels: [{ effort: "medium" }] })) }
  const levels = ["none", "low", "high", "ultra", "persistent", "custom"]
  const changes = patchCatalog(catalog, { "provider/model": { evidenceVersion: 3, api: "responses", source: "validated", at: 100, levels } }, 100)
  assert.equal(changes.length, 1)
  assert.deepEqual(catalog.models[0].supported_reasoning_levels.map(x => x.effort), levels)
  assert.equal(catalog.models[0].default_reasoning_level, "none")
  assert.equal(catalog.models[1].default_reasoning_level, "medium")
})
test("Codex refuses old, expired, unknown and Chat Completions evidence", () => {
  const good = { evidenceVersion: 3, api: "responses", source: "validated", at: 100, levels: ["high"] }
  for (const change of [{ evidenceVersion: 2 }, { api: "openai" }, { at: 101 }, { at: -30_000_000 }, { source: "no-validation" }, { levels: null }]) {
    const catalog = { models: [{ slug: "model", supported_reasoning_levels: [{ effort: "medium" }] }] }
    assert.deepEqual(patchCatalog(catalog, { model: { ...good, ...change } }, 100), [])
  }
})

test("Codex can verify two rejected native entries when arbitrary strings are normalized", async t => {
  const input = { baseURL: "https://gateway.test/v1", model: "provider/flash" }
  const native = ["low", "medium", "high", "xhigh"]
  const pair = ["medium", "xhigh"]
  const sent = []
  let failure = ""
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://gateway.test/v1/responses")
    const body = JSON.parse(options.body)
    assert.equal(body.model, input.model)
    const effort = body.reasoning.effort
    sent.push(effort)
    if (!pair.includes(effort)) {
      if (failure === "rate") return new Response("busy", { status: 429 })
      return failure === "credits" ? new Response("insufficient credits", { status: 400 }) : Response.json({})
    }
    if (failure === "accepted" || failure === "mixed" && effort === "xhigh") return Response.json({})
    const list = failure === "contradiction" ? "low, medium, high" : "none, low, high, max"
    return Response.json({ error: { message: `level ${effort} not supported, valid levels: ${list}` } }, { status: 400 })
  })
  for (failure of ["", "credits"]) {
    sent.length = 0
    const result = await probeCatalogEntry(input, native, pair)
    assert.equal(result.source, "validated")
    assert.deepEqual(result.levels, ["none", "low", "high", "max"])
    assert.deepEqual(sent.slice(2), pair)
    assert.deepEqual(result.catalogCheck.efforts, pair)
  }
  for (failure of ["mixed", "contradiction", "rate", "accepted"]) {
    sent.length = 0
    const result = await probeCatalogEntry(input, native, pair)
    assert.equal(result.source, failure === "rate" ? "http-429" : failure === "accepted" ? "no-validation" : "inconsistent")
    assert.equal(result.levels, null)
    if (failure === "rate") assert.equal(sent.length, 1)
  }
  for (const values of [undefined, ["low", "low"], ["medium", "max"], ["medium"]]) {
    sent.length = 0
    await probeCatalogEntry(input, native, values)
    assert.equal(sent.length, 2)
  }
})
