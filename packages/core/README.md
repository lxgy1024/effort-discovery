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

每个模型发送两个不同非法值，只使用明确一致的路由声明。通用 JSON 枚举、冲突、非法值 2xx 不作为支持范围。不会按模型名字猜档位，也不会把六档以上的列表截断。

自 0.8.1 起，Chat Completions 收到一致声明后，会从列表中取一档（优先 `low`）发送 `max_tokens: 1` 的真实请求。只有 2xx、无错误且 `choices` 非空时才使用该列表。`checks` 记录这次抽样，其他档位仍只来自声明。每模型默认至多三次请求，可能计费。旧 Chat 声明缺少抽样结果时需重新探测。

| source | 含义 |
|---|---|
| `validated` | 当前路由连续给出一致的明确声明，未证明推理实际效果 |
| `candidate-tested` | Responses 有限候选值通过请求验证，未穷尽可能值 |
| `inconclusive` | 基线、候选或末尾对照不满足条件，完整列表未知 |
| `schema-enum` | 反序列化层的通用枚举，非模型证据 |
| `inconsistent` | 回复互相矛盾或混有成功请求 |
| `no-validation` | 非法值被接受，支持范围未知 |
| `http-*` / `error` | HTTP 错误或网络/超时 |

Responses 路由可显式启用 `--verify-candidates` 或 provider 配置 `"verifyCandidates": true`。两次非法值被明确拒绝，或返回受支持的代理脱敏 invalid_request_error，且没有枚举时才追加请求。依次执行无档位基线、`none/minimal/low/medium/high/xhigh/max/ultra/persistent` 及一次末尾非法值对照。每模型最多 13 次真实请求。成功响应须有 output 数组且已完成或仅因 token 上限截断。超时、错误体、通用枚举或无法归因的候选失败不生成菜单依据。`checks` 保留每项状态，未测值保持未知。API 的 `candidateLevels` 可限定所测子集。

缓存 v3 保存协议、路由摘要和观察时间，六小时有效。地址、密钥、headers 或协议变化会失效，失败时旧结果只进入 `historical`，日期不刷新。`get` 和 `check` 不再查询 models.dev。索引仍可通过 `catalog` 查询。

```js
import { probeEffort } from "@tscgoods/effort-discovery-core"
const result = await probeEffort({ baseURL, apiKey, modelID, api: "responses" })
```

各独立宿主包内含同一小型探针，以支持直接下载插件、不运行 npm install 的宿主。维护源为 `src/probe.js`；修改后运行根目录 `npm run sync-probe`。测试会检查所有副本一致。
