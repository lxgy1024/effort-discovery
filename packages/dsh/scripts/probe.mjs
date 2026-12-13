#!/usr/bin/env node
import { execSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join, dirname } from "node:path"
import { probeEffort, routeKey, protocol, mergeEvidence } from "./shared.mjs"

const args = { models: [] }
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i]
  if (arg === "--provider") args.provider = process.argv[++i]
  else if (arg === "--model") args.models.push(process.argv[++i])
  else if (arg === "--json") args.json = true
  else if (arg === "--refresh") args.refresh = true
  else if (arg === "--verify-candidates") args.verifyCandidates = true
  else if (["--help", "-h"].includes(arg)) { console.log("node probe.mjs --provider <id> [--model <id> ...] [--refresh] [--verify-candidates] [--json]"); process.exit(0) }
}
const read = file => { try { return JSON.parse(readFileSync(file, "utf8")) } catch { return {} } }
const config = read(process.env.EFFORT_DISCOVERY_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "effort-discovery.json"))
const provider = args.provider ?? process.env.DSH_EFFORT_PROVIDER ?? Object.keys(config.providers ?? {})[0]
const entry = config.providers?.[provider]
if (!entry || ![undefined, "openai", "openai-completions", "responses", "openai-responses"].includes(entry.api)) { console.error("configure an OpenAI Chat/Responses provider"); process.exit(2) }
const models = args.models.length ? args.models : entry.models ?? []
if (!models.length) { console.error("no models configured"); process.exit(2) }
function secret(value) {
  if (typeof value !== "string") return undefined
  const env = /^\{env:([^}]+)\}$/.exec(value)
  if (env) return process.env[env[1]]
  if (value.startsWith("!")) { try { return execSync(value.slice(1), { encoding: "utf8", timeout: 10000 }).trim() } catch { return undefined } }
  return value
}
const input = { baseURL: entry.baseURL ?? entry.url, api: protocol(entry.api), apiKey: secret(entry.apiKey), headers: entry.headers ?? {} }
const route = routeKey(input)
const file = join(process.env.EFFORT_DISCOVERY_HOME ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "effort-discovery"), "dsh.json")
const previous = read(file)
const caches = previous.providers ?? (previous.provider ? { [previous.provider]: previous } : {})
const prior = caches[provider]
const result = { at: Date.now(), provider, baseURL: input.baseURL, api: input.api, route, models: {} }
for (const modelID of models) {
  const current = await probeEffort({ ...input, modelID, verifyCandidates: args.verifyCandidates || entry.verifyCandidates === true,
    candidateLevels: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] })
  result.models[modelID] = mergeEvidence(current, prior?.models?.[modelID], !args.refresh && prior?.route === route)
}
mkdirSync(dirname(file), { recursive: true })
const latest = read(file)
const providers = latest.providers ?? caches
const same = providers[provider]?.route === route
const saved = args.models.length && same ? { ...result, models: { ...providers[provider].models, ...result.models } } : result
writeFileSync(file, JSON.stringify({ ...saved, providers: { ...providers, [provider]: saved } }, null, 2) + "\n")
if (args.json) console.log(JSON.stringify(result))
else for (const [model, info] of Object.entries(result.models)) console.log(`${model}: ${info.levels?.join(", ") ?? "unknown"} (${info.source})${info.historical ? " [historical evidence retained separately]" : ""}`)
