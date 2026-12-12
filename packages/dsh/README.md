# @tscgoods/dsh-effort-discovery

DeepSeek Harness 插件 bundle：读取当前路由声明，更新 `dsh-llm-pi-ai` 的 `reasoningEfforts`。已适配 0.3.0-alpha.1 / Cordis 4.2.0-alpha.4。

```powershell
dsh plugin --profile web add @tscgoods/dsh-effort-discovery
node scripts/probe.mjs --provider my-provider
```

provider 来自 `~/.config/effort-discovery.json`；`api` 支持 `openai`（Chat Completions）和 `responses`。缓存位于 `~/.cache/effort-discovery/dsh.json`，可同时保存多个 provider。`EFFORT_DISCOVERY_CONFIG` 和 `EFFORT_DISCOVERY_HOME` 可覆盖路径。

只有 provider 名、URL、协议、密钥/headers 摘要和模型 ID 都匹配，且证据未超过六小时，才改写配置。重复非法值收到明确一致列表时保存声明；通用枚举、冲突或 2xx 保持未知。旧结果仅作为带原始时间戳的历史记录保存。

宿主可表示 `minimal/low/medium/high/xhigh/max`。保留原配置的 `off`，但不把网关 `none` 自动改成 `off:null`：后者在 Chat Completions 下表示省略字段，语义不同。无法表示的档位不伪装成其他值；没有可表示档位时保留原配置。

bundle 配置：`mode: transform|off`、`ttlMs: 21600000`、`diag: false`。可选工具 `reasoning_effort_probe` 只读缓存。

`internal/config` 是 Cordis 内部事件，宿主升级需复核。`--dump-config` 只能确认组合配置，不能证明运行时变换。Web profile 重启或重新加载配置后生效。Desktop profile 由 Electron 应用管理，应通过其插件管理器安装；CLI 会拒绝直接管理 desktop。
