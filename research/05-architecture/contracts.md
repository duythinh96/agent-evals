# Data và adapter contracts đề xuất

Các tên ở đây là thiết kế của app, chưa phải API/code được triển khai. Suite dùng machine-readable JSON và version schema; YAML có thể là authoring surface sau này nhưng phải normalize/validate trước execution.

## Entities

| Entity | Trường chính | Invariant |
| --- | --- | --- |
| Project | id, name, data_policy, storage_root_ref | Data root không do skill chọn |
| SkillVersion | id, tree_digest, file_manifest, metadata, compatibility_findings | Immutable; đầy đủ resources |
| SuiteVersion | id, suite_digest, cases, grader/rubric digests, projection, split | Không mutate trong run |
| Case | id, mode, prompt, fixtures, expected_activation, assertions, dependencies, limits, tags | Ground truth nằm ngoài agent projection |
| ProviderProfile | id, protocol, endpoint, secret_ref, models/capabilities, policy | Không serialize key |
| ExecutionRoute | host/version, adapter_version, model/provider profile ref, parameters, image_digest | Route validated trước run |
| Run | id, manifest_digest, suite/skill refs, arms, schedule, policy, budget, status | Một frozen plan |
| Trial | id, run/case/arm/route/repetition, workspace_digest, state, retry_of | Session/workspace mới |
| Event | trial_id, seq, timestamp, type, payload, raw_ref, observation_level | Preserve unknown event types |
| Artifact | id, trial, relative_path, size, content_hash, mime, classification | Chặn path traversal và active content |
| Score | criterion/grader version, verdict, value, evidence_refs, rationale, provenance | value nullable; unknown không thành 0/1 |
| Review | original_score_ref, reviewer, verdict, reason, time | Append-only annotation |

SQLite lưu entities/indices/state; file store lưu blobs và append-only event JSONL. Artifacts giữ content hash; directory không chỉ dựa vào một mutable path. Secrets ở store riêng. Dùng transaction để claim job/lease và resume; không replay side-effect trial chỉ vì service restart mà không ghi trạng thái interrupted.

## Adapter interface cần có

`capabilities()` → native host name/version, supported modes, usage fields, activation signal strength, tool event coverage, endpoint/auth support.

`preflight(route, policy)` → readiness, missing dependencies, supported/unsupported constraints. Phân biệt offline readiness và paid inference connectivity.

`prepareTrial(plan)` → isolated discovery/config, staged tree manifest, launch arguments và env allowlist không chứa real key.

`execute()` → structured event stream và process status; `cancel()` → terminate process group/container, revoke relay token, await exit; `collect()` → safe artifact manifest và usage.

`normalize(raw)` → common event với raw ref; không mất failed tool events hoặc tự suy usage/activation khi thiếu. Parser version là một phần provenance. Unknown raw event được preserve và tăng evidence warning.

Backend NVIDIA/Promptfoo nếu tích hợp phải xuất cùng normalized contract hoặc importer ghi rõ fields N/A. Không buộc sửa verdicts để các backend nhìn giống nhau.

## Event vocabulary tối thiểu

`trial.started`, `message`, `skill.catalog_observed`, `skill.invoked`, `skill.loaded_proxy`, `tool.started`, `tool.completed`, `file.observed`, `policy.blocked`, `usage.observed`, `trial.completed`, `trial.failed`, `adapter.unknown_event`.

Không phải host nào cũng emit mọi loại. Event evidence gồm `observation_level = native | inferred_from_read | external_monitor | unknown`, `source_event_ref`, target path/digest. Một bash command chứa chữ SKILL.md chưa đủ là successful read; phải parse outcome/path hoặc ghi unknown.

## State machines

Run lifecycle: `draft → validated → queued → running → grading → completed`; nhánh `blocked`, `cancelled`, `interrupted`, `failed` ghi nguyên nhân. `completed` chỉ nói xử lý xong, không đồng nghĩa suite pass.

Trial lifecycle: `scheduled → provisioning → executing → collecting → grading → finished`; nhánh cancellation/infra interruption độc lập với semantic verdict. Verdict: `pass | fail | unscored | not_applicable`; outcome reason phân loại task/policy/limit/infra theo protocol.

Report conclusion: `pass`, `fail`, `inconclusive`, `blocked`. Một run completed với grader hỏng có thể inconclusive, không hiển thị badge pass vì process exit 0.

## Report và comparison contract

Có `methodology_version`, skill/suite digests, route/env/config, mode, arm/repetition counts, coverage/errors, criterion results, metrics units/denominators, uncertainty method/seed, budget/usage, violations, limitation và clickable evidence refs. JSON là nguồn canonical; Markdown/HTML/UI render cùng dữ liệu.

Comparison chỉ cho suite/grader/fixture tương đương. Nếu khác, report nêu mismatches và không tự tính lift như matched experiment. Previous-version skill được đổi, suite không được đổi theo nó.

## App health checks tối thiểu

Không cần test trivial UI text; cần contract controls có giá trị: adapter parse fixtures, baseline isolation, stale lease/restart, cancellation process tree, event truncation, wrong/missing key, fixed provider route, budget exhaustion, path escape, forged artifact, grader positive/negative controls và redaction. Từng host có recorded synthetic transcript để test parser, cộng live smoke cho native discovery.
