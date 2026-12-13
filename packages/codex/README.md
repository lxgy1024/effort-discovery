# @tscgoods/codex-effort-discovery

Codex 插件探测实际 Responses 路由，按精确 model slug 修补 `model_catalog_json` 的 `supported_reasoning_levels`。针对 Codex 0.177.4，保留 `none/ultra/persistent`、模型声明的自定义字符串档位和既有档位描述。指定 `--model` 仅探测所选模型，并保留同一路由其他条目的原日期。

```powershell
codex plugin marketplace add <repository>
codex plugin add effort-discovery --marketplace effort-discovery-local
node scripts/probe.mjs --provider my-proxy
node scripts/guard.mjs
node scripts/guard.mjs --write
```

默认 provider 按用户 `config.toml` 的当前 `base_url` 匹配共享配置。探针发送 `/responses` 的 `reasoning.effort`，不会用 Chat Completions 结论代替。两次明确一致回显标记 `validated`（路由声明）；非法值放行时可读取同一端点 `/models` 的原生元数据，标记 `native-catalog`。元数据不能证明参数实际生效。`--no-native` 可禁用回退。

通用反序列化枚举、冲突、401/403/429、旧版缓存、过期结果、路由或凭据变化均不会产生新的菜单依据。历史结果保留原日期并与当前结果分开。默认有效期六小时。

`guard.mjs --write` 修补当前指向的 catalog 和插件生成的副本；`--watch` 在前台监测文件被改写，不注册后台服务。写入前检查共享配置与当前 Codex 的 URL/协议相符；不解析命令行和 profile 覆盖，应在这些情况下显式核对。改完需要新开 Codex 会话。

`sync-catalog.mjs --write` 可生成独立的 `~/.codex/model-catalogs/efforts.json`，之后设置 `model_catalog_json` 指向它。插件也提供 `effort-probe` 技能。未知模型保留原目录值，不宣称其档位正确。
