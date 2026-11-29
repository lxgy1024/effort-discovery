# @tscgoods/codex-effort-discovery

Codex CLI 插件：根据网关错误回显或原生 catalog，生成/更新一份 **model catalog**。需自行确认探针与 Codex 使用同一路由和协议。

## 为什么需要

Codex 的档位列表来自 `model_catalog_json`（**配置**，不是插件接口）：每个模型的 `supported_reasoning_levels` 决定 UI 里出现哪些档位。插件不能改枚举，但可以：

1. 探测网关（默认：上游错误回显优先，原生 catalog 兜底）；
2. 把结果写进现有 catalog 的副本，并告诉你把 `model_catalog_json` 指过去。

## 安装

```powershell
codex plugin marketplace add <本仓库或本包目录的上级目录>
codex plugin add effort-discovery@<marketplace>
```

也可以把包目录放进任意本地 marketplace（`.agents/plugins/marketplace.json`）再安装。

## 用法

```powershell
# 1. 探测（provider 来自 ~/.config/effort-discovery.json，默认第一个 openai provider）
node scripts/probe.mjs

# 2. 预览 catalog 改动（默认 dry-run）
node scripts/sync-catalog.mjs

# 3. 确认后写入 ~/.codex/model-catalogs/efforts.json
node scripts/sync-catalog.mjs --write

# 4. 在 ~/.codex/config.toml 里指向它
#    model_catalog_json = 'C:\Users\<you>\.codex\model-catalogs\efforts.json'
```

插件提供 `effort-probe` 技能；`commands/efforts.md` 是兼容性参考文件，当前 Codex 插件文档没有将其列为支持的插件组件，不能保证 `/efforts` 可用。

## 防覆盖：guard.mjs

cc-switch 之类的工具会**重新生成自己的 catalog 文件并把 config.toml 的指针改回去**，
导致修好的档位被覆盖。`guard.mjs` 的思路是不跟它抢指针——不论 config 指向哪份文件，
直接**就地**把缓存档位修补进那份文件本身（cc-switch 的文件也修）。目前只检查用户级 `config.toml`，不解析 profile 等覆盖项，使用前应确认实际路径：

```powershell
# 查看会修什么（dry-run）
node scripts/guard.mjs

# 修补一次
node scripts/guard.mjs --write

# 常驻前台，catalog 被重写就自动再修（不注册计划任务/服务，Ctrl+C 停止）
node scripts/guard.mjs --watch
```

日常使用建议：探测+修复一次到位——

```powershell
node scripts/probe.mjs; node scripts/guard.mjs --write
```

`sync-catalog.mjs` 仍然保留（生成独立的 efforts.json 副本），guard 修的文件集合是
「config 当前指向的文件」+「efforts.json」的并集。

## 哪个证据可信

证据按网关和协议分别看待：同名模型在不同代理、不同协议下可能有不同处理。Codex 通常使用 Responses，脚本的主动探针使用 Chat Completions，**不能默认两者等价**。

某个网关的原生 catalog 与错误回显可能不一致；这并不能单独证明另一条协议路由的 catalog 错误。

因此 `probe.mjs` 的默认优先级是：

1. **上游错误回显**（`/v1/chat/completions` 的非法值错误，反映该路由的声明）→ `source: validated`；
2. **原生 catalog** 兜底（错误回显拿不到时）→ `source: native-catalog`。

脚本只写已知的普通档位，忽略 `none` 和未知值；没有可写档位时保留原菜单。旧版缓存和超过 6 小时的结果需要重新探测，配置的 provider 与 URL 不匹配时也不会写入。`--no-native` 只看错误回显；自动回显优先的结果写入前必须人工确认适用于 Codex 实际路由。模型 slug 只做精确匹配，不按同名后缀跨 provider 匹配。

## 更省事的替代

如果网关的 catalog 本身准确，可以不装插件：

```toml
[model_providers.custom]
base_url = "http://127.0.0.1:7891/v1"
model_catalog_url = "http://127.0.0.1:7891/v1/models"   # 必须与 base_url 同源同端口
```

cc-switch 等工具可能重新生成 catalog；写入前应先核对来源。

## 注意

- Codex 只在启动时读 catalog，改完需要重开会话。
- 本机 0.172.0 的内置 catalog 包含 `ultra`（自动任务委派语义）；脚本不会从网关回显中自动生成该项。
- `(unknown)` 的模型不会被写进 catalog，保留原值。
