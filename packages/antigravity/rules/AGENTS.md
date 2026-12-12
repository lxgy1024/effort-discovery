# Effort Discovery — Antigravity CLI

- agy 的 `--effort` 枚举为 `none|low|medium|high|xhigh|max`；某个模型能用哪些档位由 agy 的模型元数据决定，插件无法增删。
- `node ./scripts/probe.mjs --host-only --json` 会枚举 `agy models` 并逐项查询宿主档位，无需共享网关密钥。
- 需要确认某个模型在**你的网关**上到底接受哪些档位时，运行 `node ./scripts/probe.mjs --agy --json`。
- 汇报用户时区分 `gateway levels`（网关回显）和 `agy levels`（agy 自报）；交集只是对照，不能证明两者路由相同或实际生效。
- 不要修改 `~/.gemini/antigravity-cli/settings.json`，除非用户明确要求生成 `customModels`。
