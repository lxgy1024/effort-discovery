import assert from "node:assert/strict"
import { test } from "node:test"
import { patchCatalog } from "../scripts/lib.mjs"

test("Codex catalog is patched only for exact slugs and known representable values", () => {
  const catalog = { models: [
    { slug: "provider/model", default_reasoning_level: "medium", supported_reasoning_levels: [{ effort: "medium" }] },
    { slug: "other/model", default_reasoning_level: "medium", supported_reasoning_levels: [{ effort: "medium" }] },
    { slug: "unsupported", default_reasoning_level: "low", supported_reasoning_levels: [{ effort: "low" }] },
  ] }
  const changes = patchCatalog(catalog, {
    "provider/model": { evidenceVersion: 2, source: "validated", at: 100, levels: ["none", "low", "high", "alien", "high"] },
    model: { evidenceVersion: 2, source: "validated", at: 100, levels: ["max"] },
    unsupported: { evidenceVersion: 2, source: "validated", at: 100, levels: ["none", "alien"] },
  }, 100)
  assert.equal(changes.length, 1)
  assert.deepEqual(catalog.models[0].supported_reasoning_levels.map((x) => x.effort), ["low", "high"])
  assert.equal(catalog.models[0].default_reasoning_level, "low")
  assert.equal(catalog.models[1].default_reasoning_level, "medium")
  assert.equal(catalog.models[2].default_reasoning_level, "low")
})

test("Codex refuses old, unknown, or incomplete cache evidence", () => {
  const model = { slug: "model", supported_reasoning_levels: [{ effort: "medium" }] }
  for (const info of [
    { levels: ["high"], source: "validated", at: 100 },
    { levels: ["high"], evidenceVersion: 2, source: "no-validation", at: 100 },
    { levels: ["high"], evidenceVersion: 2, at: 100 },
    { levels: ["high"], evidenceVersion: 2, source: "validated", at: 0 },
  ]) {
    const catalog = { models: [structuredClone(model)] }
    const now = info.at === 0 ? 6 * 60 * 60 * 1000 : 100
    assert.deepEqual(patchCatalog(catalog, { model: info }, now), [])
    assert.deepEqual(catalog.models[0], model)
  }
})
