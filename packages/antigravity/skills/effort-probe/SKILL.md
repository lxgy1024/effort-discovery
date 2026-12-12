---
name: effort-probe
description: 探测网关真正接受的 reasoning effort 档位（会发极小的真实请求），并与 agy 自己的模型枚举交叉验证
---

# Effort Probe

agy 的 `--effort` 包含 `none | low | medium | high | xhigh | max`，具体子集由宿主模型元数据决定。

## 步骤

1. 账号登录时先枚举宿主全部模型：`node "${PLUGIN_ROOT}/scripts/probe.mjs" --host-only --json`。需要网关对照时再运行：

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
- 网关探测会真实发请求（每个模型两个非法值），可能产生少量费用。
- 不要把探测结果写进 agy 的 `settings.json`；`customModels` 生成属于单独的高级操作，需要用户明确同意。
- `customModels` 生成器尚未验证有效；不要承诺写入后可用，只有用户授权时才写配置。
