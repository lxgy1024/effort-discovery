import assert from "node:assert/strict"
import { test } from "node:test"
import { evidenceFor, matchingModel } from "../scripts/lib.mjs"

test("agy preserves full gateway values and dates host evidence independently", () => {
  const now = Date.now()
  const info = { evidenceVersion: 3, source: "validated", at: now, levels: ["none", "low", "high", "custom"], agyAvailable: ["low", "medium", "high"], agyAt: now }
  assert.deepEqual(evidenceFor(info), { gateway: info.levels, agy: info.agyAvailable, intersection: ["low", "high"] })
  assert.equal(evidenceFor({ ...info, at: 1 }).gateway, null)
  assert.equal(evidenceFor({ ...info, agyAt: 1 }).agy, null)
  assert.equal(evidenceFor({ ...info, source: "no-validation", restoredLevels: true }).gateway, null)
  assert.equal(evidenceFor({ ...info, evidenceVersion: 2 }).gateway, null)
})
test("agy model matching is exact", () => {
  const entries = [["model", {}], ["model-extra", {}]]
  assert.equal(matchingModel(entries, ""), undefined)
  assert.equal(matchingModel(entries, "model-extra")[0], "model-extra")
  assert.equal(matchingModel(entries, "model-v2"), undefined)
})
