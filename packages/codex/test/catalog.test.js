import assert from "node:assert/strict"
import { test } from "node:test"
import { patchCatalog } from "../scripts/lib.mjs"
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
