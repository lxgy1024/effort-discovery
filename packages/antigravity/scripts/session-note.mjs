#!/usr/bin/env node
import { readFileSync } from "node:fs"
import { cacheMatchesProvider, cachePath, evidenceFor, matchingModel, readJson } from "./lib.mjs"

let input = {}
try {
  const raw = readFileSync(0, "utf8")
  if (raw.trim()) input = JSON.parse(raw)
} catch {}

const cache = readJson(cachePath())
if (!cache?.models) process.exit(0)
if (!cacheMatchesProvider(cache)) process.exit(0)

const modelName = input?.modelName ?? ""
const entries = Object.entries(cache.models)
const current = matchingModel(entries, modelName)

const describe = ([model, info]) => {
  const { gateway, agy, intersection } = evidenceFor(info)
  const show = (levels) => levels === null ? "未知" : levels.join(", ") || "无"
  const at = gateway ? info.at : agy ? info.agyAt : info.at
  const age = Number.isFinite(at) ? `${Math.round((Date.now() - at) / 60000)}分钟前` : "时间未知"
  return `${model} (${age}): 网关=${show(gateway)}; agy=${show(agy)}; 交集=${show(intersection)}${info.historical ? `; 历史声明=${info.historical.levels.join(", ")}（${new Date(info.historical.at).toISOString()}，不作为当前证据）` : ""}`
}

const lines = current
  ? [`当前模型 ${modelName} → ${describe(current)}`, `其他: ${entries.filter(([m]) => m !== current[0]).map(describe).join("; ") || "无"}`]
  : entries.map(describe)

const age = Math.round((Date.now() - (cache.at ?? Date.now())) / 60000)
const message =
  `effort-discovery：档位证据（${age} 分钟前）\n${lines.join("\n")}\n` +
  `网关与 agy 可能走不同路由；交集仅供对照，并不证明请求生效。需要刷新请运行探测技能。`

process.stdout.write(
  JSON.stringify({
    injectSteps: [{ systemMessage: { systemMessage: message.slice(0, 9000) } }],
  }) + "\n",
)
