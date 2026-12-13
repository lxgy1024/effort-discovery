import assert from "node:assert/strict"
import { test } from "node:test"
import plugin, { Config, transformProviders } from "../lib/index.js"
import { routeKey } from "../scripts/shared.mjs"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const now = 1_000_000
const model = () => ({ id: "shared", reasoningEfforts: { off: null, low: "low", medium: "medium" } })
const profile = (url = "https://gateway.test/v1", api = "openai-completions") => ({ baseURL: url, api, models: [model()] })
const raw = () => ({ providers: { one: profile(), two: profile("https://other.test/v1") } })
const cache = () => ({ at: now, provider: "one", api: "openai", route: routeKey(profile()), baseURL: "https://gateway.test/v1/", models: { shared: { evidenceVersion: 3, source: "validated", levels: ["low", "high"], at: now } } })

test("dsh transforms only the matching gateway and protocol", () => {
  const result = transformProviders(raw(), cache(), 1000, now)
  assert.deepEqual(result.providers.one.models[0].reasoningEfforts, { off: null, low: "low", high: "high" })
  assert.deepEqual(result.providers.two.models[0], model())
  for (const changed of [
    { provider: "two" },
    { provider: undefined },
    { baseURL: "https://wrong.test/v1" },
  ]) assert.deepEqual(transformProviders(raw(), { ...cache(), ...changed }, 1000, now), raw())
  const wrongApi = raw()
  wrongApi.providers.one.api = "anthropic"
  assert.deepEqual(transformProviders(wrongApi, cache(), 1000, now), wrongApi)
})

test("dsh preserves all representable declared levels without a length cutoff", () => {
  const data = cache()
  data.models.shared = {
    source: "validated",
    evidenceVersion: 3,
    levels: ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
    at: now,
  }
  assert.deepEqual(Object.keys(transformProviders(raw(), data, 1000, now).providers.one.models[0].reasoningEfforts), ["off", "minimal", "low", "medium", "high", "xhigh", "max"])
})

test("dsh rejects stale, missing, future and nonvalidated evidence", () => {
  for (const info of [
    { source: "validated", levels: ["low"], at: now - 1000 },
    { source: "validated", levels: ["low"], at: now + 1 },
    { source: "no-validation", levels: ["low"], at: now },
    { source: "validated", levels: null, at: now },
  ]) {
    const data = cache()
    data.models.shared = info
    assert.deepEqual(transformProviders(raw(), data, 1000, now), raw())
  }
})

test("dsh RC maps tested Responses none to off and rejects unsupported wire aliases", () => {
  const input = raw()
  const provider = input.providers.one
  provider.api = "openai-responses"
  provider.models[0].reasoningEfforts = { off: null, high: "unsupported", medium: "balanced" }
  const data = { ...cache(), api: "responses", route: routeKey(provider) }
  const info = data.models.shared
  info.source = "candidate-tested"
  info.levels = ["none", "minimal", "high", "balanced", "max"]
  const menu = () => transformProviders(input, data, 1000, now).providers.one.models[0].reasoningEfforts
  assert.deepEqual(menu(), { off: "none", minimal: "minimal", medium: "balanced", high: "high", max: "max" })
  info.levels = ["high"]
  assert.deepEqual(menu(), { high: "high" })
  info.route = "different"
  assert.deepEqual(menu(), provider.models[0].reasoningEfforts)
})

test("dsh registers a global internal/config waterfall callback", () => {
  let callback
  plugin.apply({ on(event, handler, options) {
    assert.equal(event, "internal/config")
    assert.deepEqual(options, { global: true })
    callback = handler
  } }, { mode: "transform" })
  const input = raw()
  assert.equal(callback({ entry: { options: { name: "unrelated" } } }, () => input), input)
})

test("dsh credential references must resolve to the same key as the probe", () => {
  const input = raw()
  input.providers.one.apiKeyEnv = "TEST_ROUTE_KEY"
  const data = cache()
  data.route = routeKey({ ...profile(), apiKey: "test-one" })
  assert.deepEqual(transformProviders(input, data, 1000, now), input)
  assert.deepEqual(transformProviders(input, data, 1000, now, { TEST_ROUTE_KEY: "test-two" }), input)
  assert.deepEqual(transformProviders(input, data, 1000, now, { TEST_ROUTE_KEY: "test-one" }).providers.one.models[0].reasoningEfforts, { off: null, low: "low", high: "high" })
})

test("dsh reads schemastery volatile TTL values through the actual Config schema", () => {
  const dir = mkdtempSync(join(tmpdir(), "effort volatile "))
  const previous = process.env.EFFORT_DISCOVERY_HOME
  process.env.EFFORT_DISCOVERY_HOME = dir
  try {
    const data = cache()
    data.models.shared.at = Date.now() - 100
    writeFileSync(join(dir, "dsh.json"), JSON.stringify(data))
    let handler
    const config = Config({ ttlMs: 60_000, diag: false })
    plugin.apply({ on: (_event, fn) => { handler = fn } }, config)
    const fiber = { entry: { options: { name: "@deepseek-ai/dsh-llm-pi-ai" } } }
    assert.deepEqual(handler(fiber, raw).providers.one.models[0].reasoningEfforts, { off: null, low: "low", high: "high" })
    const expired = Config({ ttlMs: 1 })
    plugin.apply({ on: (_event, fn) => { handler = fn } }, expired)
    assert.deepEqual(handler(fiber, raw), raw())
  } finally {
    if (previous === undefined) delete process.env.EFFORT_DISCOVERY_HOME; else process.env.EFFORT_DISCOVERY_HOME = previous
    rmSync(dir, { recursive: true, force: true })
  }
})
