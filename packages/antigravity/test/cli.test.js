import assert from "node:assert/strict"
import { test } from "node:test"
import { execFile } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { fileURLToPath } from "node:url"

const exec = promisify(execFile)
const script = fileURLToPath(new URL("../scripts/probe.mjs", import.meta.url))
const codexScript = fileURLToPath(new URL("../../codex/scripts/probe.mjs", import.meta.url))
const dshScript = fileURLToPath(new URL("../../dsh/scripts/probe.mjs", import.meta.url))

test("agy probe CLI isolates providers and never treats a 2xx sentinel as proof", async () => {
  const dir = mkdtempSync(join(tmpdir(), "effort-agy-cli-"))
  const server = createServer((req, res) => {
    if (req.method === "POST" && req.url === "/v1/chat/completions") {
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end("{}")
      return
    }
    res.writeHead(404).end()
  })
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
    const baseURL = `http://127.0.0.1:${server.address().port}/v1`
    const config = join(dir, "config.json")
    writeFileSync(config, JSON.stringify({ providers: { test: { api: "openai", baseURL, models: ["model", "keep"] } } }))
    writeFileSync(join(dir, "antigravity.json"), JSON.stringify({
      provider: "test",
      baseURL,
      models: {
        stale: { levels: ["high"] },
        keep: { source: "no-validation", levels: ["low", "high"], restoredLevels: true, at: Date.now() },
      },
    }))
    const { stdout } = await exec(process.execPath, [script, "--provider", "test", "--json"], {
      env: { ...process.env, EFFORT_DISCOVERY_CONFIG: config, EFFORT_DISCOVERY_HOME: dir, GEMINI_CLI_HOME: dir },
    })
    const result = JSON.parse(stdout)
    assert.deepEqual(Object.keys(result.models), ["model", "keep"])
    assert.equal(result.models.model.source, "no-validation")
    assert.equal(result.models.model.effective, null)
    assert.equal(result.models.keep.levels, null)
    assert.equal(result.models.keep.keptLevels, undefined)
    assert.equal(JSON.parse(readFileSync(join(dir, "antigravity.json"), "utf8")).provider, "test")
  } finally {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  }
})

test("Codex and dsh probe CLIs preserve gateway evidence and 2xx unknowns", async () => {
  const dir = mkdtempSync(join(tmpdir(), "effort-cli-"))
  const server = createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ data: [{ id: "native", supported_reasoning_levels: [{ effort: "low" }, { effort: "alien" }] }] }))
      return
    }
    if (["/v1/chat/completions", "/v1/responses"].includes(req.url)) {
      let body = ""
      req.on("data", (chunk) => { body += chunk })
      req.on("end", () => {
        const parsed = JSON.parse(body)
        const { model } = parsed
        const reasoning_effort = parsed.reasoning_effort ?? parsed.reasoning?.effort
        if (model === "echo" && parsed.reasoning_effort === "low") {
          res.writeHead(200, { "Content-Type": "application/json" })
          res.end(JSON.stringify({ choices: [{ message: { content: "ok" } }] }))
          return
        }
        if (model === "mixed") {
          const broad = reasoning_effort === "effort-discovery-invalid-a"
          res.writeHead(400, { "Content-Type": "application/json" })
          res.end(broad
            ? '{"error":"valid levels: none, minimal, low, medium, high, xhigh, max"}'
            : '{"error":"valid levels: none, low, high, max"}')
          return
        }
        res.writeHead(model === "echo" ? 400 : 200, { "Content-Type": "application/json" })
        res.end(model === "echo" ? '{"error":"valid levels: low, high, max"}' : "{}")
      })
      return
    }
    res.writeHead(404).end()
  })
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
    const config = join(dir, "config.json")
    const baseURL = `http://127.0.0.1:${server.address().port}/v1`
    writeFileSync(config, JSON.stringify({ providers: { test: { api: "openai", baseURL, models: ["echo", "unknown", "mixed"] } } }))
    const env = { ...process.env, EFFORT_DISCOVERY_CONFIG: config, EFFORT_DISCOVERY_HOME: dir }
    const codex = JSON.parse((await exec(process.execPath, [codexScript, "--provider", "test", "--json"], { env })).stdout)
    assert.deepEqual(codex.models.echo.levels, ["low", "high", "max"])
    assert.equal(codex.models.echo.source, "validated")
    assert.equal(codex.models.unknown.levels, null)
    assert.deepEqual(codex.models.native.levels, ["low", "alien"])
    assert.equal(codex.models.native.source, "native-catalog")
    const exact = JSON.parse((await exec(process.execPath, [codexScript, "--provider", "test", "--model", "echo", "--json"], { env })).stdout)
    assert.deepEqual(Object.keys(exact.models), ["echo"])
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "codex.json"))).models.native, codex.models.native)
    const dsh = JSON.parse((await exec(process.execPath, [dshScript, "--provider", "test", "--json"], { env })).stdout)
    assert.deepEqual(dsh.models.echo.levels, ["low", "high", "max"])
    assert.equal(dsh.models.unknown.source, "no-validation")
    assert.equal(dsh.models.mixed.levels, null)
    assert.equal(dsh.models.mixed.source, "inconsistent")
  } finally {
    await new Promise((resolve) => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  }
})
