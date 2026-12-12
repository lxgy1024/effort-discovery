import { execSync } from "node:child_process"
import { readFile, writeFile, mkdir } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { probeEffort, freshEvidence } from "./probe.js"
export { probeEffort, parseLevels, pickLevels, normalizeBaseURL, PROBE_SENTINELS, DEFAULT_TTL_MS } from "./probe.js"
export const PROBE_SENTINEL = "effort-discovery-invalid-a"
export const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
export const MODELSDEV_URL = "https://models.dev/api.json"
export const PROBE_TIMEOUT_MS = 20_000
export const KNOWN_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"]
export const ANTHROPIC_EFFORT_BETA = "effort-2025-11-24"
export const ANTHROPIC_EFFORT_LADDER = ["max", "xhigh", "high", "medium", "low"]
export const probeAnthropicEffort = input => probeEffort({ ...input, api: "anthropic" })
const isObject = value => typeof value === "object" && value !== null && !Array.isArray(value)

export function resolveSecret(value, { exec = execSync, env = process.env } = {}) {
  if (typeof value !== "string" || !value.trim()) return undefined
  const raw = value.trim()
  const match = /^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(raw)
  if (match) return env[match[1]]?.trim() || undefined
  if (raw.startsWith("!")) {
    if (!raw.slice(1).trim()) return undefined
    try { return String(exec(raw.slice(1).trim(), { encoding: "utf8", timeout: 10_000, windowsHide: true })).trim() || undefined } catch { return undefined }
  }
  return raw
}

export function buildCatalog(json) {
  const owner = {}, byProvider = {}
  if (!isObject(json)) return { owner, byProvider }
  for (const [providerID, provider] of Object.entries(json)) {
    for (const [modelID, model] of Object.entries(provider?.models ?? {})) {
      const effort = model?.reasoning_options?.find(option => option.type === "effort" && Array.isArray(option.values))
      const values = effort?.values.filter(value => typeof value === "string") ?? []
      if (!values.length) continue
      const key = modelID.toLowerCase()
      byProvider[`${providerID.toLowerCase()}/${key}`] = values
      if (model.canonical_model_id?.toLowerCase() === `${providerID.toLowerCase()}/${key}`) owner[key] = values
    }
  }
  return { owner, byProvider }
}

// Canonical owner data is reference material, never evidence for another route.
export function catalogLevels(catalog, providerID, modelID) {
  return catalog?.byProvider?.[`${String(providerID).toLowerCase()}/${String(modelID).toLowerCase()}`]
}
export function resolveLevels({ probe }) { return freshEvidence(probe) ? probe.levels : undefined }
export function cacheDir() { return process.env.EFFORT_DISCOVERY_HOME ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "effort-discovery") }
export function configPath() { return process.env.EFFORT_DISCOVERY_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "effort-discovery.json") }
async function readJson(path) { try { return JSON.parse(await readFile(path, "utf8")) } catch { return undefined } }
export async function loadConfig() { const config = await readJson(configPath()); return isObject(config) ? config : {} }
export class FileCache {
  constructor(dir = cacheDir()) { this.dir = dir; this.path = join(dir, "cache.json") }
  async load() { if (!this.data) this.data = await readJson(this.path) ?? {}; return this.data }
  async get(providerID, modelID) { return (await this.load())[`${providerID}/${modelID}`] }
  async set(providerID, modelID, result) {
    const data = await this.load()
    data[`${providerID}/${modelID}`] = result
    await mkdir(dirname(this.path), { recursive: true })
    await writeFile(this.path, JSON.stringify(data, null, 2))
    return result
  }
  async all() { return { ...(await this.load()) } }
}
export const CATALOG_KEY = "catalog.json"
export async function loadCatalog({ dir = cacheDir(), ttlMs = CATALOG_TTL_MS, fetchImpl = fetch } = {}) {
  const path = join(dir, CATALOG_KEY)
  const cached = await readJson(path)
  if (cached?.at <= Date.now() && Date.now() - cached.at < ttlMs) return cached
  const response = await fetchImpl(MODELSDEV_URL, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) return undefined
  const catalog = { at: Date.now(), ...buildCatalog(await response.json()) }
  await mkdir(dir, { recursive: true })
  await writeFile(path, JSON.stringify(catalog))
  return catalog
}
export const __internal = { isObject }
