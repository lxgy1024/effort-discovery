import assert from "node:assert/strict"
import { test } from "node:test"
import { evidenceFor, matchingModel, hookModels, hostCachePath, cachePath, writeJson } from "../scripts/lib.mjs"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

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

test("agy native queries survive gateway changes without reusing old gateway levels", () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-sources-"))
  const old = process.env.EFFORT_DISCOVERY_HOME
  process.env.EFFORT_DISCOVERY_HOME = dir
  try {
    writeJson(cachePath(), { provider: "removed", models: { same: { levels: ["max"], source: "validated", evidenceVersion: 3, at: Date.now() } } })
    writeJson(hostCachePath(), { provider: "agy-native", models: { same: { agyAvailable: ["low"], agyAt: Date.now() }, fixed: { agyAvailable: [], agyAt: Date.now() } } })
    const models = hookModels()
    assert.deepEqual(evidenceFor(models.same), { gateway: null, agy: ["low"], intersection: null })
    assert.deepEqual(evidenceFor(models.fixed).agy, [])
  } finally {
    if (old === undefined) delete process.env.EFFORT_DISCOVERY_HOME
    else process.env.EFFORT_DISCOVERY_HOME = old
    rmSync(dir, { recursive: true, force: true })
  }
})
