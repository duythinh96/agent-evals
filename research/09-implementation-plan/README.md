# Private Skill Evaluator — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build app local để kiểm tra private skills bằng Codex/Claude/Pi thật, có bộ test riêng, quản lý provider keys, so sánh baseline và báo cáo evidence/chi phí.

**Architecture:** App sở hữu snapshot, suite, lịch chạy, sandbox, credentials và canonical report. Dùng native CLI adapters cho execution; thử Promptfoo public Node API để tái sử dụng assertions, không chạy thêm một scheduler cùng trial. NVIDIA là spike/backend ứng viên, chưa dependency bắt buộc.

**Tech Stack:** TypeScript/Node LTS, npm workspaces, React, Fastify, SQLite, Docker; Vitest cho unit/integration, Playwright cho UI. Dependency versions phải được kiểm tương thích và pin trong lockfile khi triển khai.

**Spec:** [Kiến trúc](../05-architecture/README.md), [contracts](../05-architecture/contracts.md), [privacy](../05-architecture/privacy-and-providers.md), [protocol](../04-evaluation/protocol.md), [metrics](../04-evaluation/metrics-and-rubrics.md). Các default bổ sung trong plan này là đề xuất triển khai, không phải tiêu chuẩn bên ngoài.

Ngày: 2026-11-11. **Chỉ lập kế hoạch trong phiên này; mọi checkbox implementation đều chưa thực hiện.**

## Global Constraints

- Localhost single-user; Linux worker/macOS Docker Desktop. Không public upload, không SaaS account bắt buộc.
- Skill snapshot gồm resources; case/expected/grader không được agent nhìn thấy.
- Mỗi trial có workspace/session/config root mới; không đọc HOME/auth/global skills từ máy người dùng.
- Real API keys chỉ ở trusted control service/relay. Không ở browser storage, trial argv/env/files, DB plaintext hoặc reports.
- Auto và explicit tests khác mode; mock test không được gắn nhãn native skill evaluation.
- Không inference trong import, static check, dry-run, unit tests hoặc CI mặc định.
- Live execution chỉ bắt đầu từ thao tác Run rõ ràng với profile/model/budget; không tự chạy khi mở/sửa skill.
- Unknown/infra error/unscored không được biến thành pass. No-skill baseline bắt buộc cho claim lift.
- AI judge/generation/sharing/telemetry tắt mặc định; custom grader không chạy code arbitrary trên control host.
- Không hardcode giá hoặc latest-model alias; ghi rate/version/config và uncertainty.

## Review Focus

1. Discovery qua ancestor/config/global skills làm baseline nhiễm → A2/B4 phải kiểm projection và canary.
2. Timeout/cancel khi request đang stream → B2/B3 phải khóa request mới, thu usage còn quan sát được, dọn process.
3. Suite/model thay đổi trong lúc job chờ → A1/A3 phải freeze manifest, không so lift trên khác conditions.
4. Judge fail hoặc retry khiến missing data biến thành pass → A4/B5 phải kiểm state, denominators và unscored.
5. Browser lạ truy cập localhost hoặc artifact chứa active HTML → A6/C3 phải chặn cross-origin/auth và render an toàn.

## Hai loại test, hai mục đích

| Loại | Thực thi | Chi phí inference | Chứng minh |
| --- | --- | --- | --- |
| App unit/contract tests | Fake process, fixture events, mock provider | 0 | Planner/parser/grader/storage hoạt động đúng |
| App integration tests | Docker thật + local fake model server, CLI contract fixtures | 0 | Isolation/relay/transport/cancel hoạt động trong setup đã test |
| Native route smoke | CLI thật + provider thật + synthetic skill | Có | Route/model/discovery chạy được; chưa chứng minh skill hữu ích |
| Skill quick check | CLI/model thật, 3 case × candidate × 1 trial | Có, nhỏ | Diagnostic, không có kết luận lift |
| Skill benchmark | N case × candidate/no-skill × 3 trials, tùy chọn previous | Có, có budget | Quality/reliability/paired lift trên suite đó |

Ví dụ 10 case/1 route/2 arms/3 trials = 60 trial. **Trial là một phiên agent, không phải một API request.** Bộ chấm code không gọi thêm model; judge tùy chọn có accounting riêng.

## Default V1 được chốt để implement

| Setting | Giá trị |
| --- | --- |
| Quick check | 3 case do user chọn, candidate only, R=1; không đủ 3 thì tất cả case khả dụng |
| Benchmark | Tất cả case được chọn; candidate + no-skill; R=3; previous optional |
| Scheduling | Interleaved randomized; seed=42 mặc định và lưu trong manifest |
| Concurrency | 2 trials; profile limit có thể hạ |
| Trial wall timeout | 120 giây mặc định; override theo case và đóng băng trong plan |
| Trial provider quota | Tối đa 20 requests; request/context/output upper bounds phụ thuộc route/model đã pin |
| Process output | Tối đa 16 MiB combined stdout/stderr; vượt → evidence-incomplete failure, không parse partial thành pass |
| Transport retries | Tối đa 1 retry/request cho lỗi transient được policy cho phép; quota/auth/billing không retry |
| Trial retries | Không tự retry để tìm pass; user có thể tạo run mới tham chiếu failures |
| Budget | User nhập max USD cho live run; không có default unlimited. Strict mode yêu cầu rate snapshot và request bounds |
| Result reuse | Không cache kết quả trial khi đo reliability; cache lint/hash được phép |
| First storage | Session-memory secrets; OS keychain bổ sung trước opt-in persistent key storage |
| Graders | Built-in deterministic; Promptfoo assertions qua adapter nếu spike đạt; judge optional advisory |

Timeout/quota là phạm vi thử nghiệm có thể chỉnh, không là nhận định mọi skill phải hoàn thành trong 120s/20 requests.

## File/module map

| Vùng code sẽ tạo | Trách nhiệm | Plan/task |
| --- | --- | --- |
| `packages/contracts/src/` | Schemas, shared types và validation | A1 |
| `packages/skills/src/` | Import/snapshot/projection/static lint | A2 |
| `packages/core/src/` | Presets, plan matrix, state/aggregation | A3/A4 |
| `packages/graders/src/` | Built-in checks, isolated Promptfoo/judge boundary | A5/B5 |
| `packages/storage/src/` | SQLite migrations, leases, immutable refs, artifacts | A4 |
| `apps/service/src/` | Local authenticated service và workflows | A6/C3 |
| `packages/providers/src/` | Secret profiles, route/budget/relay | B2 |
| `packages/runner/src/` | Docker supervisor, process lifecycle và evidence | B3 |
| `packages/adapters/src/` | Mock, Codex, Claude, Pi, shared conformance | A6/B4/C1 |
| `packages/reports/src/` | Canonical report, comparisons, exports | A5/C2 |
| `apps/web/src/features/` | Skill/suite/provider/run/result screens | C3 |
| `tests/fixtures/`, `tests/e2e/`, `tests/live/` | Synthetic contracts, UI và opt-in paid smoke | A1–C4 |
| `spikes/`, `research/experiments/` | Reuse/protocol experiments và measured evidence | B1 |

Đường dẫn trên là code tương lai. Không có scaffold/code sản phẩm nào được tạo khi viết plan.

## Thứ tự triển khai

1. [Plan A: foundation + mock end-to-end](01-foundation-and-mock.md) — A1–A6, chạy và demo hoàn toàn không inference.
2. [Plan B: reuse spike + Codex live slice](02-live-codex-and-promptfoo.md) — B1–B6, một route thật có budget và evidence.
3. [Plan C: Claude/Pi + UI + MVP acceptance](03-multi-host-and-app.md) — C1–C4, đủ ba host và provider profiles.

Các phần phụ thuộc nhau nên triển khai tuần tự. Có thể review một task độc lập nhưng không xây nhiều biến thể scheduler/adapter khi chưa freeze contracts. Mỗi task có red/green test cycle, verify, commit nhỏ; không commit private artifacts hoặc secrets.

## Cách dùng Promptfoo/NVIDIA

Xác minh bổ sung ngày 2026-11-11: Promptfoo có [public Node API](https://www.promptfoo.dev/docs/usage/node-api-reference/) gồm `evaluate`, provider loaders và `assertions.runAssertion`. Boundary đề xuất là **assertion adapter trước**: core đã chạy trial thì chỉ chấm output, không gọi `evaluate` chạy lại agent. Tất cả external types nằm trong module tích hợp; core không phụ thuộc chúng.

NVIDIA có [Python package/CLI](https://github.com/NVIDIA/SkillEvaluator/blob/main/pyproject.toml); chưa xác nhận public SDK contract ổn định tương đương. B1 thử qua CLI/JSON ở process riêng. Nếu backend thay thế được execution mà giữ contract, ghi ADR thay đổi trước code B3/B4; không giữ cả hai chủ sở hữu vòng đời trial.

Chưa chọn Promptfoo làm toàn bộ engine. Dependency chỉ được chốt sau test offline/network, version pin, startup/dependency overhead, output mapping và controlled error cases. Nếu assertion adapter không đáng lợi, built-in deterministic engine vẫn cho phép ship slice; lưu lý do không dùng thư viện.

## Test commands sẽ được tạo

`npm run typecheck`, `npm run test:unit -- PATH`, `npm run test:integration -- PATH`, `npm run test:docker`, `npm run test:e2e`, `npm run build`, `npm run test:live -- --route ROUTE --budget-usd NUMBER`.

Scripts unit/integration dùng Vitest; Docker suite opt-in, không gọi provider; e2e mặc định mock mode; live script yêu cầu configured profile/model, explicit budget và route ID, không nhận key bằng argv. Các lệnh chưa tồn tại cho tới task tương ứng. Đừng coi câu lệnh trong plan là verification đã chạy.

## Milestones và gate

| Mốc | Đầu ra dùng được | Gate |
| --- | --- | --- |
| M0 sau A6 | Import synthetic skill, mock run, JSON report qua local service | Toàn bộ test không có inference/network ngoài máy |
| M1 sau B6 | Codex + OpenAI native evaluation | Relay/isolation/grader controls đạt; route có live evidence |
| M2 sau C4 | App UI + Claude/Pi + đa key + report comparison | Four routes có smoke; privacy/budget/coverage không bị che |

Không đặt deadline trước B1; điểm chưa chắc lớn nhất là relay native CLI, trace activation và reuse backend. Nếu thiếu credential khi tới live gate, vẫn hoàn tất mọi mock/integration phần độc lập và ghi live acceptance pending; không đánh dấu milestone complete.

## Coverage và tự review plan

| Requirement | Task chịu trách nhiệm |
| --- | --- |
| Skill tree/resources, import an toàn | A1/A2 |
| Suite versioning, dev/holdout, owner-approved labels | A1/A3/C3 |
| Static/mock/quick/benchmark và baseline | A3/A6/B6 |
| App tests riêng, CLI/model thật cho skill | A6/B3/B4/C1/C4 |
| Provider keys/roles, relay, policy, budget | B2/B3/B5/C3 |
| Deterministic/judge/process/activation checks | A5/B4/B5 |
| Reliable states, cancel/restart/retry/unknown | A4/B2/B3 |
| Lift/reliability/CI/compatibility, no total-score hiding | A5/C2 |
| Evidence/report/export/human review | A4/A5/C2/C3 |
| Offline-by-default checks và opt-in live CI | A6/B6/C4 |
| Retention/key persistence/setup docs | C3/C4 |

Đã đối chiếu coverage với spec; thống nhất interfaces qua `contracts` và `context` injection. Plan không yêu cầu UI đẹp trước khi paid execution boundary chạy đúng, không tự động chấm production traffic, không thêm case generation hoặc marketplace vào V1. Việc thu lỗi từ phiên làm việc thực tế để tạo case là tính năng sau, cần sanitize/review trước import.
