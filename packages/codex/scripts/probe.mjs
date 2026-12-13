#!/usr/bin/env node
import {
  validEffort,
  activeRoute,
  cachePath,
  loadConfig,
  nativeCatalog,
  probeCatalogEntry,
  readJson,
  resolveSecret,
  writeJson,
} from "./lib.mjs"
import { mergeEvidence, routeKey, normalizeBaseURL, saveProbe } from "./shared.mjs"

function parse(argv) {
  const args = { models: [] }
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i]
    if (item === "--json") args.json = true
    else if (item === "--provider") args.provider = argv[++i]
    else if (item === "--model") args.models.push(argv[++i])
    else if (item === "--no-native") args.noNative = true
    else if (item === "--help" || item === "-h") args.help = true
    else if (!item.startsWith("-")) args.models.push(item)
  }
  return args
}

const HELP = `用法: node probe.mjs [--provider <id>] [--model <slug> ...] [--no-native] [--json]

1) 获取网关原生 catalog（GET {baseURL}/models 里的 supported_reasoning_levels）；
2) 对每个模型探测 Responses 的非法 reasoning.effort（两次极小请求）；
   一致回显优先，原生 catalog 兜底。可在 provider.catalogChecks 中为精确 slug 指定两个待复核的目录档位。
provider 来自 ${"~/.config/effort-discovery.json"}，默认匹配当前 Codex 的 base_url。
结果写入 ${cachePath()}。
`

const args = parse(process.argv.slice(2))
if (args.help) {
  process.stdout.write(HELP)
  process.exit(0)
}

const config = loadConfig()
const providers = Object.entries(config.providers ?? {})
const providerID =
  args.provider ??
  process.env.CODEX_EFFORT_PROVIDER ??
  providers.find(([, entry]) => normalizeBaseURL(entry.baseURL ?? entry.url) === normalizeBaseURL(activeRoute()?.baseURL))?.[0]
const entry = providerID ? config.providers?.[providerID] : undefined
if (!entry) {
  process.stderr.write(`no provider: add one to ~/.config/effort-discovery.json\n`)
  process.exit(2)
}
if (![undefined, "openai", "responses", "openai-responses"].includes(entry.api)) {
  process.stderr.write(`provider "${providerID}" is not configured for OpenAI-compatible requests\n`)
  process.exit(2)
}

const baseURL = entry.baseURL ?? entry.url
const apiKey = resolveSecret(entry.apiKey)
const headers = entry.headers ?? {}

const route = routeKey({ baseURL, apiKey, headers, api: "responses" })
const result = { at: Date.now(), provider: providerID, baseURL, api: "responses", route, models: {} }

const native = args.noNative ? undefined : await nativeCatalog({ baseURL, apiKey, headers })
const configured = Array.isArray(entry.models) ? entry.models : []
const models = [...new Set(args.models.length ? args.models : [...Object.keys(native ?? {}), ...configured])]
if (!models.length) { console.error("no models: pass --model or configure models"); process.exit(2) }

const previous = readJson(cachePath())
const previousModels =
  previous?.provider === providerID && previous.route === route && previous?.models && typeof previous.models === "object"
    ? previous.models
    : {}

for (const model of models) {
  const nativeLevels = native?.[model] ?? null
  const probed = await probeCatalogEntry({ baseURL, apiKey, model, headers }, nativeLevels, entry.catalogChecks?.[model])
  const validated = probed.source === "validated" && Array.isArray(probed.levels) && probed.levels.length > 0

  // 优先使用当前路由的明确声明，原生 catalog 仅提供元数据。
  const levels = validated
    ? probed.levels.filter(validEffort)
    : nativeLevels && probed.source === "no-validation" ? nativeLevels.filter(validEffort) : null

  const entryResult = {
    ...probed,
    levels,
    evidenceVersion: 3,
    source: validated
      ? "validated"
      : levels?.length
        ? "native-catalog"
        : probed.source,
    rawLevels: probed.levels,
    nativeLevels,
    at: Date.now(),
  }

  // Failed probes retain only dated history; it never becomes current support.
  result.models[model] = mergeEvidence(entryResult, previousModels[model], previous?.route === route)
  await new Promise((resolve) => setTimeout(resolve, 200))
}

saveProbe(cachePath(), result, args.models.length > 0, readJson, writeJson)

if (args.json) {
  process.stdout.write(JSON.stringify(result, null, 2) + "\n")
} else {
  const rows = [["model", "levels", "source"]]
  for (const [model, info] of Object.entries(result.models)) {
    rows.push([model, (info.levels ?? []).join(" ") || "(unknown)", info.source])
  }
  const widths = rows[0].map((_, column) =>
    Math.max(...rows.map((row) => String(row[column] ?? "").length)),
  )
  for (const row of rows) {
    process.stdout.write(
      row.map((cell, index) => String(cell ?? "").padEnd(widths[index])).join("  ") + "\n",
    )
  }
}
