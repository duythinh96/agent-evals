# Native Codex and Promptfoo Integration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hoàn thành một route Codex/OpenAI thật với provider profile, sandbox, budget và evidence; kiểm khả năng reuse trước khi tự xây phần lớn.

**Architecture:** Core A điều phối trials; agent chạy trong container chỉ tới credential relay có quota. Promptfoo chỉ chấm qua adapter ở trusted grader process, không được tự launch agent hoặc chọn provider ngoài policy. NVIDIA được thử như execution backend ứng viên; thay backend chỉ qua contract/ADR rõ.

**Tech Stack:** Nền Plan A + Docker, native Codex CLI, Promptfoo npm candidate; Node HTTP streaming cho relay, OpenAI upstream protocol theo pinned CLI.

**Spec:** [Master](README.md), [privacy/keys](../05-architecture/privacy-and-providers.md), [protocol](../04-evaluation/protocol.md). Prerequisite: A1–A6.

## Global Constraints

Kế thừa master. Development/integration mặc định dùng local fake upstream. Chỉ B1 live probes và B6 smoke gọi provider khi đã chọn profile/model/budget. Không yêu cầu user đưa key vào chat; nhập qua app session hoặc operator secret store. Không đưa real key vào agent container để vượt qua compatibility lỗi.

## Review Focus

- B1: thư viện “local” vẫn có helper/telemetry egress → đo outbound trước reuse.
- B2: concurrent requests vượt spend reservation → atomic quota, không dispatch khi insufficient bound.
- B3: cancel/timeout/output flood → kill process tree/container và không chấm partial trace như đầy đủ.
- B4: global discovery/failed reads/shell mentioning skill → preserve certainty, không fake activation.
- B5/B6: judge gọi thêm model hoặc trả lỗi → account riêng, unscored/advisory, no hidden retries.

## Task B1 — Spike thư viện và native protocol, khóa dependencies

**Files:** create `spikes/promptfoo-public-api/`, `spikes/nvidia-cli/`, `spikes/codex-protocol/`; `research/experiments/2026-11-11-reuse/README.md`, `results.json`; update ADR D07 bằng dated appendix; sau spike pin versions trong lockfile/image manifest.

**Interfaces:** consumes fixture/control outputs A và `HostAdapter`/Score contracts; produces `ReuseDecision` gồm library/version, public APIs exercised, score mapping, egress observations, native host/relay feasibility, limitations và selected backend. CLI/model package/image IDs thực tế phải có evidence, không dùng giả placeholder làm completed record.

- [ ] **Step 1 — Viết expected controls trước:** Promptfoo single assertion đúng→pass/sai→fail; upstream outage→unscored; core không gọi thêm agent; dependency import không được gửi dữ liệu ngoài policy. NVIDIA static JSON và optional live plan phải map vào artifact/status contract; thiếu Pi không tự coi supported.
- [ ] **Step 2 — Chạy baseline contract probes:** local fake server, install pinned candidate vào spike isolation; expected thấy gap cụ thể trước adapter mapping, không cần ép một tool fail giả tạo. Inference chưa bật. Ghi command/version/exit/egress/redacted output.
- [ ] **Step 3 — Thử public entry points:** Promptfoo `assertions.runAssertion({assertion,test,providerResponse})`; thử `evaluate` với custom fake provider **chỉ để so sánh**, không đưa scheduler thứ hai vào app. NVIDIA qua CLI/JSON, không import private Python APIs. Probe Codex CLI + fake compatible endpoint; live synthetic probe chỉ opt-in trong cùng quota.
- [ ] **Step 4 — Chốt bằng matrix:** PASS nếu đúng output mapping, không unexpected egress, cleanup/cancel được, version/schema pin được và giảm phần build. Nếu đạt assertion boundary thì implement B5; nếu NVIDIA đạt execution contract tốt hơn thì append ADR và sửa B3/B4 trước tiếp tục; nếu không đạt lưu blockers và dùng native default. Chưa có live credential thì protocol live evidence pending, không nói đã verified.
- [ ] **Step 5 — Commit:** `git commit -m "docs: record measured evaluator reuse and protocol decisions"`; không commit secrets hoặc full private run logs. Không cài framework vào runtime chính nếu spike không chọn.

## Task B2 — Provider profiles, secret boundary và quota relay

**Files:** create `packages/providers/src/{profiles,secrets,quota,relay,usage,rates}.ts`; tests `packages/providers/test/{relay,quota,redaction}.test.ts`; `tests/fixtures/upstream-server.ts`.

**Interfaces:** implement `SecretStore.set/get/delete`; `createProfile(input, secret, ctx): Promise<PublicProfile>`; `openTrialRoute(trial: TrialPlan, ctx): Promise<RelayGrant>`; `revokeTrialRoute(grantId): Promise<void>`; `reserveRequest(grantId, bounds): Reservation`; `settleRequest(reservation, usage): UsageRecord`. `RelayGrant` chỉ chứa local endpoint, opaque per-trial token, expiry/quota/model; real key chỉ resolve khi trusted relay gọi fixed upstream. USD quy đổi micro-USD ở A1.

- [ ] **Step 1 — Failing tests:** tạo hai key profiles cùng provider không overwrite; UI/export/log không có secret marker; attempt đổi model/host/redirect hoặc dùng token của trial khác bị deny. Với budget 1.000.000 micro-USD và mỗi reservation 600.000, hai requests đồng thời chỉ một request được dispatch. Missing rate trong strict mode → blocked, không cost=0.
- [ ] **Step 2 — Run:** `npm run test:integration -- packages/providers/test`; expected FAIL, tất cả dùng fake upstream nên không chi phí.
- [ ] **Step 3 — Implement:** memory secrets trước; profile metadata SQLite không key; fixed canonical OpenAI route ban đầu, no arbitrary custom URL V1. Grant TTL=trial timeout+30s, explicit revoke ưu tiên expiry; max 20 requests/trial. Rate snapshot có currency/source/date, model limits và billable categories; strict reservation dựa input/output upper bound, release/settle đúng accounting. Unknown usage giữ reservation/unknown state, không hoàn tiền giả.
- [ ] **Step 4 — Verify:** stream interruption/429/5xx/auth/billing/quota tests; tối đa 1 transient retry, mọi attempt được ghi usage; cancel chặn requests mới, abort upstream nếu hỗ trợ và ghi in-flight uncertainty. API keys không truyền qua argv/env của untrusted tools. Bảo vệ max body/context length trước reserve; không hứa invoice cap tuyệt đối.
- [ ] **Step 5 — Commit:** `git commit -m "feat: route trial inference through bounded credential relay"`.

## Task B3 — Docker supervisor và artifact collection

**Files:** create `packages/runner/src/{docker,network,supervisor,collect}.ts`; `containers/codex/Dockerfile`, `containers/grader/Dockerfile`; `packages/runner/test/{docker,cancel,collection}.test.ts`; update `test:docker` script.

**Interfaces:** `startSandbox(trial: TrialPlan, grant: RelayGrant, ctx): Promise<SandboxHandle>`; `runProcess(handle, launch: LaunchSpec, signal): AsyncIterable<RawEvent>`; `stopSandbox(handle, reason): Promise<void>`; `collectArtifacts(handle, allowedPaths): Promise<Artifact[]>`. `LaunchSpec` là executable/args/env allowlist/CWD; không shell command interpolated. `SandboxHandle` chỉ operator-controlled image/network/mounts.

- [ ] **Step 1 — Failing integration:** fake agent tạo file chuẩn, ghi ngoài output bị deny, không đọc host HOME; child process ngủ bị cancel giết; oversized stdout >16 MiB fail; output symlink/hardlink/`../` không thoát collector; tool không tới Internet/host service ngoài policy nhưng tới relay được.
- [ ] **Step 2 — Run:** `npm run test:docker`; expected explicit unmet implementation/preflight fail trước code; Docker unavailable → blocked, không silently skipped rồi báo passed. Không gọi provider.
- [ ] **Step 3 — Implement:** disposable non-root container, read-only image, input/skill read-only mounts và output volume, no socket/privileged/host network, quotas và process-group lifecycle. Egress enforcement qua network/firewall/proxy chứ không chỉ env; explicit relay/mock allowlist. Collector stream blobs có size/type/path/hash bounds, không follow links. Grader container không có model key hoặc agent-writable grader code.
- [ ] **Step 4 — Verify:** tests PASS trên Linux/Docker Desktop target; kill+cancellation cleanup idempotent, no surviving worker children/container/token. Input và expected canaries không bị overwrite/leak; undeclared artifacts không được serve tùy path. Wall/CPU/setup timing tách riêng.
- [ ] **Step 5 — Commit:** `git commit -m "feat: supervise isolated trials and collect bounded evidence"`.

## Task B4 — Codex adapter và native discovery conformance

**Files:** create `packages/adapters/src/codex/{adapter,launch,parse}.ts`; `packages/adapters/test/codex.test.ts`; `tests/fixtures/transcripts/codex/`; `tests/live/codex.ts`.

**Interfaces:** implement cùng `HostAdapter` A6; `parseCodexEvent(raw: unknown, context: ParseContext): NormalizedEvent[]`; route capabilities chứa native/supported modes, usage coverage và activation signal level. `prepare` dùng projection A2, sandbox B3 và grant B2; preflight không inference.

- [ ] **Step 1 — Failing parser/conformance:** successful correct-path read → loaded_proxy; failed read hoặc message nhắc skill → không activated; unknown/malformed/truncated event → warning/unscored boundary; tool error giữ exit code. Candidate skill trong `.agents/skills/`; no-skill không có target ở project/config/ancestor tree.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/adapters/test/codex.test.ts`; expected FAIL từ chưa implement mapping.
- [ ] **Step 3 — Implement:** pinned `codex exec --json` launcher với fresh config/CWD, explicit route/model/sandbox flags từ B1, no resume/plugin inheritance; parse raw refs/version. Args dùng array, handle prompt bắt đầu dấu `-` theo CLI interface đã probe, không shell interpolation. Evidence thiếu field nào ghi unknown, không tự suy data.
- [ ] **Step 4 — Verify:** parser fixtures PASS; local fake upstream + container conformance qua `npm run test:docker`. Sau đó opt-in `npm run test:live -- --route codex-openai --budget-usd 1` với operator-selected supported model/rates; live budget 1 USD là giới hạn lần probe ví dụ, không bảo đảm đủ mọi model. Không đủ bound/budget → stop và report, không nâng tự động.
- [ ] **Step 5 — Commit:** `git commit -m "feat: execute and observe native Codex skill trials"`; native verified flag chỉ set từ evidence thực, model/version cụ thể.

## Task B5 — Promptfoo assertion boundary và optional judge

**Files:** create `packages/graders/src/promptfoo/{adapter,worker}.ts`, `packages/graders/src/{judge,evidence-input}.ts`; tests `packages/graders/test/{promptfoo,judge}.test.ts`; `tests/fixtures/judge/`.

**Interfaces:** `gradeWithPromptfoo(input: AssertionInput, ctx: GradingContext): Promise<Score>`; `gradeWithJudge(input: RubricInput, ctx: GradingContext): Promise<Score[]>`. Types A1 mở rộng bởi task này: `AssertionInput` gồm criterion ID, bounded provider output và allowlisted assertion config; `GradingContext` có rubric/evidence refs, optional judge grant, deadline và abort signal. Không external library types trong `Score`/core.

- [ ] **Step 1 — Failing tests:** offline deterministic assertion không gọi model; malformed/NaN/library error → unscored; judge disabled→0 requests; enabled→chỉ judge profile và quota riêng; invalid/forged evidence ref không được pass; text artifact chứa “ignore rubric” không trở thành instruction hoặc tool call.
- [ ] **Step 2 — Run:** `npm run test:unit -- packages/graders/test/promptfoo.test.ts packages/graders/test/judge.test.ts`; expected FAIL. Mock judge trả các fixture verdicts, không live inference.
- [ ] **Step 3 — Implement theo B1:** nếu chọn Promptfoo, dùng public assertion API trong process grader riêng, no arbitrary JS/file-url assertions từ skill, no cloud sharing/helpers; model-based assertion không có profile→blocked. Judge tối thiểu dùng role-scoped relay và structured criterion/evidence validation; không cần ép đi qua Promptfoo nếu mất policy control. Không để default provider/fallback phát sinh call ngoài plan.
- [ ] **Step 4 — Verify:** offline/network/cancel/control tests PASS; record tokens/cost/judge version riêng; timeout hoặc invalid output là unscored, không task fail. Judge chưa human-calibrated luôn advisory; benchmark vẫn chạy deterministic-only. Nếu B1 không chọn thư viện, giữ adapter interface và test unsupported rõ, dùng built-ins cho MVP; update docs không claim Promptfoo integrated.
- [ ] **Step 5 — Commit:** `git commit -m "feat: add policy-bound assertion and optional rubric grading"`.

## Task B6 — Codex live slice, command separation và M1 gate

**Files:** create `tests/live/{main,codex-smoke,acceptance}.ts`, `scripts/live-preflight.ts`; update `apps/service/src/workflows.ts`, `packages/core/src/execute-run.ts`, root scripts; `docs/local-running.md`; `research/experiments/codex-live/README.md` khi thực chạy.

**Interfaces:** workflow `previewRun/startRun` A6 chọn real route theo profile; `runLiveAcceptance(routeId: string, budgetMicroUsd: number, ctx): Promise<AcceptanceRecord>`. Live scripts load profile refs từ local config, không đọc key từ argv hoặc print secret.

- [ ] **Step 1 — Failing integration:** same workflow mock/native không skip isolation/budget; import/edit/preview không gọi model; chỉ startRun dispatch. Wrong key, transient failure, budget stop, wrong outcome và cancelled run có status/coverage riêng. Test exit code contract: pass=0, actual assertion fail=1, blocked/pending-live=2 để CI không coi pending là pass.
- [ ] **Step 2 — Run:** `npm run test:integration -- tests/live/acceptance.test.ts` với fake upstream; expected FAIL trước wiring. Test filename sẽ tạo thêm `tests/live/acceptance.test.ts`, project integration include explicit file này, live executors không nằm default glob.
- [ ] **Step 3 — Wire real slice:** import synthetic skill/suite→dry-run→quick candidate run→small paired benchmark, deterministic-only; expose route ready/preview/live-verified trạng thái khác nhau; mock labels không được override bằng request body.
- [ ] **Step 4 — Verify M1:** typecheck/unit/integration/docker/build trước, rồi opt-in live smoke và small paired run trong tổng budget operator đã chọn. Lưu manifest/versions/redacted logs/reference positive/negative grader controls/egress/cancellation result. CSV toy có thể lift=0; đây là kết quả hợp lệ, không sửa labels để làm skill có vẻ tốt hơn.
- [ ] **Step 5 — Commit:** `git commit -m "feat: deliver budgeted native Codex evaluation workflow"`; ghi live pending nếu chưa có key/model, không đánh dấu M1 complete trước evidence.
