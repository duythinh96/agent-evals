# Foundation and Mock Execution — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Có local service chạy trọn luồng import → plan → mock trial → grader → report mà không gọi model.

**Architecture:** Contracts/core độc lập host; mọi external operation qua dependency injection. SQLite giữ frozen refs/state, artifacts giữ filesystem; mock adapter replay synthetic events, không tự tạo kết quả giả mang nhãn native.

**Tech Stack:** npm workspaces, TypeScript, Vitest, Fastify, SQLite; chưa cần Docker hoặc provider để nghiệm thu M0.

**Spec:** [Master plan](README.md), [contracts](../05-architecture/contracts.md), [protocol](../04-evaluation/protocol.md).

## Global Constraints

Kế thừa toàn bộ [Global Constraints/defaults của master](README.md). A1–A6 không cài CLI agents, không gửi inference, không cần keys. Mọi test dùng synthetic data và temp directory; giữ nguyên research examples như artifact nguồn tham khảo.

## Review Focus

- A1/A3: mutable suite/unknown schema → reject và freeze trước scheduling.
- A2: symlink/path escape/ancestor context → không nhập hoặc stage dữ liệu ngoài root.
- A4: crash giữa claim/write → atomic state và interrupted, không double-run.
- A5: missing output/unparseable score → fail/unscored đúng nguyên nhân, không pass mặc định.
- A6: cross-origin local requests → auth/Origin checks trước mọi workflow có side effect.

## Task A1 — Contracts, fixtures và workspace nền

**Files:** create `package.json`, `tsconfig.json`, `vitest.config.ts`; `packages/contracts/src/{suite,run,event,score,route,index}.ts`; `packages/contracts/test/suite.test.ts`; `tests/fixtures/csv-summary/`; `.gitignore`.

**Interfaces:** `parseSuite(input: unknown): SuiteVersion`; `parseRunManifest(input: unknown): RunManifest`. Export `Case`, `SkillVersion`, `TrialPlan`, `TrialResult`, `Score`, `NormalizedEvent`, `RunReport`, `ExecutionRoute`, `RuntimeContext`, `HostAdapter`, `SecretStore`, `ArtifactStore`, `RunRepository`. JSON schema/runtime validator và TS types phải cùng nguồn.

`Score.verdict = pass|fail|unscored|not_applicable`, `value: number|null`; `TrialResult` giữ execution status và semantic verdict riêng. `RuntimeContext` inject `clock`, `ids`, `artifactStore`, `runRepository`, `secretStore`, `modelGateway`, `hostAdapters` và `policy`; dùng typed ports cho dependencies thay vì global state. IDs/hashes là strings; timestamps UTC ISO; amount USD dùng integer micro-USD.

- [ ] **Step 1 — Tạo cấu hình TypeScript/test và failing schema test:** unknown schema version bị reject; duplicate case IDs bị reject; example suite parse được và `execution_status=not_run` không biến thành report đã chạy. Assertion cốt lõi: `expect(() => parseSuite({schema_version:'unknown'})).toThrow()`.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/contracts/test/suite.test.ts`; expected FAIL vì parser chưa có/không thỏa assertions, không vì missing test runner.
- [ ] **Step 3 — Implement contracts/parser:** version runtime đầu là `1`; importer riêng nhận proposal-v0.1 từ research và normalize, không chấp nhận arbitrary framework config. Copy synthetic fixtures vào test tree, thêm malicious path và unknown-event fixtures. `.gitignore` loại local data, profiles/secrets, actual run artifacts và build outputs.
- [ ] **Step 4 — Verify:** cùng test PASS và `npm run typecheck`; invalid numeric/negative limits không được parse. Root scripts `test:unit`/`test:integration` dùng Vitest projects và mặc định không include live tests.
- [ ] **Step 5 — Commit:** stage đúng files của A1; `git commit -m "feat: define evaluation contracts and offline fixtures"`.

## Task A2 — Skill import, immutable snapshot và projection

**Files:** create `packages/skills/src/{import,snapshot,projection,lint}.ts`; `packages/skills/test/import.test.ts`, `projection.test.ts`.

**Interfaces:** consumes `SkillVersion`, `Case`, `ArtifactStore`; produces `importSkill(sourceDir: string, ctx: RuntimeContext): Promise<SkillVersion>`, `projectTrial(skill: SkillVersion|null, caseDef: Case, ctx: RuntimeContext): Promise<Projection>`, `lintSkill(skill: SkillVersion, ctx: RuntimeContext): Promise<StaticFinding[]>`. `Projection` chứa staged input/skill manifests và digests, không chứa expected/grader files.

- [ ] **Step 1 — Failing tests:** symlink ngoài root, `../` fixture path, mutated source sau import, resources missing và no-skill projection. Assertions: snapshot hash không đổi sau sửa original; no-skill projection không có target skill; expected-file canary không có trong staged tree. Import limit mặc định 50 MiB tổng, 5 MiB/file, 5.000 files; vượt trả explicit validation finding, không truncate.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/skills/test`; expected FAIL vì chưa có boundary implementation.
- [ ] **Step 3 — Implement:** walk bounded, reject symlinks V1, safe-relative paths, copy vào immutable content store và hash tree canonical; lint name/description/resources/host fields. Không cài dependencies hoặc chạy scripts. Projection chỉ cho resources/input khai báo, không copy original repo root.
- [ ] **Step 4 — Verify:** tests PASS, bao gồm fixture có `evals/` và nested secret canary; unknown extension fields thành compatibility finding, không âm thầm rewrite skill.
- [ ] **Step 5 — Commit:** `git commit -m "feat: snapshot and project private skill inputs safely"`.

## Task A3 — Presets, frozen plan và paired schedule

**Files:** create `packages/core/src/{presets,planner,manifest}.ts`; `packages/core/test/planner.test.ts`.

**Interfaces:** consumes suite/skill/route/policy contracts; produces `buildPlan(input: PlanInput, ctx: RuntimeContext): RunManifest`. `PlanInput` gồm skill/suite refs, mode `quick|benchmark|custom`, selected case IDs, route IDs, candidate/previous versions, limits/rates và seed. Manifest lưu tất cả resolved values; không secret hoặc mutable-only file refs.

- [ ] **Step 1 — Failing tests:** quick 3 cases × candidate × R1 =3; benchmark 10×2×3=60; thêm previous =90; same seed cho same schedule; no-skill explicit wrapper không nhắc tên missing skill. Assertion: `expect(plan.trials).toHaveLength(60)`. Dry-run phải assert modelGateway request count =0.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/core/test/planner.test.ts`; expected FAIL.
- [ ] **Step 3 — Implement:** resolve cases/arms, paired interleaving, freeze digests/config; quick report capability `lift:false`; explicit comparison label diagnostic và native invoke wrapper chỉ arm có skill. Empty case/route set bị reject; benchmark thiếu baseline bị reject, custom single-arm không được claim lift.
- [ ] **Step 4 — Verify:** tests PASS; đổi suite/model sau plan không thay queued manifest; mismatch fixtures/graders không được silently compare. Selected 2-case quick dùng đúng 2, không tự generate case.
- [ ] **Step 5 — Commit:** `git commit -m "feat: plan bounded quick and paired benchmark runs"`.

## Task A4 — Storage, queue leases và state lifecycle

**Files:** create `packages/storage/src/{database,migrations,run-repository,artifact-store}.ts`; `packages/core/src/lifecycle.ts`; `packages/storage/test/recovery.test.ts`.

**Interfaces:** implement `RunRepository.create(manifest)`, `claimNext(workerId, leaseMs)`, `recordTrial(result)`, `interruptExpiredLeases(now)`, `getReportInputs(runId)`; `ArtifactStore.put(bytes, metadata)`/`get(artifactId)`; `transitionRun(state, event): RunState`. Exact input/output types export ở contracts A1; lease default 30s, heartbeat 10s và test inject clock.

- [ ] **Step 1 — Failing tests:** hai workers không claim cùng trial; expired execution lease → interrupted, không queued lại; events/score gắn đúng immutable manifest; crash khi persist result không tạo completed-run thiếu result; cancelled/unscored không tính pass. Với `claimedIds` của hai claim đồng thời, assertion `expect(new Set(claimedIds).size).toBe(claimedIds.length)` và một-trial fixture phải có đúng một non-null claim.
- [ ] **Step 2 — Run:** `npm run test:integration -- packages/storage/test/recovery.test.ts`; expected FAIL trên SQLite temp DB.
- [ ] **Step 3 — Implement:** migrations transaction, compare-and-swap claim, idempotent writes theo trial/event IDs, digest artifact store, append-only human reviews. Chọn SQLite binding hỗ trợ Node LTS đã pin; không bật arbitrary native extensions.
- [ ] **Step 4 — Verify:** tests PASS sau reopen DB; partial artifact staging không published; DB và report không chứa test secret marker. Duplicate completion event không nhân đôi denominator hoặc usage.
- [ ] **Step 5 — Commit:** `git commit -m "feat: persist runs and recover interrupted trials"`.

## Task A5 — Built-in graders và canonical report

**Files:** create `packages/graders/src/{deterministic,activation,process}.ts`; `packages/reports/src/{aggregate,render}.ts`; tests `packages/graders/test/controls.test.ts`, `packages/reports/test/aggregate.test.ts`.

**Interfaces:** `gradeTrial(input: GradeInput, ctx: RuntimeContext): Promise<Score[]>`; `aggregateRun(manifest: RunManifest, results: TrialResult[]): RunReport`; `renderReport(report: RunReport, format: 'json'|'markdown'|'html'): string`. `GradeInput` gồm case, immutable artifacts/events, execution status và grader refs; expected data chỉ đến trusted grader. Built-ins V1: json_fields_equal, file_absent, activation_matches_policy, policy_no_critical_violation, required/forbidden tool/file observations.

- [ ] **Step 1 — Failing controls:** correct CSV output pass; wrong integer/extra field/missing file fail; malformed trusted grader response unscored; absent activation evidence unknown, no-skill activation N/A; policy violation không được outcome score bù. Mixed result fixture 2 pass, 1 fail, 1 infra, 1 unscored → scored N=3, success=2/3, coverage=3/5.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/graders/test packages/reports/test`; expected FAIL.
- [ ] **Step 3 — Implement:** grader registry chỉ operator-controlled built-ins, safe artifact parsing; score refs kiểm tồn tại; aggregate outcome/coverage/lift capability riêng; render escape active content. A5 chỉ observed paired delta, C2 bổ sung CI/review/export completeness.
- [ ] **Step 4 — Verify:** controls PASS; no-skill absent target không thành activation fail; `renderReport` không tự tính metrics khác aggregate; report source rõ `executionBackend:'mock'` nếu fixture được replay.
- [ ] **Step 5 — Commit:** `git commit -m "feat: grade observable outcomes and render canonical reports"`.

## Task A6 — Mock end-to-end local service

**Files:** create `packages/adapters/src/mock.ts`, `apps/service/src/{app,auth,workflows,main}.ts`; `packages/core/src/execute-run.ts`; `apps/service/test/mock-run.test.ts`; `scripts/check-offline.mjs`; update root scripts.

**Interfaces:** `createApp(ctx: RuntimeContext): FastifyInstance`; workflow facade `importSkill`, `saveSuite`, `previewRun`, `startRun`, `cancelRun`, `getRun`, `reviewScore`; `executeRun(runId: string, ctx: RuntimeContext): Promise<RunReport>`. `HostAdapter` contract: `capabilities()`, `preflight(route, policy)`, `prepare(trial, ctx)`, `run(prepared, signal): AsyncIterable<NormalizedEvent>`, `collect(prepared): Promise<TrialResult>`, `dispose(prepared)`; exact shared types ở A1, không dùng overloaded signature khác giữa hosts.

- [ ] **Step 1 — Failing integration:** authenticated import→preview→mock run→report; unauthenticated/cross-origin request bị chặn; egress spy thấy 0 remote requests; cancel và restart trả đúng states. Mock output biết trước có pass/fail/unknown và không được hiển thị native verified.
- [ ] **Step 2 — Run:** `npm run test:integration -- apps/service/test/mock-run.test.ts`; expected FAIL.
- [ ] **Step 3 — Implement:** loopback-only service, per-launch session/token, Origin/Host validation, bounded bodies; workflow facade phân biệt preview/start; same core execute path cho mock/native adapters, mock chỉ thay host I/O. HTTP transport không nhận arbitrary shell/grader/provider URL từ skill; map facade sang validated routes cùng shared schemas.
- [ ] **Step 4 — Verify M0:** `npm run typecheck`, `npm run test:unit`, `npm run test:integration`, `npm run build`; offline script chặn HTTP/DNS ngoài loopback và report model calls=0. Demo 5 cases×2 arms×3=30 mock trials với fixture outputs, labels mock rõ ràng.
- [ ] **Step 5 — Commit:** `git commit -m "feat: expose offline evaluation workflows through local service"`; cập nhật setup docs với M0 đã kiểm chứng và B/C còn pending.
