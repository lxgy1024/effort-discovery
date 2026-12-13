# @tscgoods/dsh-effort-discovery

DeepSeek Harness 插件读取当前路由的档位证据，更新 `dsh-llm-pi-ai` 的 `reasoningEfforts`。已适配 0.3.0-rc.1、Cordis 4.2.0 和 schemastery 3.20.0。

```powershell
dsh plugin --profile web add @tscgoods/dsh-effort-discovery
node scripts/probe.mjs --provider my-provider
```

provider 来自 `~/.config/effort-discovery.json`；`api` 支持 `openai`（Chat Completions）和 `responses`。缓存位于 `~/.cache/effort-discovery/dsh.json`，可同时保存多个 provider。`EFFORT_DISCOVERY_CONFIG` 和 `EFFORT_DISCOVERY_HOME` 可覆盖路径。

只有 provider 名、URL、协议、密钥/headers 摘要和模型 ID 都匹配，且证据未超过六小时，才改写配置。重复非法值收到明确一致列表时保存声明；通用枚举、冲突或 2xx 保持未知。旧结果仅作为带原始时间戳的历史记录保存。

宿主可表示 `off/minimal/low/medium/high/xhigh/max`。在 Responses 下，网关支持 `none` 时生成 `off: "none"`。Chat 既有的 `off: null` 代表省略字段。没有可表示的推理档位时保留原配置。

从 0.8.1 起，Chat 路由给出两次相同声明后还会试发一个已列出的档位。旧版 Chat 声明没有此记录，升级后请重新运行探针。

当 Responses 路由拒绝非法值却不列明档位，可加 `--verify-candidates` 或在共享 provider 上设 `"verifyCandidates": true`。先验证无档位基线，再依次检查七个候选值，最后重发一个非法值。每模型最多 11 次真实请求。`candidate-tested` 仅表示这些请求已被接受。中途异常、通用 schema 枚举或对照失败都不会改菜单。按 `--model` 刷新时保留同一路由其他条目的原日期。

bundle 配置：`mode: transform|off`、`ttlMs: 21600000`、`diag: false`。可选工具 `reasoning_effort_probe` 只读缓存。

`internal/config` 是 Cordis 内部事件，宿主升级需复核。`--dump-config` 只能确认组合配置，不能证明运行时变换。Web profile 重启或重新加载配置后生效。Desktop profile 由 Electron 应用管理，应通过其插件管理器安装；CLI 会拒绝直接管理 desktop。
