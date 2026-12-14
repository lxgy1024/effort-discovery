import type { ModelInfo, ProviderInfo } from "@opencode/client"
import { execSync } from "node:child_process"
import { appendFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { probeEffort, parseLevels, pickLevels, routeKey, normalizeBaseURL, currentEvidence, freshEvidence, mergeEvidence } from "../scripts/shared.mjs"

export { probeEffort, parseLevels, pickLevels }
export type Options = {
  providers?: string[]
  ttlMs?: number
  overrides?: Record<string, Record<string, string[]>>
  debug?: boolean
}

export function resolveSecret(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined
  const raw = value.trim()
  const env = /^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(raw)
  if (env) return process.env[env[1]]?.trim() || undefined
  if (raw.startsWith("!")) {
    try { return String(execSync(raw.slice(1), { encoding: "utf8", timeout: 10_000, windowsHide: true })).trim() || undefined } catch { return undefined }
  }
  return raw
}

function routeFor(provider: Pick<ProviderInfo, "package" | "settings" | "headers">) {
  const settings = provider.settings ?? {}
  const pkg = String(provider.package ?? "")
  const api = pkg.includes("anthropic") ? "anthropic" : /\/openai$/.test(pkg) ? "responses" : "openai"
  return { baseURL: normalizeBaseURL(settings.baseURL ?? settings.api), api,
    apiKey: resolveSecret(settings.apiKey), headers: provider.headers ?? {} }
}

// The runtime `Plugin.define` helper only returns its argument; importing it
// would pull OpenCode's SDK dependency tree into this small plugin.
type PluginContext = {
  options?: Record<string, unknown>
  storage: {
    scan(input: { prefix: string; limit: number; after?: string }): Promise<{ entries: Array<{ key: string; value: any }>; next?: string }>
    set(key: string, value: unknown): Promise<void>
  }
  provider: { list(): Promise<{ data?: ProviderInfo[] }> }
  model: {
    transform(callback: (editor: {
      provider: { list(): Array<{ provider: ProviderInfo }> }
      list(): ModelInfo[]
      update(providerID: unknown, modelID: unknown, update: (draft: ModelInfo) => void): void
    }) => void): Promise<unknown>
    list(): Promise<{ data?: ModelInfo[] }>
    reload(): Promise<void>
  }
}

const plugin = {
  id: "effort-discovery",
  async setup(ctx: PluginContext) {
    const options = (ctx.options ?? {}) as Options
    const ttlMs = options.ttlMs ?? 6 * 60 * 60 * 1000
    const probes = new Map<string, any>()
    let stopped = false
    let timer: ReturnType<typeof setInterval> | undefined
    const key = (providerID: string, modelID: string) => `${providerID}/${modelID}`
    const wanted = (provider: any) => options.providers?.length
      ? options.providers.includes(provider.id)
      : /\/(openai-compatible|openai|anthropic)$/.test(provider.package ?? "") && Boolean(routeFor(provider).baseURL)
    const log = (text: string) => {
      if (options.debug) try { appendFileSync(join(tmpdir(), "effort-discovery-opencode.log"), `${new Date().toISOString()} ${text}\n`) } catch {}
    }

    await ctx.model.transform(editor => {
      const providers = new Map(editor.provider.list().filter(record => wanted(record.provider)).map(record => [String(record.provider.id), record.provider]))
      for (const model of editor.list()) {
        const providerID = String(model.providerID)
        const provider = providers.get(providerID)
        if (!provider) continue
        const modelID = String((model as any).modelID ?? model.id)
        const info = probes.get(key(providerID, modelID))
        const route = routeFor(provider)
        const levels = options.overrides?.[providerID]?.[modelID] ??
          (freshEvidence(info, Date.now(), ttlMs) && info.route === routeKey(route) ? info.levels : undefined)
        if (!levels?.length) continue
        editor.update(model.providerID, model.id, draft => {
          const existing = new Map(draft.variants?.map(variant => [String(variant.id), variant]))
          const field = route.api === "anthropic" ? "effort" : "reasoningEffort"
          draft.variants = levels.map((id: string) => {
            const variant = existing.get(id)
            return { ...variant, id, settings: { ...variant?.settings, [field]: id } }
          }) as typeof draft.variants
        })
      }
    })

    const refresh = async () => {
      const providers = ((await ctx.provider.list()).data ?? []).filter(wanted)
      const models = (await ctx.model.list()).data ?? []
      for (const provider of providers) {
        const route = routeFor(provider)
        if (!route.baseURL) continue
        // Official catalogs already describe the native providers.
        if (!URL.canParse(route.baseURL) || /(^|\.)opencode\.ai$/.test(new URL(route.baseURL).hostname)) continue
        for (const model of models.filter(item => item.providerID === provider.id)) {
          if (stopped) return
          const modelID = String((model as any).modelID ?? model.id)
          if (options.overrides?.[provider.id]?.[modelID]) continue
          const id = key(provider.id, modelID)
          const previous = probes.get(id)
          const matches = previous?.route === routeKey(route)
          if (matches && currentEvidence(previous) && previous.at <= Date.now() && Date.now() - previous.at < ttlMs) continue
          const result = await probeEffort({ ...route, modelID })
          if (stopped) return
          const merged = mergeEvidence(result, previous, matches)
          probes.set(id, merged)
          await ctx.storage.set(`effort/${id}`, merged)
          await ctx.model.reload()
          log(`${id}: ${result.source} ${(result.levels ?? []).join(",")}`)
          if (["http-401", "http-403", "http-429"].includes(result.source)) break
        }
      }
    }
    const bootstrap = async () => {
      let after: string | undefined
      do {
        const page = await ctx.storage.scan({ prefix: "effort/", limit: 500, after })
        for (const entry of page.entries) probes.set(entry.key.slice(7), entry.value)
        after = page.next
      } while (after && !stopped)
      if (stopped) return
      try { await ctx.model.reload(); await refresh() } catch { log("initial refresh failed") }
      if (stopped) return
      let busy = false
      timer = setInterval(async () => {
        if (busy || stopped) return
        busy = true
        try { await ctx.model.reload(); await refresh() } catch { log("refresh failed") } finally { busy = false }
      }, Math.min(ttlMs, 60_000))
      timer.unref?.()
    }
    void bootstrap().catch(() => log("bootstrap failed"))
    return () => { stopped = true; if (timer) clearInterval(timer) }
  },
}

export default plugin
