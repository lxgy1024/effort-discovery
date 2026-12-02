---
name: effort-probe
description: 探测网关真正接受的 reasoning effort 档位（会发极小的真实请求），并与 agy 自己的模型枚举交叉验证
---

# Effort Probe

agy 的 `--effort` 只有 `low | medium | high | xhigh | max`，但具体某个模型接受哪些档位由 agy 的模型元数据决定——而网关（尤其自建/中转）不一定都认。

## 步骤

1. 运行探测（默认取 `~/.config/effort-discovery.json` 里第一个 openai provider）：

```bash
node "${PLUGIN_ROOT}/scripts/probe.mjs" --agy --json
```

2. 用表格汇报：
   - `gateway levels`：网关实测接受的档位（来自非法值错误回显）；
   - `agy levels`：agy 自己的 `/effort` 对同一模型给出的可用档位；
   - `source`：`validated` / `no-validation` / `http-*`。
3. 两边都有结果时才展示交集；同名模型可能走不同路由或协议，不能直接证明安全或生效。
4. 如果声明不一致，提醒用户核对实际路由和网关行为。

## 规则

- `no-validation` 表示网关接受任意值、无法确定真实支持范围——直说，不要猜。
- 探测会真实发请求（每个模型最多 4 次，`max_tokens: 1`），只在自有网关上跑。
- 不要把探测结果写进 agy 的 `settings.json`；`customModels` 生成属于单独的高级操作，需要用户明确同意。
- `customModels` 生成器是未验证的实验格式；`modelProvider: "gemini"` 需要 `GEMINI_API_KEY` 直连模式，与账号登录不兼容；不要承诺写入后可用，只有明确同意时才能写配置。
