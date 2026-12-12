#!/usr/bin/env node
import { readFileSync } from "node:fs"
import {
  CLAUDE_LEVELS,
  cachePath,
  claudeSettingsPath,
  findProbe,
  loadAliases,
  normalizeBaseURL,
  probeMatchesGateway,
  readJson,
  unsupportedClaudeLevels,
} from "./lib.mjs"
import { freshEvidence } from "./shared.mjs"

// SessionStart / PostModelSwitch hook：只读缓存，不联网、不改配置
let input = {}
try {
  const raw = readFileSync(0, "utf8")
  if (raw.trim().length > 0) input = JSON.parse(raw)
} catch {}

const aliases = loadAliases()
const modelName = (typeof input?.model === "string" ? input.model : input?.model?.id) ?? input?.to_model ?? input?.model_id ?? input?.requested_model ?? ""
const probe = modelName ? findProbe(modelName, aliases) : undefined

const lines = []
const currentCache = readJson(cachePath())
const activeSettings = readJson(claudeSettingsPath()) ?? {}
const activeBaseURL = process.env.ANTHROPIC_BASE_URL ?? activeSettings.env?.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"
const activeMatches = (probe) => normalizeBaseURL(probe?.baseURL) === normalizeBaseURL(activeBaseURL)
const fresh = (probe) => Number.isFinite(probe?.at) && probe.at <= Date.now() && Date.now() - probe.at < 6 * 60 * 60 * 1000

if (probe?.direct && freshEvidence(probe) && probeMatchesGateway(probe) && activeMatches(probe)) {
  const supported = probe.levels.filter((level) => CLAUDE_LEVELS.includes(level))
  const unsupported = unsupportedClaudeLevels(probe.levels)
  const canonical = aliases[modelName]
  lines.push(
    `${modelName} 的网关声明档位: ${probe.levels.join(" / ")}（证据: ${probe.source}, ${probe.from}）`,
  )
  if (canonical) lines.push(`网关别名映射: ${modelName} → ${canonical}`)
  if (unsupported.length > 0) {
    lines.push(
      `网关声明未列出 ${unsupported.join(" / ")}；Claude 的选择器仍可能显示这些档位。`,
    )
  } else {
    lines.push("已有声明覆盖 Claude 的全部选项；不能据此保证推理效果。")
  }
} else {
  // 没有证据：明确说明，而不是编造
  lines.push(
    `${modelName || "当前模型"}: 尚无此路由的可信 effort 声明，插件不改写档位。`,
  )
  if (probe) lines.push(`最近一次探测: ${probe.source}（${probe.from}）`)
   if (probe?.direct && probe.evidenceVersion !== 3) lines.push("旧版缓存可能含未经验证的推断，请重新探测。")
   if (probe?.direct && probe.evidenceVersion === 3 && (!probeMatchesGateway(probe) || !activeMatches(probe))) lines.push("缓存网关与当前 Claude 路由或 provider 配置不一致，请核对并重新探测。")
   if (probe?.direct && probe.evidenceVersion === 3 && !fresh(probe)) lines.push("缓存已过期，请重新探测。")
  if (probe && !probe.direct && probe.levels?.length) {
    lines.push(`别名对应的其他网关/协议仅供参考: ${probe.levels.join(" / ")}；不能作为当前路由的支持结论。`)
  }
  if (modelName && !aliases[modelName]) {
    lines.push("提示: 可在 ~/.config/effort-discovery.json 的 aliases 里把该别名映射到真实模型 id。")
  }
}

if (currentCache?.models && probeMatchesGateway(currentCache) && activeMatches(currentCache)) {
  const others = Object.entries(currentCache.models)
    .filter(([model, info]) => model !== modelName && freshEvidence(info))
    .map(([model, info]) => `${model}: ${(info.levels ?? []).join(" ") || "unknown"}`)
  if (others.length > 0) lines.push(`其他模型缓存: ${others.join("; ")}`)
}

const age = probe?.at ? Math.round((Date.now() - probe.at) / 60000) : null
const message =
  `effort-discovery${age !== null ? `（${age} 分钟前探测）` : ""}:\n${lines.join("\n")}\n` +
  `刷新请运行 /effort-discovery:probe-effort。`

process.stdout.write(
  JSON.stringify({
    systemMessage: message.slice(0, 1000),
    hookSpecificOutput: {
      hookEventName: input?.hook_event_name ?? "SessionStart",
      additionalContext: `网关 effort 实测结果：\n${lines.join("\n")}`,
    },
  }) + "\n",
)
