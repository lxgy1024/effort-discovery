import assert from "node:assert/strict"
import { test } from "node:test"
import { execFile } from "node:child_process"
import { createServer } from "node:http"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { routeKey } from "../src/probe.js"
const exec = promisify(execFile)
test("all CLI cache writers refuse old evidence after URL or credential changes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "effort route 中文 "))
  const server = createServer((req,res) => { res.writeHead(req.url.endsWith('/models') ? 404 : 200, { 'Content-Type': 'application/json' }); res.end('{}') })
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  const baseURL = `http://127.0.0.1:${server.address().port}/v1`
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const config = join(dir,'config.json')
  try {
    for (const host of ['dsh','codex','claude-code','antigravity']) {
      const api = host === 'claude-code' ? 'anthropic' : host === 'codex' ? 'responses' : 'openai'
      writeFileSync(config,JSON.stringify({providers:{test:{api,baseURL,apiKey:'new-key',models:['same-model']}}}))
      writeFileSync(join(dir,`${host}.json`),JSON.stringify({provider:'test',baseURL,api,route:routeKey({baseURL,api,apiKey:'old-key'}),models:{'same-model':{source:'validated',at:Date.now(),evidenceVersion:3,levels:['max']}}}))
      const script = join(root,host,'scripts/probe.mjs')
      const {stdout} = await exec(process.execPath,[script,'--provider','test','--json'],{env:{...process.env,EFFORT_DISCOVERY_HOME:dir,EFFORT_DISCOVERY_CONFIG:config,GEMINI_CLI_HOME:dir,CLAUDE_CONFIG_DIR:dir,CODEX_HOME:dir}})
      const result=JSON.parse(stdout)
      assert.equal(result.models['same-model'].levels,null,host)
      assert.equal(result.models['same-model'].historical,undefined,host)
    }
  } finally { await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true}) }
})
