import { createHash } from "node:crypto"

export const EVIDENCE_VERSION = 3
export const PROBE_SENTINELS = ["effort-discovery-invalid-a", "effort-discovery-invalid-b"]
export const KNOWN_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"]
export const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000

export function normalizeBaseURL(value) {
  return typeof value === "string" ? value.replace(/\/+$/, "").replace(/\/(chat\/completions|responses|messages)$/, "") : undefined
}

export function protocol(api) {
  if (["responses", "openai-responses"].includes(api)) return "responses"
  if (["anthropic", "anthropic-messages"].includes(api)) return "anthropic"
  return "openai"
}

// Fingerprint secrets/headers without persisting them in evidence or logs.
export function routeKey({ baseURL, api = "openai", apiKey, headers = {} }) {
  return createHash("sha256").update(JSON.stringify([
    normalizeBaseURL(baseURL), protocol(api), apiKey ?? "",
    Object.entries(headers).sort(([a], [b]) => a.localeCompare(b)),
  ])).digest("hex")
}

export function parseLevels(text) {
  if (typeof text !== "string") return null
  let message = text
  try {
    const json = JSON.parse(text)
    message = typeof json.error === "string" ? json.error : json.error?.message ?? json.message ?? text
  } catch {}
  const match = /(?:valid\s+levels?\s*:|(?:supported|allowed|valid)\s+(?:levels|values|efforts)[^:\n]*[:\-]|expected one of|\(valid:)\s*([^\n}]+)/i.exec(message)
  if (!match) return null
  const quoted = /^\s*[`'"]/.test(match[1])
  const tokens = quoted ? match[1].match(/[`'"]([a-z0-9_-]+)[`'"]/gi) : null
  const levels = tokens?.length
    ? tokens.map(value => value.slice(1, -1).toLowerCase())
    : (/^[a-z0-9_-]+(?:\s*,\s*[a-z0-9_-]+)*/i.exec(match[1])?.[0] ?? "").split(/\s*,\s*/).filter(Boolean).map(value => value.toLowerCase())
  return levels.length ? [...new Set(levels)] : null
}

// Conflicting replies are not a license to invent an intersection. List size
// cannot distinguish a model declaration from a generic gateway enum.
export function pickLevels(candidates) {
  if (candidates.length < 2 || candidates.some(levels => !levels?.length)) return null
  const first = [...new Set(candidates[0])]
  return candidates.every(levels => levels.length === first.length && levels.every(level => first.includes(level))) ? first : null
}

export function currentEvidence(info) {
  if (info?.evidenceVersion !== EVIDENCE_VERSION) return false
  // Pre-0.8.1 Chat declarations lack a positive control. Re-probe those only.
  if (info.api === "openai" && info.source === "validated") {
    return Array.isArray(info.checks) && Array.isArray(info.levels) &&
      info.checks.some(check => check?.outcome === "reply" && info.levels.includes(check.effort))
  }
  return true
}

export function freshEvidence(info, now = Date.now(), ttlMs = DEFAULT_TTL_MS) {
  return currentEvidence(info) && ["validated", "native-catalog", "candidate-tested"].includes(info.source) &&
    Array.isArray(info.levels) && info.levels.length > 0 && Number.isFinite(info.at) && info.at <= now && now - info.at < ttlMs
}

export function mergeEvidence(current, previous, sameRoute) {
  if (current.levels || !sameRoute) return current
  const history = previous?.levels ? previous : previous?.historical
  // History never becomes current support and never acquires a new timestamp.
  return history?.levels?.length ? { ...current, historical: { levels: history.levels, source: history.source, at: history.at } } : current
}

// Partial refreshes keep siblings with their own dates, only on the same route.
export function saveProbe(file, result, partial, read, write) {
  const previous = partial && read(file)
  const same = previous?.provider === result.provider && previous?.route === result.route
  write(file, same ? { ...result, models: { ...previous.models, ...result.models } } : result)
}

function rejectedControl(status, text, value) {
  if (![400, 422].includes(status)) return false
  if (/reasoning[._]effort/i.test(text) && text.includes(value)) return true
  try {
    const error = JSON.parse(text)?.error
    return error?.type === "invalid_request_error" && /^upstream rejected the request as invalid\b/i.test(error.message)
  } catch { return false }
}

async function checkCandidates(request, names) {
  const checks = []
  const accepted = []
  for (const effort of [null, ...names]) {
    const response = await request(effort)
    const json = await response.json().catch(() => null)
    const ok = response.ok && !json?.error && Array.isArray(json?.output) &&
      (json.status === "completed" || (json.status === "incomplete" && ["max_output_tokens", "length"].includes(json.incomplete_details?.reason)))
    const rejected = [400, 422].includes(response.status) && /reasoning[._]effort/i.test(json?.error?.message ?? "")
    checks.push({ effort, status: response.status, outcome: ok ? json.status : rejected ? "rejected" : "unknown" })
    if (!ok && (!effort || !rejected)) return { checks, levels: null }
    if (ok && effort) accepted.push(effort)
  }
  // Some proxies redact the field in invalid_request_error. Check again after
  // the successful requests so a recovering outage cannot look like validation.
  const control = "effort-discovery-invalid-final"
  const last = await request(control)
  const rejected = rejectedControl(last.status, await last.text(), control)
  checks.push({ effort: control, status: last.status, outcome: rejected ? "rejected" : "unknown" })
  return { checks, levels: rejected && accepted.length ? accepted : null }
}

export async function probeEffort({ baseURL, apiKey, modelID, api = "openai", headers = {}, timeoutMs = 20_000, sentinels = PROBE_SENTINELS, verifyCandidates = false, candidateLevels = KNOWN_EFFORTS }) {
  const wire = protocol(api)
  const route = routeKey({ baseURL, api: wire, apiKey, headers })
  const finish = (source, levels = null, observations = []) => ({ levels, source, at: Date.now(), evidenceVersion: EVIDENCE_VERSION, api: wire, route, observations })
  const base = normalizeBaseURL(baseURL)
  if (!base) return finish("error")
  const observations = []
  const candidates = []
  const request = sentinel => {
    const body = wire === "responses"
      ? { model: modelID, input: "ping", max_output_tokens: 16, stream: false, ...(sentinel === null ? {} : { reasoning: { effort: sentinel } }) }
      : wire === "anthropic"
        ? { model: modelID, messages: [{ role: "user", content: "ping" }], max_tokens: 16, output_config: { effort: sentinel } }
        : { model: modelID, messages: [{ role: "user", content: "ping" }], max_tokens: 1, stream: false, reasoning_effort: sentinel }
    const endpoint = wire === "responses" ? `${base}/responses` : wire === "anthropic" ? `${base.replace(/\/v1$/, "")}/v1/messages` : `${base}/chat/completions`
    return fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        ...(wire === "anthropic" ? { "anthropic-version": "2023-06-01", ...(apiKey ? { "x-api-key": apiKey } : {}) } : {}), ...headers },
      body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
    })
  }
  const controls = [...new Set(sentinels)]
  if (controls.length < 2) return finish("error")
  let effortRejections = 0
  for (const sentinel of controls) {
    try {
      const response = await request(sentinel)
      const text = await response.text()
      const invalid = [400, 422].includes(response.status)
      const schemaOnly = invalid && /deserialize|unknown variant|enum value|enumeration/i.test(text)
      const levels = invalid && /effort|valid levels/i.test(text) ? parseLevels(text) : null
      if (rejectedControl(response.status, text, sentinel)) effortRejections++
      observations.push({ status: response.status, levels, ...(schemaOnly ? { schemaOnly: true } : {}) })
      if (levels) candidates.push(levels)
      if ([401, 403, 429].includes(response.status)) return finish(`http-${response.status}`, null, observations)
    } catch { return finish("error", null, observations) }
  }
  if (observations.some(o => o.schemaOnly)) return finish("schema-enum", null, observations)
  const levels = observations.length === candidates.length ? pickLevels(candidates) : null
  // A proxy can list valid levels before forwarding to a Chat model that
  // rejects the parameter itself. Check one declared value, preferring low.
  if (levels && wire === "openai") {
    const effort = levels.includes("low") ? "low" : levels.find(level => !["none", "auto"].includes(level)) ?? levels[0]
    try {
      const response = await request(effort)
      const text = await response.text()
      let json
      try { json = JSON.parse(text) } catch {}
      const reply = response.ok && !json?.error && Array.isArray(json?.choices) && json.choices.length > 0
      const rejected = [400, 422].includes(response.status) && /reasoning[._]effort|\beffort\b/i.test(text)
      const source = reply ? "validated" : rejected ? "inconsistent" : response.ok ? "inconclusive" : `http-${response.status}`
      const checks = [{ effort, status: response.status, outcome: reply ? "reply" : rejected ? "rejected" : "unknown" }]
      return { ...finish(source, reply ? levels : null, observations), checks }
    } catch { return finish("error", null, observations) }
  }
  if (levels) return finish("validated", levels, observations)
  if (candidates.length) return finish("inconsistent", null, observations)
  if (verifyCandidates === true && wire === "responses" && effortRejections === controls.length) {
    try {
      const tested = await checkCandidates(request, KNOWN_EFFORTS.filter(level => candidateLevels.includes(level)))
      return { ...finish(tested.levels ? "candidate-tested" : "inconclusive", tested.levels, observations), checks: tested.checks }
    } catch { return finish("error", null, observations) }
  }
  if (observations.every(o => o.status >= 200 && o.status < 300)) return finish("no-validation", null, observations)
  if (observations.some(o => o.status >= 200 && o.status < 300)) return finish("inconsistent", null, observations)
  return finish(`http-${observations.at(-1)?.status ?? "unknown"}`, null, observations)
}
