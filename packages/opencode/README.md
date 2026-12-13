# @tscgoods/opencode-effort-discovery

OpenCode V2 插件：用当前路由的明确 effort 声明更新模型 variants。没有证据时保留宿主默认菜单；默认菜单不代表已经验证。

```jsonc
{
  "plugins": [{ "package": "@tscgoods/opencode-effort-discovery" }]
}
```

默认处理有自定义 baseURL 的 OpenAI compatible、OpenAI Responses 和 Anthropic provider。`options.providers` 可限定 provider ID；协议由 provider adapter 决定。官方 OpenCode 目录模型沿用宿主元数据。

OpenCode 2.5.1 的 Anthropic adapter 使用 `settings.effort`，Chat 和 Responses 使用 `settings.reasoningEffort`。重建菜单时会保留原有同名 variant 的 `reasoningSummary`、`include` 等设置。

每个模型发两次不同非法值请求。只有明确且一致的列表才成为路由声明。Chat 另用声明中的一档做一次真实请求（优先 `low`），成功后才采用列表。JSON 反序列化枚举、冲突回显、非法值返回 2xx 都不会改菜单。目录中其他 provider 的同名模型不作为回退。

缓存有效期默认六小时，并绑定地址、协议、密钥和 headers 的摘要。旧版、过期或路由变化的缓存不能改菜单；探测失败时历史记录保留原时间戳。后台每分钟检查配置与过期情况，卸载时停止刷新。

| 选项 | 默认 | 用途 |
|---|---|---|
| `providers` | `[]` | 限定处理的 provider ID |
| `ttlMs` | `21600000` | 缓存有效期 |
| `overrides` | `{}` | 用户声明的 `{ "provider": { "model": ["low", "high"] } }` |
| `debug` | `false` | 在系统临时目录写入状态日志 |

密钥支持明文、`{env:NAME}` 和 `!command`。探针可能产生少量费用。`overrides` 是用户声明，不属于自动验证结果。网关声明不证明实际推理效果。
