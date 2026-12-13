# @tscgoods/claude-code-effort-discovery

Claude Code 插件：探测 Anthropic Messages 路由的 effort 声明，提供会话提示和可选的上限配置。固定菜单不能表达任意档位集合。

Claude Code 2.1.x 里 effort 是 `low / medium / high / xhigh / max`（客户端固定枚举），但网关不一定会全部接受。插件做三件事：

1. **探测**：发送两个不同非法 `output_config.effort`，仅使用明确一致的路由声明；通用枚举和 2xx 不作为支持证据；
2. **报告**：会话启动 / 切换模型时，把“当前模型支持哪些档位”作为 systemMessage + additionalContext 交给 Claude；
3. **收窄**：按需把 `maxEffortLevel` 写进 `~/.claude/settings.json`，让 `/effort` 选择器不再展示高于实测上限的档位。

## 依赖

- Claude Code ≥ 2.1.267（`maxEffortLevel` 需要该版本）
- Node ≥ 20
- 共享配置 `~/.config/effort-discovery.json`（也供 OpenCode / Codex / dsh / agy 插件使用）

```jsonc
{
  "providers": {
    "claude-proxy": {
      "api": "anthropic",
      "baseURL": "http://127.0.0.1:7891",
      "apiKey": "{env:ANTHROPIC_AUTH_TOKEN}",
      "models": ["ccs-claude-newapi--deepseek-v4.1-flash-1017[1m]"]
    }
  }
}
```

没有共享 provider 时会读取 `~/.claude/settings.json` 的 `env.ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN` 和 `modelPicker.options` 里的模型别名。地址和凭据匹配时，默认把当前选择器里的模型加入探测。指定 `--model` 时只刷新选中项，同一路由其他条目保留原日期。

## 网关别名映射（重要）

Claude 的网关别名（如 `ccs-claude-newapi--deepseek-v4.1-flash-1017[1m]`）通常**不校验** `output_config.effort`——传 `bogus` 也返回 200。这时插件只能诚实报 `no-validation`，不会凭空写档位。

如果你在**另一个 OpenAI 兼容网关**上探测过同名模型，可以建立别名映射，作为会话提示中的参考：

```jsonc
// ~/.config/effort-discovery.json
{
  "aliases": {
    "ccs-claude-newapi--deepseek-v4.1-flash-1017[1m]": "deepseek-v4.1-flash-1017"
  }
}
```

插件读取 `cache.json` / `dsh.json` / `claude-code.json`。只有明确配置别名才查找其他路由的数据；同名不代表协议和路由相同，参考证据不会覆盖本路由结果：

```
别名对应的其他网关/协议仅供参考；不能作为当前路由的支持结论。
```

**注意**：Claude Code 只有 `maxEffortLevel`（上限封顶）一个杠杆，没法隐藏中间档位；这个方案是"注入提醒"，不改选择器。

## 档位菜单的硬限制与取舍（v2.1.330）

Claude Code 的档位枚举固定为 `low / medium / high / xhigh / max`，选择器只返回它的**前缀**，再 optionally 用布尔开关删掉 `xhigh` / `max`。**没有配置项能删掉中间的 `medium`**；`*_SUPPORTED_CAPABILITIES` 环境变量在 `ANTHROPIC_BASE_URL` 网关场景下被客户端硬 gate 掉（实测无效）。因此 `{low, high, max}` 这种非连续集合在 Claude Code 里无法表达。

三种可实现的折中：

| 方案 | 效果 | 代价 |
|---|---|---|
| **本插件的注入提示**（默认推荐） | 菜单不变，但每次会话明确告知实测档位与禁用项 | 需要你/模型遵守提示 |
| `modelPicker[].behavesAs: "claude-opus-4-6"` | 去掉 `xhigh`，剩 `low/medium/high/max` | `medium` 仍在；会连带继承该已知模型的其它能力/默认值 |
| `CLAUDE_CODE_EFFORT_LEVEL=auto` | 所有请求都不带 `output_config.effort`，绝不会发错值 | 完全失去档位控制 |
| `CLAUDE_CODE_EXTRA_BODY='{"output_config":{"effort":"low"}}'` | 把 wire 上的 effort 固定成一个值 | 绕过选择器和 `maxEffortLevel`；不能定义集合，只适合网关想完全忽略客户端 effort |

另有完整文件扫描排除的载体：`effort_step_keybinding` 只是在现有前缀里步进、`supportedEffortLevels` 只是上报字段、`CLAUDE_CODE_MODEL_CATALOG` 在第三方/网关场景被强制关闭、`defaultEffortLevel` 只是起点不是锁。

`behavesAs` 示例（只需改你自己的 `~/.claude/settings.json`）：

```json
{
  "modelPicker": {
    "replaceBuiltInOptions": true,
    "options": [
      {
        "model": "ccs-claude-newapi--deepseek-v4.1-flash-1017[1m]",
        "label": "deepseek-v4.1-flash-1017",
        "behavesAs": "claude-opus-4-6"
      }
    ]
  }
}
```

等价写法：`"modelOverrides": { "claude-opus-4-6": "ccs-claude-newapi--deepseek-v4.1-flash-1017[1m]" }`，然后用 `--model claude-opus-4-6` 启动。`modelOverrides` / `behavesAs` 确实验证过会导入已知模型的能力表（`xhigh` 会被降级成 `high`），但没有任何已知模型提供 `{low, high, max}`。

> 插件不会自动改 `settings.json` 或加 `behavesAs`——这属于你会话配置的取舍，需要你显式决定。

## 安装

开发期（就地加载，改完 `/reload-plugins` 生效）：

```powershell
# 在仓库根目录执行
claude --plugin-dir (Join-Path (Get-Location) 'packages\claude-code')
```

从 npm 安装后本地加载：

```powershell
npm i -g @tscgoods/claude-code-effort-discovery
claude --plugin-dir "$env:APPDATA\npm\node_modules\@tscgoods\claude-code-effort-discovery"
```

或从 GitHub marketplace 一步到位安装：

```
/plugin install effort-discovery --marketplace lxgy1024/effort-discovery
```

## 用法

| 命令 | 作用 |
| --- | --- |
| `/effort-discovery:probe-effort` | 每个模型两次非法值请求，结果缓存到 `~/.cache/effort-discovery/claude-code.json` |
| `/effort-discovery:apply-effort` | 打印 dry-run 计划；确认后加 `--write` 写入 `maxEffortLevel`（自动备份） |

直接跑脚本也行：

```powershell
node packages\claude-code\scripts\probe.mjs --provider claude-proxy --json
node packages\claude-code\scripts\apply.mjs              # dry-run
node packages\claude-code\scripts\apply.mjs --write    # 写入 + 备份
```

## 生效判定

- `maxEffortLevel` 是客户端封顶：超过它的档位不出现在 `/effort` 选择器里，`--effort` 指定更高值时按封顶运行。
- 自定义网关别名可能匹配不上 `modelSettings`，此时用 `--global` 设顶层 `maxEffortLevel` 兜底。
- 如果 Claude Code 压根不给这个模型发 effort 参数（`statusLine` 里没有 `effort.level`），在 `settings.json` 的 `env` 里加 `CLAUDE_CODE_ALWAYS_ENABLE_EFFORT=1`（插件不会自动改这一项）。

## 注意

- 探测是**真实请求**（`max_tokens: 16`），每个模型发送两个不同非法值。只在获授权的网关上使用，可能产生费用。
- 非法值返回 2xx 为 `no-validation`；明确一致的错误列表为 `validated`，不保证实际推理效果。旧版或超过 6 小时的缓存不会用于报告当前档位或写入上限；需重新探测。会话提示还核对当前 Claude 地址和凭据。
- 插件不会自动改 `settings.json`：写入只发生在你显式执行 `--write` 或调用 apply 技能时。
