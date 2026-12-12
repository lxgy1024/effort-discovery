# @tscgoods/effort-discovery-core

零依赖的 effort 声明探针和 CLI，支持 Chat Completions (`api: "openai"`)、Responses (`"responses"`) 和 Anthropic Messages (`"anthropic"`)。

```bash
npx @tscgoods/effort-discovery-core providers
npx @tscgoods/effort-discovery-core probe --provider my-provider --json
npx @tscgoods/effort-discovery-core get --provider my-provider --model my-model
npx @tscgoods/effort-discovery-core check --provider my-provider --model my-model --level high
```

共享配置 `~/.config/effort-discovery.json`：

```json
{"providers":{"my-provider":{"api":"responses","baseURL":"https://gateway.example/v1","apiKey":"{env:MY_API_KEY}","models":["my-model"]}}}
```

密钥支持明文、`{env:NAME}`、`!command`。环境变量 `EFFORT_DISCOVERY_CONFIG`、`EFFORT_DISCOVERY_HOME` 分别覆盖配置与缓存位置。

每个模型发送两个不同非法值；只使用明确一致的路由声明。通用 JSON 枚举、冲突、非法值 2xx 不作为支持范围。不会按模型名字猜档位，也不会把六档以上的列表截断。

| source | 含义 |
|---|---|
| `validated` | 当前路由连续给出一致的明确声明，未证明推理实际效果 |
| `schema-enum` | 反序列化层的通用枚举，非模型证据 |
| `inconsistent` | 回复互相矛盾或混有成功请求 |
| `no-validation` | 非法值被接受，支持范围未知 |
| `http-*` / `error` | HTTP 错误或网络/超时 |

缓存 v3 保存协议、路由摘要和观察时间，六小时有效。地址、密钥、headers 或协议变化会失效；失败时旧结果只进入 `historical`，日期不刷新。models.dev 索引仍可通过 `catalog` 查询，但不自动套用到代理路由。

```js
import { probeEffort } from "@tscgoods/effort-discovery-core"
const result = await probeEffort({ baseURL, apiKey, modelID, api: "responses" })
```

各独立宿主包内含同一小型探针，以支持直接下载插件、不运行 npm install 的宿主。维护源为 `src/probe.js`；修改后运行根目录 `npm run sync-probe`。测试会检查所有副本一致。
