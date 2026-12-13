import assert from "node:assert/strict"
import { test } from "node:test"
import { execFile } from "node:child_process"
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { probeEffort } from "../src/index.js"

const exec = promisify(execFile)
const root = fileURLToPath(new URL("../../../", import.meta.url))
const scripts = {
  core: join(root, "packages/core/src/cli.js"),
  dsh: join(root, "packages/dsh/scripts/probe.mjs"),
  codex: join(root, "packages/codex/scripts/probe.mjs"),
  agy: join(root, "packages/antigravity/scripts/probe.mjs"),
  claude: join(root, "packages/claude-code/scripts/probe.mjs"),
}

const expectedOpenAI = {
  "deepseek-v4.1-flash": ["none", "low", "high", "max"],
  "gpt-6.1-terra": ["low", "medium", "high", "xhigh", "max"],
  mixed: null,
  "six-levels": ["none", "auto", "low", "medium", "high", "max"],
  "custom-levels": ["low", "ultra", "persistent", "custom"],
  "swe-2": ["low", "high"], // native catalog fallback
}
const expectedClaude = {
  "claude-a": ["low", "high", "max"],
  "claude-b": ["high", "max"],
}
// Only Codex has a native-catalog fallback; the other probes honestly report unknown.
const expectedNoNative = { ...expectedOpenAI, "swe-2": null }

function mockGateway() {
  return createServer((req, res) => {
    const json = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json" })
      res.end(JSON.stringify(value))
    }
    if (req.url === "/v1/models") {
      return json(200, { data: [{ id: "swe-2", supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }] }] })
    }
    if (["/v1/chat/completions", "/v1/responses"].includes(req.url)) {
      let body = ""
      req.on("data", (chunk) => { body += chunk })
      req.on("end", () => {
        const parsed = JSON.parse(body)
        const model = parsed.model
        const sentinel = parsed.reasoning_effort ?? parsed.reasoning?.effort
        if (expectedOpenAI[model]?.includes(parsed.reasoning_effort)) return json(200, { choices: [{ message: { content: "ok" } }] })
        if (model === "swe-2") return json(200, { choices: [] })
        if (model === "gpt-6.1-terra") {
          return json(400, { error: { message: "effort not supported, valid levels: low, medium, high, xhigh, max" } })
        }
        if (model === "mixed" && sentinel === "effort-discovery-invalid-a") {
          return json(400, { error: { message: "valid levels: none, minimal, low, medium, high, xhigh, max" } })
        }
        if (["six-levels", "custom-levels"].includes(model)) return json(400, { error: { message: `effort not supported, valid levels: ${expectedOpenAI[model].join(", ")}` } })
        return json(400, { error: { message: `level "${sentinel}" not supported, valid levels: none, low, high, max` } })
      })
      return
    }
    if (req.url === "/v1/messages") {
      let body = ""
      req.on("data", (chunk) => { body += chunk })
      req.on("end", () => {
        const { model, output_config: out } = JSON.parse(body)
        if (out?.effort?.startsWith("effort-discovery-invalid-")) {
          const levels = expectedClaude[model]
          if (!levels) return json(200, {})
          return json(400, { error: { message: `effort invalid, valid levels: ${levels.join(", ")}` } })
        }
        return json(200, {})
      })
      return
    }
    res.writeHead(404).end()
  })
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".git" || entry === "test") continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(js|mjs|ts|json)$/.test(entry)) out.push(full)
  }
  return out
}

test("all packages are portable: no local user paths or embedded keys in source", () => {
  const bad = []
  for (const file of walk(join(root, "packages"))) {
    const text = readFileSync(file, "utf8")
    if (/蒋老师|D:\\Cpark|C:\\Users\\蒋老师|sk-[A-Za-z0-9_-]{20,}/.test(text)) {
      bad.push(relative(root, file))
    }
  }
  assert.deepEqual(bad, [])
})

test("isolated protocol fixtures exercise all probe CLIs and host adapters", { timeout: 180_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "effort 中文 matrix "))
  const server = mockGateway()
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
    const baseURL = `http://127.0.0.1:${server.address().port}/v1`
    const config = join(dir, "config.json")
    writeFileSync(config, JSON.stringify({
      providers: {
        openai: { api: "openai", baseURL, models: Object.keys(expectedOpenAI) },
        anthropic: { api: "anthropic", baseURL, models: Object.keys(expectedClaude) },
      },
    }))
    const env = {
      ...process.env,
      EFFORT_DISCOVERY_CONFIG: config,
      EFFORT_DISCOVERY_HOME: dir,
      CODEX_HOME: join(dir, "codex-home"),
      GEMINI_CLI_HOME: join(dir, "agy-home"),
      CLAUDE_CONFIG_DIR: join(dir, "claude-home"),
    }

    const run = async (script, args) => JSON.parse((await exec(process.execPath, [script, ...args], { env, maxBuffer: 8 * 1024 * 1024 })).stdout)

    const dsh = await run(scripts.dsh, ["--provider", "openai", "--json"])
    const codex = await run(scripts.codex, ["--provider", "openai", "--json"])
    const agy = await run(scripts.agy, ["--provider", "openai", "--json"])
    const core = await run(scripts.core, ["probe", "--provider", "openai", "--json"])
    const claude = await run(scripts.claude, ["--provider", "anthropic", "--json"])

    for (const [model, levels] of Object.entries(expectedOpenAI)) {
      assert.deepEqual(dsh.models[model].levels, expectedNoNative[model], `dsh ${model}`)
      assert.deepEqual(codex.models[model].levels, levels, `codex ${model}`)
      assert.deepEqual(core[model].levels, expectedNoNative[model], `core ${model}`)
      assert.deepEqual(agy.models[model].levels, expectedNoNative[model], `agy ${model}`)
    }
    for (const [model, levels] of Object.entries(expectedClaude)) {
      assert.deepEqual(claude.models[model].levels, levels, `claude ${model}`)
    }

    // Host transforms for every model, using each probe's own cache.
    const { transformProviders } = await import("../../dsh/lib/index.js")
    const { patchCatalog } = await import("../../codex/scripts/lib.mjs")
    const { evidenceFor } = await import("../../antigravity/scripts/lib.mjs")
    const { capFromLevels } = await import("../../claude-code/scripts/lib.mjs")

    const raw = { providers: { openai: { baseURL, api: "openai-completions", models: Object.keys(expectedOpenAI).map((id) => ({ id, reasoningEfforts: {} })) } } }
    const dshCache = dsh
    const transformed = transformProviders(raw, dshCache, 6 * 60 * 60 * 1000)
    for (const model of transformed.providers.openai.models) {
      assert.ok(!("off" in model.reasoningEfforts), `dsh must not equate none with omitted effort: ${model.id}`)
      for (const level of Object.keys(model.reasoningEfforts)) {
        if (level !== "off") assert.ok(expectedOpenAI[model.id]?.includes(level), `dsh extra ${model.id}/${level}`)
      }
    }

    const catalog = { models: Object.keys(expectedOpenAI).map((slug) => ({ slug, supported_reasoning_levels: [] })) }
    patchCatalog(catalog, codex.models)
    for (const model of catalog.models) {
      const levels = model.supported_reasoning_levels.map((x) => x.effort)
      assert.deepEqual(levels, expectedOpenAI[model.slug] ?? [], `codex catalog ${model.slug}`)
    }

    const agyLevels = ["low", "medium", "high", "xhigh", "max"]
    for (const [model, levels] of Object.entries(expectedNoNative)) {
      const { gateway, intersection } = evidenceFor(agy.models[model])
      assert.deepEqual(gateway, levels, `agy evidence ${model}`)
      assert.equal(intersection, null, `agy must not claim an intersection without agy data: ${model}`)
    }
    for (const [model, levels] of Object.entries(expectedClaude)) {
      assert.equal(capFromLevels(levels), levels.at(-1), `claude cap ${model}`)
    }

    if (Number(process.versions.node.split(".")[0]) >= 22) {
      const { probeEffort: opencodeProbe } = await import("../../opencode/src/index.ts")
      for (const [modelID, levels] of Object.entries(expectedNoNative)) {
        assert.deepEqual((await opencodeProbe({ baseURL, modelID })).levels, levels, `actual OpenCode probe ${modelID}`)
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  }
})
