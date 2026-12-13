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

OpenCode 的档位来自宿主目录和配置，自定义网关的默认 `low/medium/high` 可能不完整，也可能包含该路由不接受的值。Claude Code / Codex / agy 各有自己的菜单元数据，仍需核对实际网关。

部分网关校验 `reasoning_effort` 时会在错误中列出档位。通用反序列化枚举则不能当作模型证据：

```
level "x" not supported, valid levels: none, low, high, max
unknown variant `x`, expected one of `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`
```

探针针对 Chat Completions、Responses 或 Anthropic Messages 发送两个不同非法值。只接受明确且一致的路由声明。Chat 还会从列表中取一档试发，优先 `low`，防止代理列出档位而上游拒绝整个参数。通用 JSON 枚举、冲突列表、非法值返回 2xx 均保持未知。完整保留六档以上和自定义值，宿主适配器只映射其能表达的档位。声明不能证明推理效果，也不能自动套用到其他路由。

## 共享配置

core 和各宿主的独立探测脚本使用共享配置，可通过 `EFFORT_DISCOVERY_CONFIG` 指定路径。OpenCode 插件直接读取当前宿主的 provider。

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

查看 [五宿主实机报告](docs/verification-2026-12-13.md)、[逐模型菜单与请求](docs/host-results-2026-12-13.json)和[网关逐档记录](docs/gateway-results-2026-12-13.json)。[上轮报告](docs/verification-2026-12-12.md)记录了 0.7.2 的基线。

| harness | 测试版本 | 插件能做到 | 做不到 |
|---|---|---|---|
| OpenCode | 2.5.1 | V2 transform 按协议写入 effort，保留同档位设置 | 官方目录由宿主管理 |
| DeepSeek Harness | 0.3.0-rc.1 | Cordis 4.2.0 配置变换，支持 Responses 候选逐档验证 | 内部接口，最多七项，desktop 由 Electron 管理 |
| Codex CLI | 0.177.4 | 支持 none/ultra/persistent/自定义档位，按精确 slug 刷新，可用 `catalogChecks` 复核被拒绝的目录项 | catalog 启动时读取，元数据不证明实际推理效果 |
| Claude Code | 2.1.346 | 严格清单校验；支持新 hook 的字符串 model 字段 | 上限不能删除中间档位；跨协议别名只是参考 |
| Antigravity CLI | 1.5.30 | 枚举账号模型逐项查询 /effort，单独保存宿主证据 | hook 无法改菜单，customModels 仍属实验功能 |

共同限制：非法值返回 2xx 标记 `no-validation`；单档 2xx 也不证明实际生效。`validated` 仅指当前协议/路由给出一致声明，`schema-enum` 只是通用协议枚举。缓存 v3 绑定地址、协议、密钥和 headers 的摘要；旧版、过期和历史记录不自动改菜单。没有证据时保留宿主默认项，不能将默认项称为验证通过。

core 和 dsh 可为 Responses provider 设置 `"verifyCandidates": true` 或运行 `--verify-candidates`。当两个非法值均被拒绝且没有列表时，再发无档位基线、候选请求和末尾非法值对照。`candidate-tested` 仅列出通过测试的候选，可能产生少量费用。详见 [core 探测说明](packages/core/README.md)。

## 开发

```bash
npm install
npm test
node packages/core/src/cli.js probe --provider <id> --json
```

## 发布

当前 Codex 插件为 `0.8.2`，其余五个包为 `0.8.1`。各包按自身 `package.json` 版本独立发布，GitHub Release 与对应 tag 同步。npm 包都发布在 `@tscgoods` scope。详见 [RELEASING.md](./RELEASING.md)。

## 友链

- [Linux.do](https://linux.do)

## 许可

MIT
