# 2026-12-13 五宿主兼容性与逐模型验证

本机已安装 **Codex 插件 0.8.2，其余四个宿主插件 0.8.1**。OpenCode 四个自定义模型的 18 个档位均完成真实会话。Codex 的 DeepSeek 目录已修正，四档均因上游余额不足而无法生成。部分模型只有宿主目录或默认值，另有权限、限流和超时问题，不能确认所有菜单都穷尽上游可用档位。测试没有测量模型的实际推理深度或质量。

[安装记录](install-results-2026-12-13.json) · [宿主逐模型记录](host-results-2026-12-13.json) · [agy 逐项选择](agy-results-2026-12-13.json) · [网关请求矩阵](gateway-results-2026-12-13.json)

| 核验范围 | 结果 | 能确认的内容 |
|---|---|---|
| OpenCode 自定义模型 | 18/18 个档位完成会话 | 四个模型都能在当前菜单逐档调用，SWE 与 Astra 的完整列表仍未知 |
| OpenCode 官方目录 | 42 项中 10 项完成全部可选档或默认请求 | 29 项遇 Go 权限限制，另 3 项返回 400 |
| Codex | 19 档实跑，11 档完成 | Terra 和 Astra 全部完成，DeepSeek 余额不足，SWE 上游报错 |
| Claude Code | 18 次本地选择成功，6 次实跑完成 | DeepSeek 六种设置均完成，SWE 和 Astra 未确认 |
| dsh Web | 21/21 项请求字段符合预期 | 实机菜单与本地生成的请求体一致，网关由单独的短请求核对 |
| agy | 20/20 个账号项与宿主查询结果相符 | 17 项可调，3 项不可调 |

## 交付与兼容性

[v0.8.1](https://github.com/lxgy1024/effort-discovery/releases/tag/v0.8.1) 对应 `45e632c`，发布了六个 `@tscgoods` 包。[v0.8.2](https://github.com/lxgy1024/effort-discovery/releases/tag/v0.8.2) 对应 `59f2430`，单独更新了 Codex 包。[0.8.1 CI](https://github.com/lxgy1024/effort-discovery/actions/runs/49114051559) 和 [0.8.2 CI](https://github.com/lxgy1024/effort-discovery/actions/runs/49116251492) 覆盖 Windows、Ubuntu、macOS 与 Node 22、24 六组组合。逐包下载 npm `latest` 并核对 SHA-512。Claude、Codex 和 agy 的三份全局 npm 副本也已更新。

| 本机宿主 | 插件接入方式 | 实机核验 |
|---|---|---|
| OpenCode 2.5.1 | [V2 服务端插件](https://opencode.ai/docs/build/plugins/server)在 `model.transform` 写 variants，后台探测后调用 `model.reload()` | `/api/plugin` 显示 active，`/api/model` 返回 46 项。自定义 Chat 和 Responses 用 `settings.reasoningEffort`，Anthropic 用 `settings.effort`。保留同名档位的已有设置 |
| Claude Code 2.1.346 | `SessionStart` 和 `PostModelSwitch` 提供提示，单独的 apply 脚本按需设置上限 | 插件启用，三个别名各两种事件都返回正确的模型和证据状态。固定菜单不能删中间档，本轮没有写入上限 |
| Codex 0.177.4 | 通过 Responses 和同端点原生目录读取证据，按精确 slug 修补 `supported_reasoning_levels` | 插件启用，`debug models` 核对当前目录，guard 检查路由后核对两份目录。切换到无法确认的路由时拒用旧缓存 |
| DeepSeek Harness 0.3.0-rc.1 | Cordis 4.2.0 的 `internal/config` 变换改写 `llm-pi-ai` 的 `reasoningEfforts`，通过凭据服务匹配 `apiKeyEnv` | 实际 Web profile 启动后读取 `llm.resolveModelInfo`，两个 provider 都匹配。schemastery 3.20.0 的动态 TTL 通过 `.get()` 读取 |
| Antigravity CLI 1.5.30 | `--host-only` 查询账号目录和 `/effort`，独立保存宿主与网关证据。会话提示和调用前提醒由 hook 提供 | 插件启用，20 个账号项完成本地选择核对。hook 无法修改选择器 |

OpenCode、Claude Code 和 Codex 的实测版本与 npm `latest` 一致。dsh 使用本机已安装的 `next` 版 0.3.0-rc.1，npm `latest` 当时指向 0.2.2-rc.5。本机桌面启动器打开 dsh Web。desktop profile 仅有遗留的 `cordis.patch.yml`，未发现独立安装的 Electron 宿主。Web 观察进程在完成后退出。OpenCode 已热加载。Claude、Codex 和 dsh 既有进程如仍使用旧文件，应在新会话或新进程中查看新版。

## 版本变化

- [0.8.0](https://github.com/lxgy1024/effort-discovery/releases/tag/v0.8.0) 加入可选的 Responses 候选测试、按协议映射档位、单模型刷新保留相邻记录的原时间，以及 agy 独立宿主缓存。默认缓存有效期六小时，按地址、协议、凭据和请求头的摘要隔离。旧证据只用于历史对照。
- 真实请求发现，TS 的五个 GPT‑4o 版本会在收到非法值时给出相同的三档列表，却拒绝所有合法档位。**0.8.1** 在 Chat 两次声明一致后，优先用 `low` 追加一次真实请求。只有返回 2xx、没有错误且 `choices` 非空才采用列表。旧 Chat 声明缺少这次抽样时需重新探测。此检查最多增加一次请求，其他档位仍需单独验证。
- **Codex 0.8.2** 新增可选 `catalogChecks`。若常规非法值均被放行，或均为无列表的 400/422，可对精确 slug 复核两个仍在原生目录中的档位。只有两次拒绝都明确列出相同范围且排除两个被拒绝的值时，才采用替代列表。每个配置的模型最多增加两次真实请求。
- 本地 40 项测试通过，覆盖 1,023 种非空档位组合、矛盾回显、路由及凭据变化、过期与未来时间、空缓存、旧版迁移、非连续和自定义档位。类型检查、打包和含中文与空格路径的全新安装通过。Claude 与 agy 严格清单检查通过，分别有缺少图标的提示。

## OpenCode

**0.8.1 的四个自定义模型，18 个菜单档位全部完成真实会话。** 每次都指定 `provider/model#variant`，并检查有文本和步骤结束事件。0.8.0 时 DeepSeek `none` 和 Astra `xhigh` 曾超时，0.8.1 将客户端等待时间从 50 秒延长至 105 秒后重测全部 18 项，不能单独归因于版本变化。明细中 `runs` 是前一批，`retest` 是 0.8.1 批次。

官方目录由宿主管理。自定义路由刚热加载时可短暂显示 `low/medium/high`。后台重新探测成功后，DeepSeek 和 Terra 的菜单已更新。最终四个模型的每个 variant 都具有同名的 `reasoningEffort` 设置。

| 路由与模型 | 0.8.1 实际菜单 | 依据 |
|---|---|---|
| TS Chat `deepseek-v4.1-flash` | `none/low/high/max` | 最新重复声明和 `low` 对照成功。另一次逐档复查中四项均 200，`medium` 400。早期批次曾接收非法值 |
| TS Chat `gpt-6.1-terra` | `low/medium/high/xhigh/max` | 重复声明，五项逐档请求均 200。另测 `none` 也返回 200，声明没有列它 |
| TS Chat `swe-2-1` | `low/medium/high` | 保留宿主默认值。非法值同样 200，无法推导完整列表 |
| OmniAI Responses `gpt-6.3-astra` | `none/minimal/low/medium/high/xhigh` | 保留宿主菜单。探测有 502 和超时，未确认完整范围。此前的 Afoier 另行记录 |

官方 42 个模型均已读取菜单并用归档会话试跑。无变体时只测默认请求，遇权限错误时停止该模型后续档位。有效批次在 0.8.0 期间运行，0.8.1 再核对菜单。共 63 次，其中 25 次完成，29 次 Go 权限 403，9 次 400。三个返回 400 的模型在不指定档位时也失败。第一次批处理因脚本未关闭标准输入而超时，已修正并重跑，这些环境超时未计入上述数字。

| 官方目录 | 试跑结果 |
|---|---|
| `opencode` | 11 个模型中 10 个的全部可选档或默认请求完成。`tidepool-alpha-free` 六档均 400 |
| `opencode-go` | 31 个中 29 个返回 `provider.go-access`，无法验证余下档位。`longcat-2.5` 默认请求和 `deepseek-v4-pro` 的 `high/max` 返回 400 |

## dsh Web

下表来自 npm 安装后的实际 Web 进程。另用其安装的 pi-ai `streamSimple` 对同一菜单和映射构造请求，在本地 `onPayload` 截取字段，21 项逐项匹配。该步骤没有向外发送请求。网关接受情况另见请求矩阵。

| 路由与模型 | 实际菜单 | 请求字段及边界 |
|---|---|---|
| TS Chat `deepseek-v4.1-flash` | `off/low/high/max` | `off` 省略 `reasoning_effort`，不能等同发送 `none`。较早未获得声明时保留 `off/low/medium/high` |
| TS Chat `gpt-6.1-terra` | `off/low/medium/high/xhigh/max` | 原有 `off` 省略字段，其余五项均使用同名值 |
| TS Chat `swe-2-1` | `off/low/medium/high` | 原有菜单，网关放行非法值 |
| ag Responses `deepseek-v4.1-flash` | `off/minimal/low/medium/high/xhigh/max` | `off` 发送 `reasoning.effort=none`，其他六项发送同名值 |

ag 的两次非法值和末尾对照均返回 400。无档位基线及七个候选均返回 200，`none` 已完成，其余六个因 16 token 上限截断。单独测试的 `ultra/persistent/auto` 均返回 400。`candidate-tested` 仅覆盖这七项，未证明推理效果。dsh 最多表示七项，启用候选验证时每模型最多发 11 次请求，core 的九档候选最多发 13 次。

## Codex

当前四项 `debug models` 结果如下。[Codex 对应版本协议](https://github.com/openai/codex/blob/rust-v0.177.4/codex-rs/protocol/src/openai_models.rs)还允许 `ultra`、`persistent` 及自定义字符串。宿主能解析的值与某个模型接受的值需分别看待。

| Responses 代理 slug | 实际目录 | 网关及缓存 |
|---|---|---|
| `deepseek-v4.1-flash` | `none/low/high/max` | `validated`，由当前 Responses 代理两次回显确认，修正后四档实跑均报余额不足 |
| `gpt-6.1-terra` | `none/low/medium/high/xhigh/max` | `native-catalog`，六项短请求均 200，六项 CLI 会话均完成 |
| `swe-2-1` | `low/medium/high/xhigh` | `native-catalog`，四项短请求均为 200 和 `incomplete`，CLI 会话均失败 |
| `ccs-omniai-2/gpt-6.3-astra` | `low/medium/high/xhigh/max` | 保留现有目录。早期短请求仅 `high` 完成，其余项 502 或超时。CLI 复测五档均完成 |

**当前目录的 19 个档位都已用 `codex exec` 临时只读会话实跑，11 个完成。** Terra 六档全通过。Astra 的 `medium/high/xhigh` 完成，`low/max` 在 50 秒时超时，延长至 105 秒后也都完成。SWE 四档均失败，`high` 复测为上游 503。DeepSeek 在当前目录的四项均为 400，错误明确指向 `insufficient credits`。

DeepSeek 原生目录给出 `low/medium/high/xhigh`，早期短请求连非法值都返回 200。后续真实会话明确拒绝 `medium` 和 `xhigh`，两者都列出 `none/low/high/max`。在同一 Responses 路由下，流式和非流式复查结果一致。当时常规非法字符串只触发余额错误。

本机共享配置仅对 `codex-proxy` 下的 `deepseek-v4.1-flash` 启用了这两个目录项的复核。已备份配置、缓存和目录。guard 仅改动这个 slug 的 `supported_reasoning_levels` 和 `default_reasoning_level`，目录默认由 `medium` 改为 `none`，用户显式选择仍为 `high`。`debug models` 已确认修正。用打包版读取备份，在内存中重放修补得到相同目录，第二次运行没有变更。`beforeCorrection`、`rejectedEntries`、`correctedModelRuns` 分别记录原目录、拒绝证据和新菜单实跑。

Terra 与 SWE 的非法值也被接受，目录依据为同端点 `/models`。当前 guard 检查两份目录均无待写变更。测试期间短暂切换到另一份五项目录，未配置同一网关和 catalog 路径，guard 跳过修补。该时段 `gpt-5.6-luna` 的 `low` 实跑出现 HTTP 400 和 `insufficient`。该快照单列在 `alternateSnapshot`，未借用其他路由的同名模型证据。

## Claude Code 与 agy

Claude 的 DeepSeek、SWE 和 Afoier Astra 三个别名都可设置 `low/medium/high/xhigh/max/auto`。18 次本地 `/effort status` 均与选择一致，`auto` 当前解析为 `high`。Messages 直接请求使用 `output_config.effort`，前两个别名五档均返回 200，非法值也被放行。Afoier Astra 的基线为 200，指定档位时出现 502 和超时。插件按证据提示未知，没有生成上限。

使用 `claude -p` 禁用工具和会话持久化后实跑 18 次，DeepSeek 六项全部完成。SWE 和 Astra 各六次超过 50 秒。把 `high` 单独延长至 110 秒复查，SWE 仍超时，Astra 未取得可确认的成功结果。不能仅凭本地设置成功判定请求可用，也不能从超时推断某一档不受支持。

agy 先按账号完整模型名查询，再用族名和 `--effort` 核对选中值。17 个可调项和 3 个不可调项都与目录相符。完整的 `gemini-4-neon-low` 加 `--effort xhigh` 会冲突，换用 `gemini-4-neon` 族名可以选中 `xhigh`。已安装的 hook 对 Neon 请求 `max` 发出提醒。这里验证了宿主可选值及提醒，未评估账号模型推理效果。

| agy 账号模型 | 条目数 | `/effort` |
|---|---:|---|
| Gemini 4 Neon、Hydrogen | 8 | `low/medium/high/xhigh` |
| Gemini 4 Carbon、Claude Opus 5.5、Sonnet 5.5 | 9 | `low/medium/high` |
| Orchestrator Neon、Carbon、Argon | 3 | 不可调 |

## 网关请求与目录变化

按路由、协议和模型 ID 统计，七个网关共 82 条。50 条进入基线测试，21 条为图像、嵌入、安全分类等排除项，11 条仅属旧配置。首次临时明细被覆盖，报告使用后续重测和补测合并的完整矩阵。`rows` 记录 0.8.0 时期的观测，`chatPositiveControls` 单列 0.8.1 的复测，`responsesCandidateTest` 单列 dsh 受控候选验证。同一模型不同时间可能得到不同结果。

| 路由 | 清单总数 | 基线数 | 逐档请求数 | 主要观察 |
|---|---:|---:|---:|---|
| TS Chat | 24 | 16 | 145 | 重查时目录变为 23 项，`deepseek-v4-pro` 从可调用变成 404，已从共享配置清单移除。八个图像项排除 |
| NVIDIA Chat | 33 | 20 | 117 | 13 项排除，11 项只返回通用枚举。五个基线 404，一个 400，另有一次超时 |
| Claude Messages 代理 | 14 | 7 | 35 | 四个目录 ID 加三个 picker 别名分别请求，七个旧别名仅留历史 |
| Codex Responses 代理 | 6 | 4 | 36 | 四个当前 slug，两项历史 |
| ag Responses | 3 | 1 | 10 | 七档请求成功，两个旧模型仅留历史 |
| Afoier Responses | 1 | 1 | 9 | Astra 仅 `xhigh` 在该批完成 |
| OmniAI Responses | 1 | 1 | 9 | Astra 的 `none/minimal` 在该批完成 |

50 个基线中 39 个 HTTP 200。43 个模型进入逐档请求，共 361 次，其中 221 次 200、103 次 400、7 次 502、30 次超时或请求失败。JSON 状态码 `0` 表示未获得 HTTP 响应。以上数字限于保留的矩阵，不含非法值探针、宿主 CLI、抽样复查和后续补测。HTTP 200 可能只代表收到截断回复，代理也可能忽略指定档位。

- TS 的 `gpt-5.6-luna`、`gpt-5.6-terra`、`gpt-6-luna`、`gpt-6.1-terra` 声明 `low/medium/high/xhigh/max`，五档均 200。`codex-auto-review` 声明到 `xhigh`，四档均 200。部分列表外值也返回 200，未据此扩充菜单。
- TS 的两个 DeepSeek Flash ID 后期均声明 `none/low/high/max` 并通过 `low` 抽样。`swe-2` 和 `swe-2-1` 仍放行非法值。`qwen3.8-max` 回显 `none/auto/low/medium/high/max`，基线和抽样均失败，矩阵出现额度错误。
- TS 的五项 GPT‑4o 在无档位时都能响应，带档位的 45 次请求均 400。`gpt-4o` 与 `gpt-4o-mini` 的合法档位还明确返回无法识别 `reasoning_effort`。新版将冲突或限流的结果保留为未知。
- NVIDIA 的 Mistral Large 4 仅有 `low/medium/high` 返回 200。另有十一项在七个常见值上返回 200，未得到可信的模型级列表。延长超时复查后 GLM 5.3 Flash 的基线、`low/high` 均 200，Kimi K3.1 Pro 的基线为 200、`low` 为 503。

逐项 JSON 只保存模型标识、档位、时间、受限状态与结果分类。没有写入网关密钥、地址、凭据摘要、原始错误、会话标识或用户目录。
