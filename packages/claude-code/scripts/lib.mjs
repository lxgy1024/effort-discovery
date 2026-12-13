import { execSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { probeEffort, routeKey } from "./shared.mjs"
export { parseLevels } from "./shared.mjs"
export const EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"]
export const CLAUDE_LEVELS = ["low", "medium", "high", "xhigh", "max"]
export const ANTHROPIC_LADDER = ["max", "xhigh", "high", "medium", "low"]
export const BETA = "effort-2025-11-24"
export function configPath() { return process.env.EFFORT_DISCOVERY_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "effort-discovery.json") }
export function cacheDir() { return process.env.EFFORT_DISCOVERY_HOME ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "effort-discovery") }
export function cachePath() { return join(cacheDir(), "claude-code.json") }
export function claudeSettingsPath() { return join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "settings.json") }
export function readJson(path) { try { return JSON.parse(readFileSync(path, "utf8")) } catch { return undefined } }
export function writeJson(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(value, null, 2) + "\n") }
export function loadConfig() { return readJson(configPath()) ?? {} }
export function loadAliases() { return loadConfig().aliases ?? {} }
export function resolveSecret(value) {
  if (typeof value !== "string" || !value.trim()) return undefined
  const env = /^\{env:([^}]+)\}$/.exec(value)
  if (env) return process.env[env[1]]?.trim() || undefined
  if (value.startsWith("!")) { try { return String(execSync(value.slice(1), { encoding: "utf8", timeout: 10_000 })).trim() } catch { return undefined } }
  return value
}
export function normalizeBaseURL(value) { return typeof value === "string" ? value.replace(/\/+$/, "").replace(/\/v1$/, "") : undefined }
export const probeAnthropic = ({ model, ...input }) => probeEffort({ ...input, modelID: model, api: "anthropic" })
export function capFromLevels(levels) { return Array.isArray(levels) ? levels.filter(level => CLAUDE_LEVELS.includes(level)).sort((a,b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b)).at(-1) : undefined }
export function unsupportedClaudeLevels(levels) { return levels?.length ? CLAUDE_LEVELS.filter(level => !levels.includes(level)) : [] }
export function claudeGateway() {
  const settings = readJson(claudeSettingsPath()) ?? {}
  const env = settings.env ?? {}
  const baseURL = process.env.ANTHROPIC_BASE_URL ?? env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"
  const apiKey = resolveSecret(process.env.ANTHROPIC_AUTH_TOKEN ?? process.env.ANTHROPIC_API_KEY ?? env.ANTHROPIC_AUTH_TOKEN ?? env.ANTHROPIC_API_KEY)
  const models = new Set((settings.modelPicker?.options ?? []).map(option => option.model).filter(Boolean))
  for (const [key,value] of Object.entries(env)) if (/^ANTHROPIC_DEFAULT_.*_MODEL$/.test(key) && typeof value === "string") models.add(value)
  return { baseURL, apiKey, models: [...models] }
}
export function probeMatchesGateway(cache) {
  const entry = loadConfig().providers?.[cache?.provider]
  if (entry && ![undefined, "anthropic", "anthropic-messages"].includes(entry.api) || !entry && cache?.provider !== "claude-proxy") return false
  const input = entry ? { baseURL: normalizeBaseURL(entry.baseURL ?? entry.url), apiKey: resolveSecret(entry.apiKey), headers: entry.headers } : { ...claudeGateway(), baseURL: normalizeBaseURL(claudeGateway().baseURL) }
  const active = claudeGateway()
  return cache?.route === routeKey({ ...input, api: "anthropic" }) &&
    normalizeBaseURL(active.baseURL) === input.baseURL && active.apiKey === input.apiKey
}
export function findProbe(modelID, aliases = {}) {
  const candidates = []
  for (const file of ["cache.json", "dsh.json", "claude-code.json"]) {
    const json = readJson(join(cacheDir(), file))
    for (const [key, value] of Object.entries(json?.models ?? json ?? {})) {
      if (!value || typeof value !== "object" || !("levels" in value)) continue
      const direct = file === "claude-code.json" && key === modelID
      const canonical = aliases[modelID]
      if (!direct && !(canonical && (key === canonical || key.endsWith(`/${canonical}`)))) continue
      candidates.push({ ...value, direct, provider: json.provider, baseURL: json.baseURL, route: json.route ?? value.route, from: key, file })
    }
  }
  return candidates.sort((a,b) => Number(b.direct) - Number(a.direct) || b.at - a.at)[0]
}
