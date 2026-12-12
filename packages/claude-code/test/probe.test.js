import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { capFromLevels, probeAnthropic, probeMatchesGateway } from "../scripts/lib.mjs"
import { routeKey } from "../scripts/shared.mjs"

test("Claude probes Messages and keeps non-contiguous declarations", async () => {
  const original = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(url, "https://example.test/v1/messages")
    assert.equal(body.model, "alias")
    sent.push(body.output_config.effort)
    return new Response('effort invalid, valid levels: low, high, max', { status: 400 })
  }
  try {
    const result = await probeAnthropic({ baseURL: "https://example.test", model: "alias" })
    assert.deepEqual(result.levels, ["low", "high", "max"])
    assert.equal(result.api, "anthropic")
    assert.equal(new Set(sent).size, 2)
    assert.ok(sent.every(value => !["ultra", "max"].includes(value)))
  } finally { globalThis.fetch = original }
})

test("Claude caps exclude values the host cannot represent", () => {
  assert.equal(capFromLevels(["none", "custom"]), undefined)
  assert.equal(capFromLevels(["none", "high", "max", "custom"]), "max")
})

test("Claude hook handles string model events and refuses old or changed routes", () => {
  const dir = mkdtempSync(join(tmpdir(), "effort 中文 hook "))
  const config = join(dir, "config.json")
  const script = fileURLToPath(new URL("../scripts/session-report.mjs", import.meta.url))
  const route = routeKey({ baseURL: "https://one.test", api: "anthropic" })
  const cache = { provider: "proxy", baseURL: "https://one.test", route, models: { model: { source: "validated", levels: ["low", "high"], at: Date.now(), evidenceVersion: 3 } } }
  try {
    writeFileSync(config, JSON.stringify({ providers: { proxy: { api: "anthropic", baseURL: "https://one.test" } } }))
    const run = (activeURL, token = "") => {
      writeFileSync(join(dir, "claude-code.json"), JSON.stringify(cache))
      const result = spawnSync(process.execPath, [script], { input: JSON.stringify({ hook_event_name: "SessionStart", model: "model" }), encoding: "utf8",
        env: { ...process.env, EFFORT_DISCOVERY_CONFIG: config, EFFORT_DISCOVERY_HOME: dir, CLAUDE_CONFIG_DIR: dir, ANTHROPIC_BASE_URL: activeURL, ANTHROPIC_AUTH_TOKEN: token, ANTHROPIC_API_KEY: "" } })
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout).systemMessage
    }
    assert.match(run("https://one.test"), /low \/ high/)
    assert.match(run("https://two.test"), /不一致/)
    assert.match(run("https://one.test", "rotated"), /不一致/)
    cache.models.model.evidenceVersion = 2
    assert.match(run("https://one.test"), /旧版缓存/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
