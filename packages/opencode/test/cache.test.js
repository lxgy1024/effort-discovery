import assert from "node:assert/strict"
import { test } from "node:test"
import { routeKey } from "../scripts/shared.mjs"

test("OpenCode applies only fresh matching routes, and uses Responses for openai", { skip: Number(process.versions.node.split('.')[0]) < 22 }, async () => {
  const { default: plugin } = await import("../src/index.ts")
  const original = globalThis.fetch
  const provider = { id: "test", package: "@opencode/ai/providers/openai", settings: { baseURL: "https://one.test/v1", apiKey: "test-key" } }
  const route = routeKey({ ...provider.settings, api: "responses" })
  const info = { levels: ["none", "high", "custom"], source: "validated", evidenceVersion: 3, api: "responses", route, at: Date.now() }
  const models = ["fresh", "legacy", "expired", "other-route"].map(id => ({ id, modelID: id, providerID: "test", variants: [{ id: "medium" }] }))
  let transform, finish
  const done = new Promise(resolve => { finish = resolve })
  const writes = []
  let requests = 0
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://one.test/v1/responses")
    assert.ok(JSON.parse(options.body).reasoning.effort.startsWith("effort-discovery-invalid"))
    requests++
    return new Response("{}", { status: 200 })
  }
  const entries = [info, { ...info, evidenceVersion: 2 }, { ...info, at: 1 }, { ...info, route: "wrong" }].map((value,i) => ({ key: `effort/test/${models[i].id}`, value }))
  const ctx = {
    options: {},
    storage: { scan: async () => ({ entries }), set: async (_key,value) => { writes.push(value); if(writes.length === 3) finish() } },
    provider: { list: async () => ({ data: [provider] }) },
    model: { transform: async fn => { transform = fn }, list: async () => ({ data: models }), reload: async () => {} },
  }
  const cleanup = await plugin.setup(ctx)
  try {
    await done
    const apply = () => transform({ provider: { list: () => [{ provider }] }, list: () => models, update: (_p,id,fn) => fn(models.find(m => m.id === id)) })
    apply()
    assert.deepEqual(models.map(m => m.variants.map(v => v.id)), [["none", "high", "custom"], ["medium"], ["medium"], ["medium"]])
    assert.equal(requests, 6)
    assert.ok(writes.every(info => info.source === "no-validation" && info.levels === null))
    provider.settings.baseURL = "https://two.test/v1"
    models[0].variants = [{ id: "medium" }]
    apply()
    assert.deepEqual(models[0].variants, [{ id: "medium" }])
  } finally { cleanup(); globalThis.fetch = original }
})
