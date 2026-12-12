# effort-discovery

读取网关对 reasoning effort 档位的错误回显或目录声明，并把证据接到各个 AI CLI。不同宿主能控制的菜单不同，证据也不保证实际推理效果。

```
packages/core          @tscgoods/effort-discovery-core           共享探测/目录/缓存 + CLI
packages/opencode      @tscgoods/opencode-effort-discovery       OpenCode 插件
packages/claude-code   @tscgoods/claude-code-effort-discovery    Claude Code 插件
packages/codex         @tscgoods/codex-effort-discovery          Codex CLI 插件
packages/dsh           @tscgoods/dsh-effort-discovery            DeepSeek Harness 插件 bundle
packages/antigravity   @tscgoods/antigravity-effort-discovery    Antigravity CLI 插件
```

## 为什么

OpenCode 的档位来自 models.dev，自定义网关没有元数据就退回默认的 `low/medium/high`（缺 `max`，多了没用的 `medium`）。Claude Code / Codex / agy 则各有自己的枚举，但网关认不认是另一回事。

大多数网关会校验 `reasoning_effort`，并把合法值写进错误信息：

```
level "x" not supported, valid levels: none, low, high, max
unknown variant `x`, expected one of `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`
```

探针针对 Chat Completions、Responses 或 Anthropic Messages 发送两个不同非法值。只接受明确且一致的路由声明；通用 JSON 枚举、冲突列表、非法值返回 2xx 均保持未知。完整保留六档以上和自定义值，宿主适配器只映射其能表达的档位。声明不能证明推理效果，也不能自动套用到其他路由。

## 共享配置

所有宿主共用一个文件（`EFFORT_DISCOVERY_CONFIG` 可覆盖）：

```jsonc
// ~/.config/effort-discovery.json
{
  "providers": {
    "ts-dpsk": {
      "api": "openai",
      "baseURL": "https://ai-api.transcircle.org/v1",
      "apiKey": "!type %USERPROFILE%\\.secrets\\dpsk.key",
      "models": ["deepseek-v4.1-flash", "gpt-6.1-terra"]
    },
    "claude-proxy": {
      "api": "anthropic",
      "baseURL": "http://127.0.0.1:7891",
      "apiKey": "{env:ANTHROPIC_AUTH_TOKEN}",
      "models": ["ccs-claude-newapi--deepseek-v4.1-flash-1017[1m]"]
    }
  }
}
```

`apiKey` 支持明文、`{env:NAME}`、`!command` 三种写法。缓存默认在 `~/.cache/effort-discovery/`。

## 快速开始

```bash
npx @tscgoods/effort-discovery-core providers
npx @tscgoods/effort-discovery-core probe --provider ts-dpsk --json
```

| 宿主 | 安装 | 效果 |
| --- | --- | --- |
| OpenCode | `"plugins": [{ "package": "@tscgoods/opencode-effort-discovery" }]` | 当前路由有证据时更新 variant，也支持用户覆盖 |
| Claude Code | `claude --plugin-dir <pkg>` 或 marketplace | `/effort-discovery:probe-effort`、`apply-effort`，会话注入档位 |
| Codex | `codex plugin marketplace add …` + `codex plugin add` | 用 Responses 声明或原生 catalog 修补档位，核对当前路由 |
| DeepSeek Harness | `dsh plugin --profile web add @tscgoods/dsh-effort-discovery` | 收窄 `llm-pi-ai` 的 `reasoningEfforts` |
| Antigravity | `agy plugin install ./packages/antigravity` | 注入档位 + `/effort-probe` 技能 + 不支持档位提醒 |

各宿主的能力边界不同（有的能直接改菜单，有的只能报告），以各包 README 为准。

## 兼容性与能力边界

2026-12-12 复核版本。详细路由和模型结果见 [验证报告](docs/verification-2026-12-12.md)。

| harness | 测试版本 | 插件能做到 | 做不到 |
|---|---|---|---|
| OpenCode | 2.5.1（npm latest 2.5.1） | V2 transform/存储接口复核；多模型 mock 测试通过 | — |
| DeepSeek Harness | 0.3.0-alpha.1 | Cordis 4.2.0-alpha.4 waterfall 和 llm-pi-ai schema 实测 | 内部接口；部分 wire 值无对应菜单；desktop 由 Electron 管理 |
| Codex CLI | 0.177.3 | 支持 none/ultra/persistent/自定义档位；Responses 探测 | catalog 启动时读取；元数据不证明实际推理效果 |
| Claude Code | 2.1.346 | 严格清单校验；支持新 hook 的字符串 model 字段 | 上限不能删除中间档位；跨协议别名只是参考 |
| Antigravity CLI | 1.5.29 | 严格清单校验；枚举账号模型逐项查询 /effort | hook 无法改菜单；customModels 仍属实验功能 |

共同限制：非法值返回 2xx 标记 `no-validation`；单档 2xx 也不证明实际生效。`validated` 仅指当前协议/路由给出一致声明，`schema-enum` 只是通用协议枚举。缓存 v3 绑定地址、协议、密钥和 headers 的摘要；旧版、过期和历史记录不自动改菜单。没有证据时保留宿主默认项，不能将默认项称为验证通过。

## 开发

```bash
npm install
npm test
node packages/core/src/cli.js probe --provider <id> --json
```

## 发布

见 [RELEASING.md](./RELEASING.md)：当前版本六个包统一为 `0.7.2`。各包按自身 `package.json` 版本独立发布，GitHub Release 与对应 tag 同步。npm 包都发布在 `@tscgoods` scope。

## 友链

- [Linux.do](https://linux.do)

## 许可

MIT
