import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"

test("the plugin object satisfies the V2 contract without a runtime SDK dependency", async () => {
  const { default: plugin } = await import("../src/index.ts")
  assert.equal(plugin.id, "effort-discovery")
  assert.equal(typeof plugin.setup, "function")
  const source = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8")
  assert.ok(!/import\s+\{\s*Plugin\s*\}\s+from\s+["']@opencode\/plugin["']/.test(source))
})

test("OpenCode V2 registers a synchronous model transform with overrides", { skip: Number(process.versions.node.split(".")[0]) < 22 }, async () => {
  const { default: plugin } = await import("../src/index.ts")
  let transform
  const ctx = {
    options: { providers: ["example"], overrides: { example: { model: ["low", "high"] } } },
    storage: {
      scan: async () => ({ entries: [] }),
      get: async () => ({ at: Date.now(), owner: {}, byProvider: {} }),
      set: async () => {},
    },
    provider: { list: async () => ({ data: [{ id: "example", settings: {} }] }) },
    model: {
      transform: async (fn) => { transform = fn },
      reload: async () => {},
      list: async () => ({ data: [{ id: "model", providerID: "example" }] }),
    },
  }
  await plugin.setup(ctx)
  const model = { id: "model", providerID: "example", variants: [{ id: "medium" }] }
  transform({
    provider: { list: () => [{ provider: { id: "example" } }] },
    list: () => [model],
    update: (providerID, modelID, update) => {
      assert.equal(providerID, "example")
      assert.equal(modelID, "model")
      update(model)
    },
  })
  assert.deepEqual(model.variants, [
    { id: "low", settings: { reasoningEffort: "low" } },
    { id: "high", settings: { reasoningEffort: "high" } },
  ])
  for (const [adapter, field] of [["anthropic", "effort"], ["openai", "reasoningEffort"]]) {
    model.variants = [{ id: "high", settings: { reasoningSummary: "auto", include: ["reasoning.encrypted_content"] } }]
    const provider = { id: "example", package: `@opencode/ai/providers/${adapter}` }
    transform({ provider: { list: () => [{ provider }] }, list: () => [model], update: (_p, _m, fn) => fn(model) })
    assert.deepEqual(model.variants, [
      { id: "low", settings: { [field]: "low" } },
      { id: "high", settings: { reasoningSummary: "auto", include: ["reasoning.encrypted_content"], [field]: "high" } },
    ])
  }
})
