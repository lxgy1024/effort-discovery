import { execFileSync, execSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { probeEffort, routeKey, freshEvidence } from "./shared.mjs"
export { parseLevels, pickLevels } from "./shared.mjs"
export const AGY_LEVELS = ["none", "low", "medium", "high", "xhigh", "max"]
export function evidenceFor(info, now = Date.now()) {
  const gateway = freshEvidence(info, now) ? info.levels : null
  const agy = Array.isArray(info?.agyAvailable) && Number.isFinite(info.agyAt) && info.agyAt <= now && now - info.agyAt < 6 * 60 * 60 * 1000 ? info.agyAvailable : null
  return { gateway, agy, intersection: gateway !== null && agy !== null ? gateway.filter(level => agy.includes(level)) : null }
}
export function matchingModel(entries, modelName) { return typeof modelName === "string" && modelName ? entries.find(([model]) => model === modelName) : undefined }
export function cacheMatchesProvider(cache) {
  if (cache?.provider === "agy-native") return true
  const entry = loadConfig().providers?.[cache?.provider]
  return Boolean(entry && cache.route === routeKey({ ...entry, baseURL: entry.baseURL ?? entry.url, apiKey: resolveSecret(entry.apiKey) }))
}
export function configPath() { return process.env.EFFORT_DISCOVERY_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "effort-discovery.json") }
export function cachePath() { return join(process.env.EFFORT_DISCOVERY_HOME ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "effort-discovery"), "antigravity.json") }
export function hostCachePath() { return join(dirname(cachePath()), "antigravity-host.json") }
export function hookModels() {
  const current = readJson(cachePath())
  const gateway = current?.provider && current.provider !== "agy-native" && cacheMatchesProvider(current) ? current.models : {}
  const host = readJson(hostCachePath()) ?? (current?.provider === "agy-native" ? current : undefined)
  const models = { ...gateway }
  for (const [model, info] of Object.entries(host?.models ?? {})) {
    if ((models[model]?.agyAt ?? 0) > info.agyAt) continue
    models[model] = { ...models[model], agyAvailable: info.agyAvailable, agyAt: info.agyAt }
  }
  return models
}
export function agySettingsPath() { return join(process.env.GEMINI_CLI_HOME ?? join(homedir(), ".gemini"), "antigravity-cli", "settings.json") }
export function readJson(path) { try { return JSON.parse(readFileSync(path, "utf8")) } catch { return undefined } }
export function writeJson(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(value, null, 2) + "\n") }
export function loadConfig() { return readJson(configPath()) ?? {} }
export function resolveSecret(value) {
  if (typeof value !== "string" || !value.trim()) return undefined
  const env = /^\{env:([^}]+)\}$/.exec(value)
  if (env) return process.env[env[1]]?.trim() || undefined
  if (value.startsWith("!")) { try { return String(execSync(value.slice(1), { encoding: "utf8", timeout: 10_000 })).trim() } catch { return undefined } }
  return value
}
export const probeOpenAI = ({ model, ...input }) => probeEffort({ ...input, modelID: model })
export function agyAvailable(model) {
  try {
    const output = execFileSync("agy", ["-p", "/effort", "--output-format", "json", "--model", model], { encoding: "utf8", timeout: 60_000, windowsHide: true })
    const json = JSON.parse(output.trim().split("\n").at(-1))
    const data = json?.command?.data
    if (data?.adjustable === false) return []
    return Array.isArray(data?.available) ? data.available : undefined
  } catch { return undefined }
}
export function agyModels() {
  const output = execFileSync("agy", ["models"], { encoding: "utf8", timeout: 60_000, windowsHide: true })
  return output.split(/\r?\n/).filter(line => line.includes("\t")).map(line => line.split("\t")[0])
}
