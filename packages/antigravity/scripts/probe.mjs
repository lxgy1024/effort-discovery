#!/usr/bin/env node
import {
  agyAvailable,
  agySettingsPath,
  cachePath,
  loadConfig,
  evidenceFor,
  probeOpenAI,
  readJson,
  resolveSecret,
  writeJson,
} from "./lib.mjs"

function parse(argv) {
  const args = { models: [] }
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i]
    if (item === "--json") args.json = true
    else if (item === "--provider") args.provider = argv[++i]
    else if (item === "--model") args.models.push(argv[++i])
    else if (item === "--agy") args.agy = true
    else if (item === "--help" || item === "-h") args.help = true
    else if (!item.startsWith("-")) args.models.push(item)
  }
  return args
}

const HELP = `用法: node probe.mjs [--provider <id>] [--model <id> ...] [--agy] [--json]

--provider 默认取 ${"~/.config/effort-discovery.json"} 里第一个 openai provider，
也可以用 --provider 指定；网关地址/密钥/模型列表都来自该 provider。
--agy 额外调用 agy 自己的 "\${/effort}" 命令，交叉验证 agy 认为可用的档位。
输出写入 ${cachePath()}。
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
  process.env.AGY_EFFORT_PROVIDER ??
  providers.find(([, entry]) => (entry.api ?? "openai") === "openai")?.[0]

const entry = providerID ? config.providers?.[providerID] : undefined
if (!entry) {
  process.stderr.write(
    `no provider: add one to ${"~/.config/effort-discovery.json"} or pass --provider\n`,
  )
  process.exit(2)
}
if (entry.api && entry.api !== "openai") {
  process.stderr.write(`provider "${providerID}" is not configured for OpenAI-compatible requests\n`)
  process.exit(2)
}

let models = args.models
if (models.length === 0) {
  const settings = readJson(agySettingsPath())
  const custom = settings?.customModelsConfig?.customModels ?? {}
  for (const value of Object.values(custom)) {
    if (typeof value?.modelName === "string") {
      const match = /\/models\/(.+)$/.exec(value.modelName)
      if (match) models.push(match[1])
    }
  }
}
if (models.length === 0) models = Array.isArray(entry.models) ? entry.models : []
if (models.length === 0) {
  process.stderr.write("no models: pass --model or configure models in effort-discovery.json\n")
  process.exit(2)
}

const previousCache = readJson(cachePath())
const result = {
  at: Date.now(),
  provider: providerID,
  baseURL: entry.baseURL ?? entry.url,
  models:
    previousCache?.provider === providerID && previousCache?.baseURL === (entry.baseURL ?? entry.url) &&
    previousCache?.models && typeof previousCache.models === "object"
      ? { ...previousCache.models }
      : {},
}

for (const model of models) {
  const probed = await probeOpenAI({
    baseURL: entry.baseURL ?? entry.url,
    apiKey: resolveSecret(entry.apiKey),
    model,
    headers: entry.headers ?? {},
  })
  const agy = args.agy ? agyAvailable(model) : undefined

  // 无新证据时保留既有 validated 结果——网关可能暂时放行非法值。
  const previousInfo = result.models[model]
  const credible =
    previousInfo?.source === "validated" || previousInfo?.keptLevels === true || previousInfo?.restoredLevels === true
  const effectiveProbed =
    probed.source !== "validated" && credible && Array.isArray(previousInfo.levels) && previousInfo.levels.length > 0
      ? { ...probed, levels: previousInfo.levels, keptLevels: true }
      : probed

  const observations = evidenceFor({ ...effectiveProbed, agyAvailable: agy ?? null })

  result.models[model] = {
    ...effectiveProbed,
    agyAvailable: agy ?? null,
    observedAt: Date.now(),
    authority: observations.intersection !== null ? "intersection" : observations.gateway !== null ? "gateway" : observations.agy !== null ? "agy" : null,
    // This comparison is meaningful only if the user confirms the two observations use the same route.
    effective: observations.intersection,
  }
  await new Promise((resolve) => setTimeout(resolve, 200))
}

writeJson(cachePath(), result)

if (args.json) {
  process.stdout.write(JSON.stringify(result, null, 2) + "\n")
} else {
  const rows = [["model", "gateway levels", "agy levels", "intersection*", "source"]]
  for (const [model, info] of Object.entries(result.models)) {
    const observations = evidenceFor(info)
    rows.push([
      model,
      observations.gateway === null ? "(unknown)" : observations.gateway.join(" ") || "(none)",
      observations.agy === null ? "(unknown)" : observations.agy.join(" ") || "(none)",
      observations.intersection === null ? "(unknown)" : observations.intersection.join(" ") || "(none)",
      info.source,
    ])
  }
  const widths = rows[0].map((_, column) =>
    Math.max(...rows.map((row) => String(row[column] ?? "").length)),
  )
  for (const row of rows) {
    process.stdout.write(
      row.map((cell, index) => String(cell ?? "").padEnd(widths[index])).join("  ") + "\n",
    )
  }
  process.stdout.write("* 仅作对照；需自行确认 agy 和探测网关使用相同路由。\n")
}
