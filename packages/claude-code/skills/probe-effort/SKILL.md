---
description: 探测当前 Anthropic 网关的 effort 声明（会发送真实请求，可能产生费用）
argument-hint: "[--provider <id>] [--model <alias> ...]"
allowed-tools: Bash(node:*), Read
disable-model-invocation: false
---

## 探测结果

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" $ARGUMENTS`

## 你的任务

上面是刚探测到的结果（`levels` 是错误回显或逐档 2xx 收集的证据，不证明推理效果，`source` 是来源）。

1. 用一张表回复：模型 / 可用档位 / 证据。
2. 如果某个模型是 `(unknown)`，按 `source` 区分不校验、错误或请求未完成，不要猜。
3. 提醒用户：
   - 探测结果已缓存到 `~/.cache/effort-discovery/claude-code.json`，会话启动钩子会读这份缓存；
   - 可用 `/effort-discovery:apply-effort` 预览最高档位上限；不能删除中间选项，写配置须明确同意。
