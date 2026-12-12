# 2026-12-12 compatibility verification

Target plugin release: 0.7.1. Tests distinguish gateway declarations, request acceptance, host metadata, actual plugin loading and historical caches. None of these measures reasoning quality. The 0.7.0 tag was blocked before publishing by a Node 22/24 test-runner invocation incompatibility; 0.7.1 corrects the invocation.

## Host contracts

| Host | Installed version | Verified interface |
|---|---|---|
| OpenCode | 2.5.1 | Official V2 plugin/model transform/storage docs; SDK 2.5.1; route/TTL transform tests |
| Claude Code | 2.1.346 | Strict manifest validation; SessionStart/PostModelSwitch; new string model payload |
| Codex | 0.177.3 | Tagged Rust ReasoningEffort schema supports none, ultra, persistent and custom strings; debug models catalog |
| DeepSeek Harness | 0.3.0-alpha.1 | Installed Cordis 4.2.0-alpha.4 waterfall; llm-pi-ai config schema; credential-reference service |
| Antigravity | 1.5.29 | Strict plugin validation; models enumeration; /effort for all 20 account models |

Sources: [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server), [Claude changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md), [Codex tagged schema](https://github.com/openai/codex/blob/rust-v0.177.3/codex-rs/protocol/src/openai_models.rs), installed dsh source/types, `agy changelog` and CLI help.

## Gateway inventory and requests

The union of configured and enumerated model IDs contains 78 route/model entries across six routes. Inventories can change during the test: five retired Gemini entries disappeared from the TS catalog on the second read. The detailed observations are in [gateway-results-2026-12-12.json](gateway-results-2026-12-12.json). IDs on different routes/protocols are intentionally separate.

| Route | Protocol | Entries | Result |
|---|---|---:|---|
| TS | Chat Completions | 24 | Five models returned consistent declarations and accepted every declared effort. Qwen declares six but valid requests fail for insufficient credits. DeepSeek accepts invalid values; SWE baseline works but discovery timed out. Retired Gemini models return 404. Eight image models excluded from effort probes. |
| NVIDIA | Chat Completions | 33 | Thirteen models return a generic JSON schema enum, which does not establish model support. Baseline requests distinguish accessible models from retired/task-specific endpoints. Ten non-chat identifiers excluded. |
| Claude proxy | Messages | 12 | Includes configured aliases and gateway-listed IDs. No current model-specific effort declaration; some stale aliases fail, and some upstream routes reject authentication. |
| Codex proxy | Responses | 5 | Invalid values accepted for TS models; native catalog metadata available. OmniAI aliases fail invalid-effort requests; baseline may work. |
| OmniAI | Responses | 2 | Invalid-effort requests return 502; baseline requests return 200. Effort support remains unknown. |
| agentrouter | Responses | 2 | Both models return 503 using dsh's stored credential reference. |

The declaration/acceptance checks establish:

| TS model | Declaration | Each listed effort request |
|---|---|---|
| gpt-6.1-terra | low, medium, high, xhigh, max | 200 |
| gpt-5.6-luna | low, medium, high, xhigh, max | 200 |
| gpt-5.6-terra | low, medium, high, xhigh, max | 200 |
| gpt-6-luna | low, medium, high, xhigh, max | 200 |
| codex-auto-review | low, medium, high, xhigh | 200 |
| qwen3.8-max | none, auto, low, medium, high, max | 400: upstream insufficient credits |

DeepSeek's historical four-level cache is not fresh evidence. Codex's local proxy metadata differs from direct TS Chat Completions, so it is not overwritten with the direct-route result. Existing host defaults remain unverified when discovery is inconclusive.

## Antigravity account models

All 20 rows from `agy models` were queried in the installed host. Full results: [agy-results-2026-12-12.json](agy-results-2026-12-12.json).

| Family | Model rows | Host /effort result |
|---|---:|---|
| Gemini 4 Neon | 4 | low, medium, high, xhigh |
| Gemini 4 Hydrogen | 4 | low, medium, high, xhigh |
| Gemini 4 Carbon | 3 | low, medium, high |
| Claude Opus 5.5 | 3 | low, medium, high |
| Claude Sonnet 5.5 | 3 | low, medium, high |
| Orchestrator Neon/Carbon/Argon | 3 | not adjustable |

These are host metadata observations. The plugin reports them; its hooks cannot change the selector.

## Regression and portability

The suite covers every nonempty subset of ten effort names (1,023 combinations), all standalone CLIs, protocol-specific payloads, schema-only errors, conflicting replies, HTTP failures, route and credential changes, expired/future/legacy caches, historical timestamps, Unicode/space paths, actual OpenCode probe/transform behavior, dsh credential references and exact Codex slugs.

All six tarballs are checked for their manifests and standalone shared probe. They are installed together in a new directory with Unicode and spaces and their CLIs are launched there. Release CI requires the test suite and packaging to pass on Windows, Linux and macOS with Node 22 and 24 before publishing.

No universal device or model guarantee is made: host menus have different capabilities, authentication and upstream quotas can block verification, and some servers ignore effort entirely. dsh's desktop profile is managed by Electron; this machine's discovered desktop launcher opens the Web host. No installed Electron dsh executable was found in the inspected program directories.
