# Multi-Host App and MVP Acceptance — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App có giao diện hoàn chỉnh để quản lý private skills/suites, nhiều provider key profiles và chạy Codex/Claude/Pi có evidence.

**Architecture:** Giữ một core và cùng adapter contract của A/B; thêm host/protocol theo conformance tests. UI gọi workflow service, không gọi model hoặc tự tính score. Report so sánh theo cùng frozen suite/conditions, phân biệt quick diagnostic và benchmark.

**Tech Stack:** Nền A/B + Claude Code, Pi, Anthropic relay route, React UI và Playwright mock-first.

**Spec:** [Master](README.md), [ecosystem](../02-ecosystem/README.md), [metrics](../04-evaluation/metrics-and-rubrics.md), [roadmap](../07-roadmap/README.md). Prerequisite: M1 hoặc B code đã đạt toàn bộ non-live checks với live gate pending rõ.

## Global Constraints

Kế thừa master; không công bố route supported nếu chưa có live smoke. Target routes: Codex/OpenAI, Claude Code/Anthropic, Pi/OpenAI, Pi/Anthropic. Không đo skill bằng mock rồi hiển thị native badge. Không chạy model mỗi lần mở màn hình, sửa case hoặc xem report. Judge advisory mặc định và không bật inference generation trong V1.

## Review Focus

- C1: hai host có discovery/auth/tool events khác nhau → không ép cùng semantics hoặc fake trace.
- C2: thiếu paired trials hoặc suite khác version → không tạo lift/winner giả.
- C3: key/local paths và rendered artifact có private/active content → authorize và escape/sandbox trước display/export.
- C3: số trials/cost tăng khi chọn thêm routes/previous/judge → preview trước Run, không auto-submit.
- C4: CI vô tình nhận real keys hoặc không chạy live nhưng báo đạt → tách jobs/secrets và pending status.

## Task C1 — Claude/Pi adapters, Anthropic protocol và compatibility matrix

**Files:** create `packages/adapters/src/claude/{adapter,launch,parse}.ts`, `packages/adapters/src/pi/{adapter,launch,parse}.ts`; `packages/providers/src/anthropic-relay.ts`; `containers/{claude,pi}/Dockerfile`; `packages/adapters/test/{claude,pi,conformance}.test.ts`; `packages/providers/test/anthropic-relay.test.ts`; `tests/fixtures/transcripts/{claude,pi}/`; `tests/live/multi-host.ts`.

**Interfaces:** implement `HostAdapter` A6; `parseClaudeEvent(raw, context): NormalizedEvent[]`, `parsePiEvent(raw, context): NormalizedEvent[]`; reuse same relay grant/quota interface B2. Provider protocol adapter consumes validated request + fixed route and returns streamed response/usage; auth header/version/content negotiation resolved by operator route, never skill config.

- [ ] **Step 1 — Failing controls:** Claude dispatch event distinct read proxy; Pi successful read proxy distinct failed/missing read; explicit-only fields do not count auto miss; fresh discovery roots no global skill; Anthropic streaming usage/errors normalize without double counting tokens; two parallel profiles không dùng nhầm key.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/adapters/test` và `npm run test:integration -- packages/providers/test/anthropic-relay.test.ts`; expected FAIL trước implement mới. Replay fixtures là synthetic hoặc đã redact và có provenance, không lấy private session thật vào repo.
- [ ] **Step 3 — Implement:** pinned native launch modes/flags sau per-host `--help`/protocol probe; Claude staging `.claude/skills`, Pi explicit isolated skill paths và disable external discovery; profile/model capability validation trước run. Không dùng bare mode làm mất skill âm thầm; no auto-resume/extension inheritance/background sharing. Pi cache warming được khóa/tắt theo khả năng version và ghi manifest.
- [ ] **Step 4 — Verify:** shared conformance + Docker fake-upstream tests PASS; opt-in smoke từng route `claude-anthropic`, `pi-openai`, `pi-anthropic` với explicit budget/profile/model. Compatibility matrix có host/CLI/model/version, auto/explicit capability, evidence strength và last verified run; unsupported/unknown giữ nguyên nhãn. API key provider khác không tự coi tương thích host.
- [ ] **Step 5 — Commit:** `git commit -m "feat: add native Claude and Pi evaluation routes"`; cập nhật verified routes chỉ với evidence thực.

## Task C2 — Comparison, statistics, trusted command grader và review/export

**Files:** create `packages/reports/src/{comparison,statistics,export}.ts`, `packages/graders/src/command.ts`; update aggregate/storage reviews; tests `packages/reports/test/{comparison,statistics,export}.test.ts`, `packages/graders/test/command.test.ts`.

**Interfaces:** `compareRuns(candidate: RunReport, baseline: RunReport): ComparisonResult`; `bootstrapPaired(caseResults: PairedCaseResult[], options: {seed: number; resamples: number}): ConfidenceInterval|null`; `exportRun(runId, options, ctx): Promise<ExportManifest>`; `gradeWithCommand(input: CommandGradeInput, ctx): Promise<Score[]>`; workflow `reviewScore(scoreId, review, ctx)` append-only.

`CommandGradeInput` trỏ operator-registered grader ID/version, declared input/output mounts và timeout; không chứa arbitrary shell từ skill. Command chạy ở grader container riêng, expected/control files immutable, không network/model credentials; version/hash lưu trong suite.

- [ ] **Step 1 — Failing tests:** paired deltas đúng, missing pairs báo counts, changed suite/grader/fixture không matched compare; repeat trials không bị coi như independent cases. Same seed+case data→same CI; all-no-baseline→CI null; no significance badge nếu inadequate evidence. Wrong external command output/timeout→unscored hoặc fail theo criterion origin, không crash host. Export không gồm keys, unsafe paths hoặc live HTML execution.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/reports/test` và `npm run test:docker -- packages/graders/test/command.test.ts`; expected FAIL cho phần mới. Docker script phải forward test filter khi được truyền, không chạy paid routes.
- [ ] **Step 3 — Implement:** case-cluster bootstrap 10.000 resamples, seed manifest; N<20 paired distinct cases label exploratory/insufficient evidence cho claim improve; N≥20 vẫn cần threshold và CI hợp lệ, không coi 20 là đảm bảo power. Report hard gates/coverage/quality/efficiency tách; all-trials-pass denominator có đủ R. Judge calibration state và reviewer provenance không ghi đè scores gốc.
- [ ] **Step 4 — Verify:** fixtures gồm infra/unscored/cancelled/limit/critical violation, unknown usage/rate, 0 successes; output report không 0-cost giả hoặc p95 vô điều kiện. Command grader controls correct/reference pass và intentionally wrong output fail. Export JSON/Markdown/HTML dùng cùng canonical metrics, raw artifacts opt-in private bundle và manifest integrity.
- [ ] **Step 5 — Commit:** `git commit -m "feat: compare paired evaluations with uncertainty and evidence exports"`.

## Task C3 — Giao diện localhost cho luồng sử dụng đầy đủ

**Files:** create `apps/web/src/features/{skills,suites,providers,run-setup,runs,comparison,settings}/`; `apps/web/src/{app,client}.tsx`; `tests/e2e/{workflow,privacy,limits}.spec.ts`; update service workflows validation/retention; create `packages/storage/src/retention.ts`.

**Interfaces:** typed client dùng shared workflow contracts A6; UI nhận public profiles/snapshot refs/manifest/report, không upstream keys. `previewRun` trả trial count, agent/judge requests bounds, rate/source/unknown-cost, warnings và run capability; `startRun` nhận frozen preview digest để chặn stale config. `purgeRun(runId, ctx)` chỉ xóa artifact/data thuộc run sau kiểm state/refs, không nhận arbitrary filesystem path.

- [ ] **Step 1 — Failing e2e ở mock mode:** import→suite labels/fixtures→profile stub→quick preview→Run→report; benchmark chọn hai arms/3 repeats/extra route cập nhật count; edit sau preview cần preview mới. Case negative và unknown activation hiển thị đúng; judge mặc định off. User có thể cancel, xem error/evidence, compare previous và export.
- [ ] **Step 2 — Run:** `npm run test:e2e -- tests/e2e/workflow.spec.ts`; expected FAIL trước screens mới. Playwright dùng local service/mock backend, không có real credentials; không viết snapshot tests chỉ kiểm markup.
- [ ] **Step 3 — Implement screens:** skill tree/static findings; suite CRUD + approval state/dev/holdout; providers nhiều masked profiles cùng provider, session-memory default, key persistence chỉ opt-in sau secure store implementation; route readiness; presets/limits/budget; progress/errors; report/evidence/diff/review/export; retention/purge. V1 chưa cần browser folder upload: localhost import qua operator-controlled server-side path với path validation và single-user authorization; UI giải thích path thuộc máy chạy service.
- [ ] **Step 4 — Verify:** e2e privacy/limits PASS; no key in localStorage/history/report/DOM echo; malicious HTML/SVG artifact không execute cùng origin; blocked cross-origin localhost mutations/read; disallowed import path không được disclose. 95% coverage policy hiển thị denominator; insufficient data/inconclusive không render success badge. Retention không purge active/referenced snapshots; disk quota dừng scheduling rõ, không xóa evidence đang được dùng.
- [ ] **Step 5 — Commit:** `git commit -m "feat: deliver local skill evaluation and comparison interface"`.

## Task C4 — Packaging, CI offline và acceptance toàn app

**Files:** create `.github/workflows/check.yml`, `docs/{installation,provider-setup,writing-test-cases,privacy,troubleshooting}.md`, `scripts/{start-local,verify-release}.mjs`; `tests/acceptance/mvp.test.ts`; update root README và package scripts; append measured results vào `research/experiments/` khi có.

**Interfaces:** `start-local` khởi động local service/UI và worker có explicit mode; `verify-release` xuất `AcceptanceRecord` với checks và pending/live evidence refs. Default CI không có provider secrets, modelGateway thật không được register trong unit/mock jobs; optional manual live job dùng secrets scope riêng và budget giới hạn.

- [ ] **Step 1 — Failing acceptance:** clean data dir cài/chạy mock demo không cần key; Docker unavailable vẫn import/lint/preview được và live blocked; restart không mất frozen report; unsupported model/route báo action rõ; live pending không bị release tool ghi complete. Thêm test same-key-name nhiều profiles và purge giữ đúng user data policy.
- [ ] **Step 2 — Run:** `npm run test:integration -- tests/acceptance/mvp.test.ts`; expected FAIL cho packaging/readiness behavior chưa có.
- [ ] **Step 3 — Implement:** CI typecheck/unit/integration/build và mock e2e; Docker tests job riêng; live smoke manual không auto-run PR. Setup docs Node/Docker/CLI versions/image digests, provider processing boundary, keys nhập trong app, test-writing examples có acceptance labels và reference controls. Không auto-download arbitrary skill dependencies lúc run; images/deps chuẩn bị trước.
- [ ] **Step 4 — Verify M2:** clean install theo lockfile; `npm run typecheck`, `npm run test:unit`, `npm run test:integration`, `npm run test:docker`, `npm run test:e2e`, `npm run build`; sau đó explicit live four-route smoke trong ngân sách riêng. Chạy ít nhất một suite owner-reviewed trên private skill tại máy họ, sanitize evidence; nếu chưa được cung cấp thì ghi domain acceptance pending, không lấy CSV toy làm proof of usefulness. Judge muốn làm release gate phải có calibration với 20–30 human-labeled items và confusion matrix; chưa có vẫn ship advisory.
- [ ] **Step 5 — Commit:** `git commit -m "chore: document and verify private skill evaluator MVP"`; báo checks đã chạy, pending checks và verified route matrix. Không tự deploy/public/publish hoặc gửi private reports ra ngoài.

## Handoff sau MVP

Chỉ ưu tiên tính năng mới từ failures/feedback thật: thêm domain cases, internal model endpoint, mock MCP/browser dependencies, CI regression, optional keychain/server secret persistence, rồi mới case generation hoặc production-session feedback import. Không chạy evaluator inline mọi lần agent làm việc; opt-in sampling/curation là project sau và cần policy riêng.
