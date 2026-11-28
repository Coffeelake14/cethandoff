# CET StudyHack 最终版发布质量报告

评估对象：`C:\Users\Leo18\OneDrive\Desktop\cet-handoff\cet-studyhack-lab`
第一轮评估时间：2026-11-27（本地时间）
测试版本：`qoder/cet-3d-workbench` / `e8aba84` 工作树

## 发布结论

**最终结论（第二轮修复后）：有条件发布。** 条件见第 8 节。

第一轮原始结论为**暂缓发布**。以下第 0–7 节保留第一轮证据和当时的判断，第 8 节起记录修复与复验。

第一轮决定依据：

1. 跨访客 OCR 缓存未隔离。第二个访客上传同一图片时直接命中第一个访客的结果，不消耗该访客额度，也不产生新的上游调用。
2. 请求体没有硬上限。所有 action 先 `request.json()` 全量读取，8 MiB JSON 实测使进程 RSS 从 73.8 MiB 升到 162.5 MiB，之后才返回 413。
3. 授权发生在输入校验之后。无票据的有效请求返回 401、跨站有效请求返回 403，但同样的无效请求会先得到 400，未授权流量仍可触发解析和图片解码。

以上结论只针对本地代码、本机回环服务和夹具云。真实 Qoder Cloud 容量、真实数据库多实例 CAS、网关超时和静态托管安全头未验证，见“未验证项”。

---

## 1. 范围、环境与请求链路

### 1.1 测试范围

- 以 `cet-studyhack-lab/` 为唯一评估对象，不评估旁边的 `cet-studyhack-command-edition/`。
- 只做安全、并发、可靠性和工程回归；界面已定稿，第一轮未改产品代码。
- 允许新增本地测试脚本和报告。第一轮新增：
  - `dev/quality-e2e.mjs`
  - `dev/quality-3d.mjs`
  - `dev/quality-artifacts/round1/`
- `dev/fake-cloud.mjs` 只做了夹具并发隔离修正：按 session 保存 prompt，并支持 `HANGTEST` 挂起。产品代码未改。

### 1.2 环境

| 项 | 值 |
| --- | --- |
| OS | Windows, 10.0.26300 |
| CPU | 32 logical processors |
| Node | v24.20.0 |
| 本机服务 | `127.0.0.1` 回环 HTTP |
| 云服务 | `dev/fake-cloud.mjs`，无真实额度消耗 |
| 数据库 | 严格 CAS 的内存 Supabase 风格假库，单进程 |
| 浏览器 | Chrome `headless=new --disable-gpu`，软件渲染 |
| 夹具延迟 | 12 ms/流片段，另有固定 40 ms 状态帧间隔 |

### 1.3 实际请求顺序

正常付费 AI 请求：

```text
浏览器 POST /functions/v1/app?action=...
  -> handler 路由
  -> request.json() 及字段校验（当前发生在授权之前）
  -> handler.admit()
       -> guard(): 进程内并发槽 + 可选每 IP 速率
       -> gate.admit()
            -> gate.authorize(): 功能开关 -> Origin -> HMAC 访客票 -> 绑定 IP
            -> quota.reserve(): 严格 CAS 预扣全局预算和访客次数
  -> ensureResources(): 进程内缓存 + 共享数据库资源租约
  -> cloud sessions/events/stream
  -> quota.settle(): 按真实 usage 结算，幂等
  -> SSE 投影响应
```

关键状态边界：

| 状态 | 位置 | 说明 |
| --- | --- | --- |
| 学习草稿、历史、皮肤、Tab | 浏览器 `localStorage` | 不上传 |
| 扫码短缓存、并发槽、限速桶、资源绑定缓存 | 单个 Function 进程内存 | 多实例不共享 |
| 访客票 | HMAC 签名 Cookie | 过期 24 h，绑定 IP 哈希 |
| 预算、预留、访客次数、用量日志、资源租约 | 私有共享数据库 | 真实部署跨实例 |
| 云会话 | Qoder Cloud | 每次请求一个 Session |

入口证据：

- 功能开关与依赖装配：`functions/index.ts:17-24`、`functions/index.ts:33-47`、`functions/index.ts:56-85`
- 授权与预扣：`functions/gate.mjs:93-101`、`functions/gate.mjs:131-154`
- 并发槽与 admit：`functions/handler.mjs:576-599`
- 云调用与结算：`functions/handler.mjs:607-824`
- 路由：`functions/handler.mjs:1014-1050`
- 预留/结算/清理：`functions/quota.mjs:375-423`、`functions/quota.mjs:487-537`、`functions/quota.mjs:229-253`

---

## 2. 第一轮实际执行结果

### 2.1 Node 与夹具基线

| 测试 | 结果 | 证据 |
| --- | --- | --- |
| `test-engine.mjs` | PASS | `dev/quality-artifacts/round1/test-engine.log` |
| `test-command-history.mjs` | 6/6 | 同上目录 |
| `test-lab.mjs` | PASS | 同上目录 |
| `test-resources.mjs` | 5/5 | 同上目录 |
| `test-gate.mjs` | 9/9 | 同上目录 |
| `test-quota.mjs` | 14/14 | 同上目录 |
| `test-handler.mjs` | 30/30 | 同上目录 |
| `test-flow.mjs` | 22/22 | `test-flow.log` |
| `accept-command.mjs` | 94/94，0 exceptions | `accept-command.log` |

合计：7 个独立 Node 套件全部退出 0，64 个具名检查通过；夹具流程 22 项；浏览器 94 项。浏览器截图仍在 `dev/acceptance/`。

### 2.2 并发档位

每组总请求数、超时和持续时间固定。轻量读取每档 100 请求；模拟云调用每档 20 请求、单请求超时 30 s。`MAX_CONCURRENT = 4`（`functions/handler.mjs:52`），因此超过 4 的突发请求会立即收到 `busy`，这属于当前产品行为，不是测试客户端错误。

轻量读取 `/health`：

| 客户端并发 | 完成 | 错误 | p50 ms | p95 ms | p99 ms | 总时长 ms | RSS 起始/峰值 MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 100 | 0 | 6.51 | 16.23 | 21.81 | 811.06 | 57.0 / 68.1 |
| 5 | 100 | 0 | 8.37 | 14.47 | 19.89 | 192.04 | 64.8 / 67.8 |
| 20 | 100 | 0 | 32.95 | 51.51 | 57.09 | 185.95 | 67.3 / 74.3 |
| 50 | 100 | 0 | 80.10 | 109.11 | 110.22 | 177.40 | 74.3 / 77.3 |

模拟云调用 `explain`：

| 客户端并发 | 总请求 | 完成 | busy | 上游调用 | p50 ms | p95 ms | 总时长 ms | 峰值 RSS MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 20 | 20 | 0 | 20 | 452.31 | 498.38 | 9068.46 | 82.3 |
| 5 | 20 | 4 | 16 | 4 | 487.44 | 489.21 | 490.57 | 66.7 |
| 20 | 20 | 4 | 16 | 4 | 509.68 | 509.71 | 510.96 | 68.2 |
| 50 | 20 | 4 | 16 | 4 | 500.70 | 501.13 | 502.30 | 71.4 |

解读：

- 本机轻量读取没有在 50 并发处出现错误，RSS 没有持续增长。
- 付费请求实际完成并发被硬限制为 4；5、20、50 档的样本只能测到 4 个成功流，其余是主动 `busy` 拒绝。因此这些档位不能证明“支持 50 个同时云调用”，只能证明超限时快速拒绝且上游调用不超限。
- 多实例部署的总并发是“每实例 4 × 实例数”，本轮未验证。

### 2.3 同一访客：3 次额度、20 个同时请求

这是本轮最关键的一组数字。

配置：`visitorMaxRequests=3`，`reserveCredits=2`，夹具每次成功使用 1.35 credits，按项目 `Math.ceil` 契约每次结算 2 credits。

| 指标 | 预期 | 实测 |
| --- | ---: | ---: |
| 总请求 | 20 | 20 |
| 成功完成 | 3 | 3 |
| 访客额度拒绝 | 1 | 1 |
| 并发上限拒绝 `busy` | 16 | 16 |
| 模拟上游调用 | 3 | 3 |
| 访客计数 | 3 | 3 |
| 结算/用量日志 | 3 | 3 |
| 最终 `spent_credits` | 6 | 6 |
| 最终 `reserved_credits` | 0 | 0 |
| 活跃预留 | 0 | 0 |
| 成功请求 ID | 3 个唯一 | 3 个唯一 |
| CAS 版本冲突 | 允许 >0 | 0（单进程内存库未触发） |

结论：这组没有超额、没有重复上游、没有重复结算。16 个 `busy` 是进程内并发槽拒绝，不是额度拒绝；报告和监控必须分开统计，否则会把“快速拒绝”误算成容量。

### 2.4 不同访客同时使用同一功能

- 两个访客各 2 个同时请求，共 4 个，全部成功。
- 4 个 `X-Request-Id` 全部唯一。
- 每个访客的 `request_count` 分别为 2，互不占用。
- 各访客第 3 个请求均返回 429 `ai_visitor_quota_exceeded`。
- 4 条用量日志不含原文、图片或票据。
- 日志抽查未包含测试正文。

### 2.5 成功、上游失败、客户端取消混合

| 请求 | 结果 |
| --- | --- |
| 正常翻译 | 200 completed |
| `FAILTEST` 上游失败 | 200 SSE `ai_generation_failed` |
| 已开始会话后客户端取消 | 客户端 `aborted` |
| 另一个正常翻译 | 200 completed |

所有请求结束后：

| 时点 | spent | reserved | active reservations | usage logs |
| --- | ---: | ---: | ---: | ---: |
| 清理前 | 4 | 4 | 2 | 4 |
| 恢复请求后 | 正常 200 completed | 服务可继续 | - | - |
| 模拟 10 分钟后 cleanup | 10 | 0 | 0 | 5 |

解读：失败或取消发生在 Session 创建之后、没有可信 usage 时，按现有契约保留整笔预留，10 分钟后由 cleanup 保守记为已消费。服务没有挂起，恢复请求成功；但失败/取消会暂时占用额度，这是产品契约，不是本轮阻断项。

### 2.6 跨访客 OCR 缓存

| 指标 | 实测 |
| --- | --- |
| 访客 A 首次扫描 | 200，`cached=false` |
| 访客 B 扫描同一图片 | 200，`cached=true` |
| 上游调用总数 | 1 |
| 访客 B `request_count` | 0 |
| 结算 | 只有访客 A 的 2 credits |

证据：缓存键只包含目标、级别、模式和图片哈希，不含访客（`functions/handler.mjs:929`）；命中时只调用 `authorize`，不预扣额度（`functions/handler.mjs:930-935`）。

### 2.7 拒绝路径

| 请求 | 状态 | 错误码 | 上游 | 预留/日志 |
| --- | ---: | --- | ---: | ---: |
| 有效请求，无票据 | 401 | `visitor_required` | 0 | 0 |
| 有效请求，跨站 | 403 | `forbidden_origin` | 0 | 0 |
| 无效请求，无票据 | 400 | `invalid_material` | 0 | 0 |
| 无效请求，跨站 | 400 | `invalid_material` | 0 | 0 |
| 未知解析类型 | 400 | `invalid_section` | 0 | 0 |
| 过短文本 | 400 | `text_too_short` | 0 | 0 |
| 非图片 | 400 | `invalid_image` | 0 | 0 |
| GET 写操作 | 405 | `method_not_allowed` | 0 | 0 |
| 未知 action | 404 | `not_found` | 0 | 0 |

拒绝路径没有云调用、预留、结算或访客计数；但“无效请求，无票据/跨站”返回 400 而不是 401/403，证明输入校验早于授权。

### 2.8 输入、渲染与响应头

- 8 MiB JSON：状态 413 `text_too_long`，总耗时 130.37 ms，但已完成全量缓冲和 `JSON.parse`；RSS 73.8 -> 162.5 MiB，增幅 88.7 MiB。
- Markdown 注入样本：`<script>`、`<img onerror>`、`javascript:` 链接均未形成可执行标签；`renderMarkdown` 先做 HTML 转义（`web/markdown.js:6-18`）。
- 本地 Function 响应未发现 CSP、X-Frame-Options、X-Content-Type-Options、Referrer-Policy、Permissions-Policy、HSTS；项目内也没有静态安全头配置。
- 页面引用 Google Fonts（`web/index.html:10-12`），是外部供应链和隐私面。
- 服务端日志只输出事件名、操作名、错误码、请求 ID 等固定字段，未发现正文、图片、票据或密钥；`QODER_PAT` 只从服务端环境读取（`functions/cloud-agents.mjs:21`、`functions/index.ts:61`）。

### 2.9 3D 沙盘持续交互

测试内容：1366×768，持续拖动约 10.2 s、16 次滚轮缩放、3 次“作战中心 -> 简约 -> 估分 -> 作战中心”切页。

| 指标 | 实测 |
| --- | ---: |
| 帧数 / 平均 FPS | 784 / 53.6 |
| 长任务 | 3 个，最长 145 ms |
| 3D 节点 / 机台层 | 13 / 4 |
| 强制 GC 后 JS Heap | 1.02 -> 1.21 MiB，+0.19 MiB |
| 强制 GC 后 DOM 节点 | 2881 -> 2877，-4 |
| 文档数 | 2 -> 2 |
| 浏览器异常 | 0 |

说明：Chrome headless 软件渲染，`--disable-gpu`，不能代表真实 GPU 浏览器。未观察到 DOM 泄漏或持续内存增长；最长 145 ms 长任务会表现为一次可感知停顿，但未达到发布阻断。

---

## 3. 确认的问题与优先级

> 下表行号基于第一轮修复前快照，保留原始证据；修复后的实际改动位置以第 9 节和当前代码为准。

| 优先级 | 问题 | 影响 | 证据 | 最小修复 |
| --- | --- | --- | --- | --- |
| P0 | OCR 缓存跨访客共享且绕过额度 | 相同图片的识别文本可被另一访客取回；不扣访客次数、无新云调用 | `functions/handler.mjs:522-537`、`functions/handler.mjs:929-935` | 缓存键加入经过验签的访客 ID；缓存命中前完成 admit 和结算 0，或移除缓存 |
| P0 | 请求体无硬上限 | 未授权超大 JSON 可造成高内存/CPU；8 MiB 实测 +88.7 MiB RSS | `functions/handler.mjs:845`、`881`、`909`、`918`、`958`、`994`；`dev/server.mjs:40-44` | 每个 action 按字节限流读取，超限立即 413，不再调用 `request.json()` 全量缓冲 |
| P1 | 授权晚于输入校验 | 未授权流量可触发解析、图片解码和字段校验；错误码泄露校验细节 | `functions/handler.mjs:843-865`、`functions/handler.mjs:916-938`、`functions/handler.mjs:1014-1050` | 路由进入 action 前先 `gate.authorize`，再读取 body；admit 仍保留二次验签 |
| P1 | 静态安全响应头缺失 | 缺少 CSP、XFO、nosniff、Referrer-Policy 等纵深防护 | 本地响应头实测为空；项目内无配置 | 在 Qoder Sites/网关配置统一安全头；CSP 至少限制 script/style/connect/frame-ancestors |
| P2 | AI 会话创建无幂等键 | 客户端重试或网络歧义可能重复建会话、重复计费 | `functions/handler.mjs:724-737`；Agent 创建有幂等键，Session 没有 | 为 session 传入稳定 Idempotency-Key，或在结算层识别同一请求 |
| P2 | 图片只验 MIME/魔数，不验像素 | 压缩炸弹/超大解码图可能打到云端视觉模型 | `functions/handler.mjs:437-461` | 解析 JPEG/PNG/WebP 头，限制像素总量和解码后尺寸 |
| P2 | 应用流超时 120 s，可能长于网关 | 网关先断开时结算/日志仍按 `usage_missing` 保守占额 | `functions/handler.mjs:51`、`functions/handler.mjs:614` | 将应用流上限对齐网关（如 55 s），并在 55 s 前返回稳定错误 |
| P2 | 可信 IP 直接取 XFF 首项 | 网关未清洗时可伪造来源，影响签发桶和访客票绑定 | `functions/gate.mjs:45-49`、`functions/gate.mjs:93-113` | 仅信任网关注入的单一头；启动时校验代理配置 |
| P3 | 进程内 `scanCache` 不跨实例 | 多实例下同图缓存不一致；当前没有数据泄漏，因为已按访客修复后才可用 | `functions/handler.mjs:525` | 明确为本地优化，或迁移到带访客维度的共享缓存 |
| P3 | 无 `package.json` / lockfile / CI / SCA | 无法复现依赖审计和自动回归；当前无第三方运行依赖，风险较低 | 项目根目录 | 增加最小 `package.json`、CI 和依赖/ secret 扫描 |

---

## 4. 已验证的防护

- 配置缺失或非法时 fail-closed：无数据库/门禁/云凭证时 AI 功能关闭（`functions/index.ts:33-75`、`functions/gate.mjs:60-69`）。
- HMAC 访客票：签名、过期、篡改、跨 IP 均拒绝（`functions/visitor.mjs`；`dev/test-quota.mjs:190-226`）。
- Cookie 属性：`HttpOnly; SameSite=Lax; Path=/; Secure`（生产）。
- Origin 校验与跨站拒绝（`functions/gate.mjs:32-37`、`functions/gate.mjs:95`）。
- 字段长度、枚举、句子 ID、选项、引用编号和 Markdown 输出校验。
- 固定云端 Origin、路径白名单、禁止重定向、响应 JSON 类型和 2 MiB 上限（`functions/cloud-agents.mjs:26-121`）。
- 服务端密钥不进入浏览器；日志固定字段，无正文/图片/票据。
- 预算和访客次数 CAS、幂等结算、结算日志主键去重、资源租约 fencing（`functions/quota.mjs:164-172`、`375-423`、`440-537`、`540-633`）。
- 客户端取消会释放并发槽；已结算/未返回 usage 的预留按契约保留并由 10 分钟清理兜底。

---

## 5. 未验证项

1. **多实例配额一致性**：本轮是单进程内存假库，`versionMismatches=0`。真实数据库下的 CAS 竞争、跨实例租约、时钟偏差未验证。
2. **真实 Qoder Cloud 容量和费用**：所有云调用为夹具，真实模型延迟、错误率、会话限额和 credits 未验证。
3. **网关超时/空闲断开**：应用层 120 s 与文档约 60 s 网关限制的交互未在真实边缘环境复现。
4. **真实图片解码**：未使用压缩炸弹/超大像素图测试云端视觉模型；只验证了 MIME、魔数、字节数。
5. **静态托管安全头**：本地 Function 响应为空，但 Qoder Sites/反向代理是否注入安全头未验证。
6. **提示注入的实际模型行为**：输出投影和引用校验存在，但没有真实模型对抗样本结论。
7. **键盘/屏幕阅读器**：浏览器验收覆盖 Enter、Tab 顺序、390/1366 布局和 reduced-motion，未做完整 WCAG 审计。
8. **长时间稳定性**：3D 交互和 50 并发短时测试通过，未做小时级 soak。
9. **供应链**：无 `package.json`/lockfile，无法生成 SBOM 或 `npm audit` 结果；当前无明显第三方运行依赖。

---

## 6. 可复跑命令（PowerShell）

```powershell
Set-Location 'C:\Users\Leo18\OneDrive\Desktop\cet-handoff\cet-studyhack-lab'

# 独立 Node 回归
node dev\test-engine.mjs
node dev\test-command-history.mjs
node dev\test-lab.mjs
node dev\test-resources.mjs
node dev\test-gate.mjs
node dev\test-quota.mjs
node dev\test-handler.mjs

# 夹具服务 + 流程 + 浏览器
$env:PORT = '4327'
$server = Start-Process -FilePath node -ArgumentList 'dev\server.mjs','--test-fixtures' -WorkingDirectory (Get-Location) -PassThru
Start-Sleep -Seconds 1
$env:CET_TEST_BASE = 'http://127.0.0.1:4327'
node dev\test-flow.mjs
node dev\accept-command.mjs

# 并发、配额、安全探针
node dev\quality-e2e.mjs

# 3D 持续交互（需要夹具服务仍在运行）
node dev\quality-3d.mjs

Stop-Process -Id $server.Id
```

原始输出：

- `dev/quality-artifacts/round1/*.log`
- `dev/acceptance/*.png`
- 并发原始 JSON：`dev/quality-artifacts/round1/quality-e2e.log`
- 3D 原始 JSON：`dev/quality-artifacts/round1/quality-3d.log`

---

## 7. 第一轮发布门槛

必须修复后才能进入“有条件发布”：

1. OCR 缓存按访客隔离，且缓存命中仍遵守访客额度。
2. 所有 POST 请求在解析 JSON 前执行字节上限；超限立即 413。
3. AI action 在读取 body 前完成授权，未授权请求不得触发完整解析/图片解码。

建议同批处理：静态安全头、图片像素上限、Session 幂等键、流超时对齐。第二轮将只修复已确认且影响发布的问题，并用同一档位复测。

---

# 第二轮：按证据修复与复验

## 8. 最终发布结论

**第二轮结论：有条件发布。**

条件：

1. 只发布 `cet-studyhack-lab/`，不发布根目录旧版或 `cet-studyhack-command-edition/`。
2. 发布前在 Qoder Sites/反向代理配置 CSP、X-Frame-Options、X-Content-Type-Options、Referrer-Policy、Permissions-Policy 和 HSTS。该项属于托管层配置，本轮未改产品代码。
3. 用真实数据库和至少两实例做一次配额 CAS/资源租约联调；本轮只验证了单进程内存假库。
4. 用真实 Qoder Cloud 做一次小额度成功、失败、取消和 usage 缺失联调，确认网关超时与结算契约；本轮真实云容量和费用未验证。
5. 真实图片像素上限、Session 幂等键、120 s 流超时对齐仍作为发布后优先项跟踪。

三个第一轮阻断项已验证修复并回归通过；没有新的阻断项。

## 9. 修复内容

| 问题 | 修复 | 改动位置 |
| --- | --- | --- |
| 未授权流量先触发解析 | AI POST 在进入 action 前先执行 `gate.authorize`，无票据/跨站请求在读取 body 前直接 401/403；`admit` 仍保留授权和预扣 | `functions/handler.mjs` 路由入口 |
| 请求体无上限 | 新增按 action 的字节上限和流式计数，`Content-Length` 超限立即 413，chunked 超限在读取中取消；所有 `request.json()` 替换为受限读取 | `functions/handler.mjs` 的 `BODY_LIMITS`、`readJsonBody`、`readJsonError` |
| OCR 缓存跨访客/绕过额度 | 缓存键加入验签后的访客 ID；缓存查询移到 `admit` 之后；命中先以 `actualCredits=0` 结算，仍消耗访客请求次数 | `functions/handler.mjs` 的 `scan`、`cachedStream`；`functions/gate.mjs` 的 `admit` 返回 `visitorId` |
| 夹具并发串话 | 假云按 session 保存 prompt，支持 `HANGTEST` 挂起，避免并发混合场景互相覆盖 | `dev/fake-cloud.mjs` |

请求体上限：

| action | 上限 |
| --- | ---: |
| train | 128 KiB |
| explain | 64 KiB |
| transfer | 16 KiB |
| scan | 6.5 MB（服务端 base64 上限 6 MB + JSON 余量） |
| grade | 128 KiB |
| recommend | 64 KiB |

未改业务字段校验、额度契约、页面布局或视觉。

## 10. 修复前后对比

### 10.1 跨访客 OCR

| 场景 | 修复前 | 修复后 |
| --- | --- | --- |
| 访客 A 首次扫描 | `cached=false` | `cached=false` |
| 访客 A 再次扫描同一图片 | `cached=true` | `cached=true` |
| 访客 B 扫描同一图片 | `cached=true`，B 计数 0，上游仅 1 次 | `cached=false`，B 计数 1，上游 2 次 |
| 结算 | 只扣 A 的 2 credits | A 两次请求 + B 一次请求，`spent=4`，`reserved=0` |

结论：同访客仍能避免重复付费调用；跨访客不能复用；缓存命中仍计入访客额度。

### 10.2 授权顺序与请求体

| 场景 | 修复前 | 修复后 |
| --- | --- | --- |
| 无票据 + 无效 body | 400 `invalid_material` | 401 `visitor_required` |
| 跨站 + 无效 body | 400 `invalid_material` | 403 `forbidden_origin` |
| 无票据/跨站的上游调用 | 0 | 0 |
| 8 MiB explain body | 全量解析后 413 `text_too_long` | 读取前 413 `request_too_large` |
| 无 Content-Length 的 1 MiB 流 | 可继续读取 | 读取 192 KiB 后取消并 413 |
| 8 MiB HTTP RSS | 73.8 -> 162.5 MiB（+88.7） | 97.8 -> 162.7 MiB（+64.9） |

8 MiB HTTP 场景的 RSS 仍受本机测试服务器“先把请求收进 Buffer 再交给 handler”的影响，不能代表边缘运行时内存曲线；无 Content-Length 的直接流式测试证明 handler 在 192 KiB 即停止读取。边缘运行时的真实内存峰值仍需在部署环境复测。

### 10.3 并发主指标未回退

修复后使用同一档位、同一夹具、同一 20 请求突发：

| 指标 | 修复前 | 修复后 |
| --- | ---: | ---: |
| 成功完成 | 3 | 3 |
| 访客额度拒绝 | 1 | 1 |
| 并发槽拒绝 | 16 | 16 |
| 上游调用 | 3 | 3 |
| 访客计数 | 3 | 3 |
| 结算次数 | 3 | 3 |
| `spent_credits` | 6 | 6 |
| `reserved_credits` | 0 | 0 |
| 活跃预留 | 0 | 0 |

没有因为安全修复造成超额、重复云调用或额度漂移。

## 11. 第二轮回归结果

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 独立 Node 套件 | 7/7，64 个具名检查 | 本轮终端输出 |
| 夹具流程 | 22/22 PASS | `dev/quality-artifacts/round2/test-flow.log` |
| 浏览器验收 | 94/94 PASS，0 exceptions | `dev/quality-artifacts/round2/accept-command.log` |
| 并发/安全断言 | 13/13 PASS | `dev/quality-artifacts/round2/quality-e2e.log` |
| 3D 持续交互 | 58.4 FPS，1 个长任务 51 ms，无异常 | `dev/quality-artifacts/round2/quality-3d.log` |
| 3D Heap / DOM | +0.19 MiB / +4 nodes（强制 GC 后） | 同上 |

3D 第二轮明细：1366×768，持续拖动约 10.0 s，16 次缩放，3 次“作战中心 -> 简约 -> 估分 -> 作战中心”；Chrome headless `--disable-gpu` 软件渲染。

## 12. 仍存在的风险

| 风险 | 状态 | 说明 |
| --- | --- | --- |
| 静态安全头缺失 | 未修复 | 托管层配置，需在发布平台设置；本轮本地响应头仍为空 |
| Google Fonts 外链 | 未修复 | 外部供应链/隐私面；可自托管或加 CSP 限制 |
| Session 创建无幂等键 | 未修复 | 网络歧义可能重复建会话；Agent 创建有幂等键，Session 没有 |
| 图片像素上限 | 未修复 | 只校验 MIME、魔数和字节数，未限制解码后像素 |
| 应用流 120 s 与网关约 60 s | 未修复 | 需真实边缘环境验证，建议对齐到网关上限内 |
| 多实例配额一致性 | 未验证 | 本轮单进程内存库；真实数据库 CAS 和跨实例租约未测 |
| 真实云容量/费用 | 未验证 | 夹具无真实 credits、模型延迟和限流 |
| 失败/取消额度占用 | 契约行为 | Session 创建后无 usage 时保留额度到 10 分钟清理，已验证可恢复 |
| 无 package/lockfile/CI/SCA | 未修复 | 当前无第三方运行依赖，风险较低 |

## 13. 最终发布门槛

满足以下条件即可按“有条件发布”上线：

1. 发布包唯一为 `cet-studyhack-lab/`。
2. 托管层安全头配置完成并实测。
3. 真实数据库双实例并发预留不超预算，`ai_usage_log` 不重复。
4. 真实云小额度联调通过，失败/取消后 cleanup 能释放预留。
5. 真实网关下的超时和断开符合上述结算契约。

当前代码可以进入发布候选；上述 2–5 是环境验收，不是本轮已发现的产品缺陷。

## 14. 第二轮证据与复跑路径

新增/更新：

- `dev/quality-e2e.mjs`：并发、配额、跨访客缓存、授权顺序、请求体上限、Markdown 转义；内置 13 项断言。
- `dev/quality-3d.mjs`：3D 持续拖动、缩放、切页、GC 后 Heap/DOM 观测。
- `dev/quality-artifacts/round2/`：本轮原始日志。
- `dev/acceptance/`：浏览器验收截图。

复跑命令与第 6 节相同。`node dev/quality-e2e.mjs` 现在失败会返回非零退出码；`node dev/quality-3d.mjs` 需要夹具服务运行在 `CET_TEST_BASE`。
