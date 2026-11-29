#!/usr/bin/env node
import { readFileSync } from "node:fs"
import { AGY_LEVELS, cacheMatchesProvider, cachePath, evidenceFor, matchingModel, readJson } from "./lib.mjs"

// PreInvocation 守卫：用户/模型提到不支持的档位时提醒（只提醒，不终止会话）
let input = {}
try {
  const raw = readFileSync(0, "utf8")
  if (raw.trim()) input = JSON.parse(raw)
} catch {}

const cache = readJson(cachePath())
if (!cache?.models) process.exit(0)
if (!cacheMatchesProvider(cache)) process.exit(0)
if (!Number.isFinite(cache.at) || cache.at > Date.now() || Date.now() - cache.at >= 6 * 60 * 60 * 1000) process.exit(0)

const modelName = input?.modelName ?? ""
const entries = Object.entries(cache.models)
const current = matchingModel(entries, modelName)
if (!current) process.exit(0)
const observedAt = current[1]?.observedAt ?? current[1]?.at
if (!Number.isFinite(observedAt) || observedAt > Date.now() || Date.now() - observedAt >= 6 * 60 * 60 * 1000) process.exit(0)

const { gateway, agy } = evidenceFor(current[1])

const text = String(input?.lastUserInput ?? "")
const mentioned = [...text.matchAll(/(?:--effort\s+|\/effort\s+)([a-z]+)/gi)].map((m) =>
  m[1].toLowerCase(),
)
const offending = mentioned.filter((level) => AGY_LEVELS.includes(level) &&
  ((gateway !== null && !gateway.includes(level)) || (agy !== null && !agy.includes(level))))
if (offending.length === 0) process.exit(0)

const message =
  `⚠️ ${current[0]} 的已有网关或 agy 声明未列出 ${offending.join(", ")}；` +
  `两者可能使用不同路由，请核对后再选择。`

process.stdout.write(
  JSON.stringify({
    injectSteps: [{ errorMessage: { userMessage: message } }],
  }) + "\n",
)
