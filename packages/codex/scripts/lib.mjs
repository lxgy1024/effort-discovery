import { execSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

import { probeEffort, normalizeBaseURL, freshEvidence, routeKey } from "./shared.mjs"
export { parseLevels, pickLevels } from "./shared.mjs"
export const CODEX_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"]
export const validEffort = value => typeof value === "string" && /^[a-z0-9_-]+$/.test(value)

export function codexHome() {
  return process.env.CODEX_HOME ?? join(homedir(), ".codex")
}

export function configPath() {
  return (
    process.env.EFFORT_DISCOVERY_CONFIG ??
    join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "effort-discovery.json")
  )
}

export function cachePath() {
  const dir =
    process.env.EFFORT_DISCOVERY_HOME ??
    join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "effort-discovery")
  return join(dir, "codex.json")
}

export function catalogPath() {
  return join(codexHome(), "model-catalogs", "efforts.json")
}

export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch {
    return undefined
  }
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n")
}

export function loadConfig() {
  const config = readJson(configPath())
  return config && typeof config === "object" ? config : {}
}

export function cacheMatchesProvider(cache) {
  const entry = loadConfig().providers?.[cache?.provider]
  const active = activeRoute()
  return Boolean(entry && [undefined, "openai", "responses", "openai-responses"].includes(entry.api) &&
    cache.api === "responses" && cache.route === routeKey({ ...entry, baseURL: entry.baseURL ?? entry.url, api: "responses", apiKey: resolveSecret(entry.apiKey) }) &&
    active?.api === "responses" && active.credentialsKnown &&
    cache.route === routeKey(active))
}

/** Read the active top-level provider; refuse unknown/profile-specific overrides. */
export function activeRoute() {
  try {
    const text = readFileSync(join(codexHome(), "config.toml"), "utf8")
    const top = text.split(/^\s*\[/m)[0]
    const id = /^\s*model_provider\s*=\s*["']([^"']+)["']/m.exec(top)?.[1]
    if (!id) return undefined
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const section = new RegExp(`^\\s*\\[model_providers\\.${escaped}\\]\\s*$([\\s\\S]*?)(?=^\\s*\\[|$(?![\\s\\S]))`, "m").exec(text)?.[1]
    const baseURL = /^\s*base_url\s*=\s*["']([^"']+)["']/m.exec(section ?? "")?.[1]
    const api = /^\s*wire_api\s*=\s*["']([^"']+)["']/m.exec(section ?? "")?.[1]
    const value = key => new RegExp(`^\\s*${key}\\s*=\\s*(["'])(.*?)\\1\\s*(?:#.*)?$`, "m").exec(section ?? "")?.[2]
    const token = value("experimental_bearer_token")
    const envKey = value("env_key")
    const requiresAuth = /^\s*requires_openai_auth\s*=\s*true\s*$/m.test(section ?? "")
    // Unknown auth/header/profile overrides cannot establish route identity.
    const overridden = /^\s*profile\s*=/m.test(top) || /(?:http_headers|env_http_headers|query_params)/.test(section ?? "") ||
      new RegExp(`\\[model_providers\\.${escaped}\\.(?:http_headers|env_http_headers|query_params)\\]`).test(text)
    const apiKey = token ?? (envKey ? process.env[envKey] : undefined)
    const credentialsKnown = !overridden && (Boolean(apiKey) || !requiresAuth && !envKey && token === undefined)
    return baseURL ? { id, baseURL, api, apiKey, credentialsKnown } : undefined
  } catch { return undefined }
}

export function resolveSecret(value) {
  if (typeof value !== "string") return undefined
  const raw = value.trim()
  if (!raw) return undefined
  const env = /^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(raw)
  if (env) return process.env[env[1]]?.trim() || undefined
  if (raw.startsWith("!")) {
    try {
      return String(execSync(raw.slice(1).trim(), { encoding: "utf8", timeout: 10_000 })).trim()
    } catch {
      return undefined
    }
  }
  return raw
}

export const probeOpenAI = ({ model, ...input }) => probeEffort({ ...input, modelID: model, api: "responses" })

// Some proxies normalize unknown strings but explicitly reject named catalog
// entries. Only test a configured pair on this exact Responses route and slug.
export async function probeCatalogEntry(input, nativeLevels, pair) {
  const initial = await probeOpenAI(input)
  if (!Array.isArray(pair) || pair.length !== 2 || new Set(pair).size !== 2 ||
      !pair.every(value => validEffort(value) && nativeLevels?.includes(value))) return initial
  if (initial.source !== "no-validation" && !(["http-400", "http-422"].includes(initial.source) &&
      initial.observations.every(o => [400, 422].includes(o.status)))) return initial

  const checked = await probeOpenAI({ ...input, sentinels: pair })
  const catalogCheck = { efforts: pair, source: checked.source, observations: checked.observations }
  if (checked.source === "no-validation") return { ...initial, catalogCheck }
  const audit = { initial: { source: initial.source, observations: initial.observations }, catalogCheck }
  if (checked.source === "validated" && pair.some(value => checked.levels.includes(value))) {
    return { ...checked, ...audit, levels: null, source: "inconsistent" }
  }
  return { ...checked, ...audit }
}

/** 网关如果直接提供 Codex 原生 catalog（含 supported_reasoning_levels），优先用它 */
export async function nativeCatalog({ baseURL, apiKey, headers = {}, timeoutMs = 15_000 }) {
  try {
    const response = await fetch(`${String(baseURL).replace(/\/+$/, "")}/models`, {
      headers: {
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return undefined
    const json = await response.json()
    const models = Array.isArray(json?.models) ? json.models : Array.isArray(json?.data) ? json.data : []
    const mapped = {}
    for (const model of models) {
      const slug = model.slug ?? model.id
      const levels = model.supported_reasoning_levels
      if (typeof slug !== "string" || !Array.isArray(levels)) continue
      const values = levels.map((item) => (typeof item === "string" ? item : item?.effort)).filter(Boolean)
      if (values.length > 0) mapped[slug] = values
    }
    return Object.keys(mapped).length > 0 ? mapped : undefined
  } catch {
    return undefined
  }
}

/**
 * 把探测缓存里的正确档位修补进 catalog（就地修改传入对象）。
 * 只按 slug 精确匹配；相同后缀可能代表不同 provider 或路由。
 * 返回变更列表。
 */
export function patchCatalog(catalog, cacheModels, now = Date.now()) {
  const changes = []
  if (!catalog?.models || !cacheModels) return changes

  for (const model of catalog.models) {
    const info = cacheModels[model.slug]
    if (!freshEvidence(info, now) || info.api !== "responses") continue
    const desired = [...new Set(info.levels.filter(validEffort))]
    // Unknown/non-representable values must never produce an invalid or empty catalog.
    if (desired.length === 0) continue
    const before = (model.supported_reasoning_levels ?? []).map((item) =>
      typeof item === "string" ? item : item.effort,
    )
    if (before.join(",") === desired.join(",") && desired.includes(model.default_reasoning_level)) continue
    const existing = new Map((model.supported_reasoning_levels ?? []).filter(item => item?.effort).map(item => [item.effort, item]))
    model.supported_reasoning_levels = desired.map(effort => existing.get(effort) ?? { effort, description: effort })
    if (!desired.includes(model.default_reasoning_level)) {
      model.default_reasoning_level = desired.includes("medium") ? "medium" : desired[0]
    }
    changes.push({
      model: model.slug,
      before: before.join(",") || "(none)",
      after: desired.join(","),
    })
  }
  return changes
}

/** config.toml 当前指向的 catalog 文件路径（没有则为 undefined） */
export function configCatalogTarget() {
  try {
    const config = readFileSync(join(codexHome(), "config.toml"), "utf8")
    const match = /^\s*model_catalog_json\s*=\s*['"](.+?)['"]/m.exec(config)
    return match ? match[1].replace(/\\\\/g, "\\") : undefined
  } catch {
    return undefined
  }
}

/** 读取当前生效的 catalog（codex debug models 优先，其次 config.toml 的 model_catalog_json） */
export function currentCatalog() {
  const target = configCatalogTarget()
  const fromConfig = target ? readJson(target) : undefined
  if (fromConfig?.models) return { catalog: fromConfig, source: target }

  try {
    const output = execSync("codex debug models", { encoding: "utf8", timeout: 60_000, windowsHide: true })
    const parsed = JSON.parse(output)
    if (parsed?.models) return { catalog: parsed, source: "codex debug models" }
  } catch {}

  return undefined
}
