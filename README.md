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

OpenAI 兼容探针会发送带非法值的 `max_tokens: 1` 请求；Anthropic 探针在必要时逐档发送真实请求。无可信证据时不自动改菜单。错误回显只是该协议和路由的声明，不能证明推理效果，也不能自动套用到其他网关。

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
| OpenCode | `"plugins": [{ "package": "@tscgoods/opencode-effort-discovery" }]` | 有证据时更新模型 variant；也支持手动覆盖及目录回退 |
| Claude Code | `claude --plugin-dir <pkg>` 或 marketplace | `/effort-discovery:probe-effort`、`apply-effort`，会话注入档位 |
| Codex | `codex plugin marketplace add …` + `codex plugin add` | 生成 `model_catalog_json`；需自行核对探针与 Codex 路由一致 |
| DeepSeek Harness | `dsh plugin --profile web add @tscgoods/dsh-effort-discovery` | 收窄 `llm-pi-ai` 的 `reasoningEfforts` |
| Antigravity | `agy plugin install ./packages/antigravity` | 注入档位 + `/effort-probe` 技能 + 不支持档位提醒 |

各宿主的能力边界不同（有的能直接改菜单，有的只能报告），以各包 README 为准。

## 兼容性与能力边界

2026-12-02 复核的本机版本；清单校验、离线测试和宿主内菜单验证分别注明：

| harness | 测试版本 | 插件能做到 | 做不到 |
|---|---|---|---|
| OpenCode | 2.4.3（npm latest 2.4.3） | 运行时插件 active；`ts-dpsk` 模型 variants 实测收窄为 none/low/high/max | — |
| DeepSeek Harness | 0.2.3-alpha.3（alpha 与 latest 0.2.2-rc.5 并存） | 宿主内 `internal/config` 变换已实测（transform 日志 11-30 确认 4 档生效） | 内部接口，升级需复核 |
| Codex CLI | 0.172.0 | 内置 catalog schema 核对；离线修补测试 | catalog 启动时读取；Chat Completions 与 Responses 不能直接等同 |
| Claude Code | 2.1.334 | `claude plugin validate --strict` 通过（仅图标/市场建议） | 上限不能删除中间档位；跨协议别名只是参考 |
| Antigravity CLI | 1.5.21 | `agy plugin validate --strict` 通过（仅无图标提示）；customModels 的 modelProvider 门槛复核确认 | 账号登录下 customModels 不可用；菜单无法由 hook 更改 |

共同限制：非法值返回 2xx 时标记为 `no-validation`；单档 2xx 也不证明实际生效。宿主内新版本插件和真实网关请求未在本次复核中执行，且不会自动更新已安装插件。

## 开发

```bash
npm install
npm test
node packages/core/src/cli.js probe --provider <id> --json
```

## 发布

见 [RELEASING.md](./RELEASING.md)：core/opencode/codex/antigravity 发布 `0.5.5`（探针窄交集修复），claude-code `0.5.2`，dsh `0.5.4`。各包按自身 `package.json` 版本独立发布，GitHub Release 与对应 tag 同步。npm 包都发布在 `@tscgoods` scope。

## 友链

- [Linux.do](https://linux.do)

## 许可

MIT
