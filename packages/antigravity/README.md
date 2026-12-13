# @tscgoods/antigravity-effort-discovery

Antigravity CLI 插件：在会话中报告网关声明和宿主可选档位。hook 只能提示，无法增删 `/model` 或 `/effort` 菜单。

```powershell
agy plugin validate ./packages/antigravity --strict
agy plugin install ./packages/antigravity
node scripts/probe.mjs --host-only --json
```

`--host-only` 枚举 `agy models`，逐项查询 `/effort`，适用于账号登录模式，不需要共享网关配置。agy 1.5.30 每个模型的可选项由当前账号目录决定。结果独立写入 `~/.cache/effort-discovery/antigravity-host.json`。宿主与网关缓存按精确模型名对照。

如需检查 OpenAI 兼容网关：`node scripts/probe.mjs --provider my-provider --agy --json`。共享配置在 `~/.config/effort-discovery.json`，缓存在 `~/.cache/effort-discovery/antigravity.json`。`--agy` 同时查询宿主，但两者可能使用不同路由；交集仅供对照。

Chat 网关返回一致列表后会追加一次真实请求，抽查其中一档，优先 `low`。证据超过六小时或路由变动后不再用作当前支持范围。网关和宿主观察分别计时，历史记录不会被新探测刷新日期。旧版 `restoredLevels` 不算当前证据。会话报告保留完整网关档位，包括宿主不能表示的值。

`SessionStart` 报告证据，`PreInvocation` 对未列出的档位给出提醒，均不改配置。Node 20+ 可独立运行脚本，无需额外 npm 依赖。

`emit-custom-models.mjs` 是未验证有效的实验生成器，不建立 OpenAI 与 Gemini 协议兼容性。此前在 `modelProvider: "gemini"` 下观察到需要 `GEMINI_API_KEY`；这不足以断言所有账号登录模式永远不能使用自定义模型。插件的可靠功能以宿主查询与 hook 报告为限。
