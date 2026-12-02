# @tscgoods/antigravity-effort-discovery

Antigravity CLI（`agy`）插件：分别报告 OpenAI 兼容网关的错误回显和 agy 自报档位，提供可选的交集对照及提醒。

## 为什么需要

agy 有两种“档位真相”：

1. **agy 自己的模型元数据**：`--effort` 只允许 `low|medium|high|xhigh|max`，且每个模型可用的子集不同（`agy -p "/effort" --output-format json --model <m>` 会返回 `available`）。
2. **你的网关**：自建/中转网关不一定都接受，甚至接受但不生效。

插件分别显示两者；只有同时拿到两份结果才显示交集。**同名模型不保证走同一网关或协议**，需自行确认路由一致；错误回显和单次成功也不证明推理实际生效。

> agy 的档位菜单无法由本插件的 hook 增删。`customModels` 配置入口和生效条件尚未验证；本插件不自动改你自己的配置。

## 安装

```powershell
# 本地开发：直接放进 agy 的插件目录（无需 install/register）
Copy-Item -Recurse packages\antigravity "$env:USERPROFILE\.gemini\config\plugins\effort-discovery"

# 或者构建后安装
agy plugin validate ./packages/antigravity --strict
agy plugin install ./packages/antigravity
agy plugin list --json
```

开发期也可以把目录软链到 `~/.gemini/config/plugins/`，agy 会自动发现（新插件下一轮对话即生效）。

## 组成

| 文件 | 作用 |
| --- | --- |
| `hooks.json` | `SessionStart` 注入缓存结果；`PreInvocation` 提醒不支持的档位 |
| `skills/effort-probe/SKILL.md` | `/effort-probe` 技能：跑探测并汇报 |
| `scripts/probe.mjs` | 探测网关（OpenAI 兼容），可选 `--agy` 交叉验证 |
| `scripts/emit-custom-models.mjs` | 把探测结果生成 agy 的 `customModels` 配置片段（`--write` 才写 settings.json） |
| `scripts/session-note.mjs` | 只读缓存，`injectSteps.systemMessage` |
| `scripts/effort-guard.mjs` | 提示用户提到的档位不被网关支持（只提醒，不终止） |
| `rules/AGENTS.md` | 给 agent 的固定规则 |

## 探测

```powershell
node packages\antigravity\scripts\probe.mjs --agy --json
```

provider 来自共享配置 `~/.config/effort-discovery.json`（默认第一个 `api: "openai"` 的 provider，可用 `--provider` 指定），结果缓存到 `~/.cache/effort-discovery/antigravity.json`。`--agy` 启动 agy 自查，可能产生宿主初始化或网络行为；没有两份证据时交集为未知。缓存中的 provider/URL 与当前配置不符时 hook 不提示；超过 6 小时的数据不触发守卫提醒，会话报告仍显示其年龄供参考。

## 在非 Gemini 网关上使用模型：`emit-custom-models`（实验性，限制很多）

> **复核结论（agy 1.5.21，2026-12-02）**：`modelProvider` 一设为 `"gemini"`，agy 就要求 `GEMINI_API_KEY`（否则会直接报"remove modelProvider from settings.json to use the default backend"）。也就是说：**用 Google 账号登录的人根本走不到 customModels 路径**，与当前默认登录方式不兼容。1.5.x 变更日志确实修复了 customModels 的 `modelFeatures`/`supportsThinking` 行为，但那只在直接 Gemini API key 模式下；本机没有 `GEMINI_API_KEY`，无法端到端验证 customModels 是否出现在菜单。1.5.14 时我们曾用多种 scheme 和键名实测过，均未出现。因此**不要依赖下面的生成器**，它目前只是参考。

实测中写入的 10 条 `customModels` 已从 `~/.gemini/antigravity-cli/settings.json` 清理干净。

**插件真正能做且已验证的部分**：

| 能力 | 状态 |
|---|---|
| `SessionStart` 注入缓存中的网关和 agy 分项证据 | hook 清单通过校验；离线测试通过 |
| `/effort-probe` 技能：并排展示网关回显与 agy 自报档位 | 组件清单通过（1.5.21）；离线测试通过 |
| `PreInvocation` 提醒证据未列出的档位 | 只提醒，非阻断 |
| 把网关模型加进 agy 的 `/model` 菜单 | 账号登录下不可能（modelProvider 硬门槛）；API key 模式未验证 |

换句话说：插件只汇报已有证据，hook 不能改变 `--effort` 枚举和模型列表；自定义模型生成器是否生效尚无可靠结论。

以下生成器仅供研究，**尚无证据表明写入后会生效**；它不建立 OpenAI 与 Gemini 协议兼容性：

```powershell
node packages\antigravity\scripts\emit-custom-models.mjs            # 只输出实验片段
node packages\antigravity\scripts\emit-custom-models.mjs --write    # 明确同意后才备份并写入
```

生成器按 `probe.mjs --agy` 的结果，为每个模型 × 每个可用档位生成一条条目：

```json
"ds-flash-high": {
  "modelName": "gemini-api://https://gw.example/v1/models/deepseek-v4.1-flash",
  "label": "deepseek-v4.1-flash (High)",
  "thinkingLevel": "high"
}
```

生成器只输出 `low|medium|high`，`max`/`xhigh` 会被跳过；这不是对 agy 支持范围或配置格式的保证。agy 是否接受相同 `modelName` 的多条目也未确认。

写入前会备份 `settings.json.bak-<时间戳>`；生成器不会自动改 `modelProvider`。

## 注意

- 插件改成 `hooks.json` + `skills/`；agy **不加载** `commands/`、没有 statusline 组件。
- hook 命令在插件根目录执行，可用 `PLUGIN_ROOT` / `PLUGIN_DATA` 环境变量；Windows 下用 `cmd /c` 语义，`node ./scripts/...` 是安全写法。
- hook 失败是 fail-open（非 0 退出只记日志），不会阻塞会话。
