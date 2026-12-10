import assert from "node:assert/strict"
import { test } from "node:test"
import { evidenceFor, matchingModel } from "../scripts/lib.mjs"

test("agy computes an intersection only when both observations are known", () => {
  assert.deepEqual(evidenceFor({ source: "validated", levels: ["none", "low", "high", "max"], agyAvailable: ["low", "medium", "high"] }),
    { gateway: ["low", "high", "max"], agy: ["low", "medium", "high"], intersection: ["low", "high"] })
  assert.deepEqual(evidenceFor({ source: "no-validation", levels: null, agyAvailable: ["low"] }),
    { gateway: null, agy: ["low"], intersection: null })
  assert.deepEqual(evidenceFor({ source: "validated", levels: ["high"], agyAvailable: [] }),
    { gateway: ["high"], agy: [], intersection: [] })
  assert.equal(evidenceFor({ source: "no-validation", levels: ["high"] }).gateway, null)
})

test("agy keeps restored evidence when the gateway later accepts any value", () => {
  const info = { source: "no-validation", levels: ["none", "low", "high", "max"], restoredLevels: true }
  const { gateway } = evidenceFor(info)
  assert.deepEqual(gateway, ["low", "high", "max"])
})

test("agy model matching is exact; empty or ambiguous names never match", () => {
  const entries = [["model", {}], ["model-extra", {}]]
  assert.equal(matchingModel(entries, ""), undefined)
  assert.equal(matchingModel(entries, "model-extra")[0], "model-extra")
  assert.equal(matchingModel(entries, "model-v2"), undefined)
})
