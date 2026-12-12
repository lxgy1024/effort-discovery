import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { cacheMatchesProvider } from "../scripts/lib.mjs"
import { routeKey } from "../scripts/shared.mjs"

test("Codex guard verifies actual provider credentials and rejects unresolved overrides", () => {
  const dir = mkdtempSync(join(tmpdir(), "effort codex route "))
  const oldHome = process.env.CODEX_HOME, oldConfig = process.env.EFFORT_DISCOVERY_CONFIG
  const config = join(dir, "shared.json")
  process.env.CODEX_HOME = dir
  process.env.EFFORT_DISCOVERY_CONFIG = config
  const input = { api: "responses", baseURL: "https://one.test/v1", apiKey: "key-one" }
  writeFileSync(config, JSON.stringify({ providers: { test: input } }))
  const cache = { provider: "test", ...input, route: routeKey(input) }
  const toml = 'model_provider = "custom"\n[model_providers.custom]\nbase_url = "https://one.test/v1"\nwire_api = "responses"\nrequires_openai_auth = true\nexperimental_bearer_token = "key-one"\n'
  try {
    for (const [text, expected] of [[toml,true], [toml.replace('key-one','key-two'),false], [toml.replace('/v1','/other'),false], [toml.replace('responses','chat'),false], [toml+'[model_providers.custom.http_headers]\nx-route = "two"\n',false], ['profile = "other"\n'+toml,false]]) {
      writeFileSync(join(dir, "config.toml"), text)
      assert.equal(cacheMatchesProvider(cache), expected)
    }
  } finally {
    if (oldHome === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = oldHome
    if (oldConfig === undefined) delete process.env.EFFORT_DISCOVERY_CONFIG; else process.env.EFFORT_DISCOVERY_CONFIG = oldConfig
    rmSync(dir, { recursive: true, force: true })
  }
})
