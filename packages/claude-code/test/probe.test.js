import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { capFromLevels, findProbe, probeAnthropic, probeMatchesGateway } from "../scripts/lib.mjs"
import { probeAnthropicEffort } from "../../core/src/index.js"

for (const [name, probe] of [["Claude", probeAnthropic], ["core", probeAnthropicEffort]]) {
  test(`${name}: each effort is tested and holes are preserved`, async () => {
    const original = globalThis.fetch
    const sent = []
    globalThis.fetch = async (_url, options) => {
      const level = JSON.parse(options.body).output_config.effort
      sent.push(level)
      return level === "high" || level === "low"
        ? new Response("{}", { status: 200 })
        : new Response("invalid output_config effort", { status: 400 })
    }
    try {
      const result = await probe({ baseURL: "https://example.test", model: "m", modelID: "m", ladder: ["high", "medium", "low"] })
      assert.deepEqual(result.levels, ["high", "low"])
      assert.equal(result.source, "individual-2xx")
      assert.deepEqual(sent, ["effort-discovery-probe", "high", "medium", "low"])
    } finally { globalThis.fetch = original }
  })

  test(`${name}: do not infer support when sentinel fails for unrelated reasons`, async () => {
    const original = globalThis.fetch
    let calls = 0
    globalThis.fetch = async () => { calls++; return new Response("unknown model", { status: 404 }) }
    try {
      const result = await probe({ baseURL: "https://example.test", model: "m", modelID: "m" })
      assert.equal(result.levels, null)
      assert.equal(result.source, "http-404")
      assert.equal(calls, 1)
    } finally { globalThis.fetch = original }
  })

  test(`${name}: retry sentinel without beta before accepting ladder results`, async () => {
    const original = globalThis.fetch
    let calls = 0
    globalThis.fetch = async () => ++calls === 1
      ? new Response("anthropic-beta header not recognized", { status: 400 })
      : new Response("{}", { status: 200 })
    try {
      const result = await probe({ baseURL: "https://example.test", model: "m", modelID: "m" })
      assert.equal(result.source, "no-validation")
      assert.equal(result.levels, null)
      assert.equal(calls, 2)
    } finally { globalThis.fetch = original }
  })

  test(`${name}: incomplete ladder does not assert a full set`, async () => {
    const original = globalThis.fetch
    globalThis.fetch = async (_url, options) => {
      const level = JSON.parse(options.body).output_config.effort
      if (level === "low") throw new Error("network")
      return level === "high" ? new Response("{}", { status: 200 }) : new Response("invalid output_config effort", { status: 400 })
    }
    try {
      const result = await probe({ baseURL: "https://example.test", model: "m", modelID: "m", ladder: ["high", "low"] })
      assert.equal(result.source, "incomplete")
      assert.equal(result.levels, null)
    } finally { globalThis.fetch = original }
  })
}

test("Claude caps do not use unsupported or unknown level names", () => {
  assert.equal(capFromLevels(["none", "alien"]), undefined)
  assert.equal(capFromLevels(["none", "high", "max", "alien"]), "max")
})

test("Claude direct evidence outranks cross-protocol alias references", () => {
  const oldHome = process.env.EFFORT_DISCOVERY_HOME
  const dir = mkdtempSync(join(tmpdir(), "effort-claude-test-"))
  process.env.EFFORT_DISCOVERY_HOME = dir
  try {
    writeFileSync(join(dir, "dsh.json"), JSON.stringify({ models: { upstream: { levels: ["low", "high", "max"], at: 2, source: "validated" } } }))
    assert.equal(findProbe("alias"), undefined)
    assert.equal(findProbe("alias", { alias: "upstream" }).direct, false)
    writeFileSync(join(dir, "claude-code.json"), JSON.stringify({ models: { alias: { levels: null, at: 1, source: "no-validation" } } }))
    assert.equal(findProbe("alias", { alias: "upstream" }).source, "no-validation")
  } finally {
    if (oldHome === undefined) delete process.env.EFFORT_DISCOVERY_HOME
    else process.env.EFFORT_DISCOVERY_HOME = oldHome
    rmSync(dir, { recursive: true, force: true })
  }
})

test("Claude cache must match the configured Anthropic provider route", () => {
  const previous = process.env.EFFORT_DISCOVERY_CONFIG
  const dir = mkdtempSync(join(tmpdir(), "effort-config-test-"))
  const path = join(dir, "config.json")
  process.env.EFFORT_DISCOVERY_CONFIG = path
  try {
    writeFileSync(path, JSON.stringify({ providers: { proxy: { api: "anthropic", baseURL: "https://one.test/v1" }, openai: { api: "openai", baseURL: "https://one.test/v1" } } }))
    assert.equal(probeMatchesGateway({ provider: "proxy", baseURL: "https://one.test" }), true)
    assert.equal(probeMatchesGateway({ provider: "proxy", baseURL: "https://two.test" }), false)
    assert.equal(probeMatchesGateway({ provider: "openai", baseURL: "https://one.test" }), false)
    assert.equal(probeMatchesGateway({ provider: "deleted", baseURL: "https://one.test" }), false)
  } finally {
    if (previous === undefined) delete process.env.EFFORT_DISCOVERY_CONFIG
    else process.env.EFFORT_DISCOVERY_CONFIG = previous
    rmSync(dir, { recursive: true, force: true })
  }
})

test("Claude hook reports fresh direct evidence but not mismatched or legacy caches", () => {
  const dir = mkdtempSync(join(tmpdir(), "effort-hook-test-"))
  const config = join(dir, "config.json")
  const script = fileURLToPath(new URL("../scripts/session-report.mjs", import.meta.url))
  try {
    writeFileSync(config, JSON.stringify({ providers: { proxy: { api: "anthropic", baseURL: "https://one.test" } } }))
    const cache = { provider: "proxy", baseURL: "https://one.test", models: { model: { source: "validated", levels: ["low", "high"], at: Date.now(), evidenceVersion: 2 } } }
    const run = (activeURL) => {
      const result = spawnSync(process.execPath, [script], {
        input: JSON.stringify({ hook_event_name: "SessionStart", model_id: "model" }),
        env: { ...process.env, EFFORT_DISCOVERY_CONFIG: config, EFFORT_DISCOVERY_HOME: dir, CLAUDE_CONFIG_DIR: dir, ANTHROPIC_BASE_URL: activeURL },
        encoding: "utf8",
      })
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout).systemMessage
    }
    writeFileSync(join(dir, "claude-code.json"), JSON.stringify(cache))
    assert.match(run("https://one.test"), /low \/ high/)
    assert.match(run("https://two.test"), /不一致/)
    cache.models.model.evidenceVersion = 1
    writeFileSync(join(dir, "claude-code.json"), JSON.stringify(cache))
    assert.match(run("https://one.test"), /旧版缓存/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
