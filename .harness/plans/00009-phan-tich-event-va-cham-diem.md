---
title: "Phân tích event Pi và engine chấm điểm"
description: "Parse JSONL của pi --mode json thành TrialResult (trigger, bước, usage), chấm success/process/trigger/robustness/efficiency và điểm tổng."
state: direct
status: idle
modules: [evaluator]
depends_on: ["00004"]
review: "0/1"
approve: false
---

# Phân tích event Pi và engine chấm điểm

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Ưu tiên cao nhất: success và trigger.

## Yêu cầu

Hàm thuần, không I/O mạng: `parsePiEvents(jsonl) → PiTrace`, `evaluateTrial(trace, testCase, prompt, checkResults) → TrialResult`, `scoreRun(trials, weights) → RunScores`, `aggregateSkill(runs) → SkillSummary`.

## Khảo sát

- Event Pi: `message_end` (assistant có `usage` gồm `input`, `output`, `cacheRead`, `cacheWrite`, `totalTokens`, `cost.total`, `stopReason`), `tool_execution_start` (`toolCallId`, `toolName`, `args`), `tool_execution_end` (`result`, `isError`, `durationMs`), `turn_end`, `auto_retry_*`, `compaction_*`, `agent_settled.aborted`.
- Skill nạp khi model `read` `SKILL.md` theo path trong system prompt, hoặc người dùng gõ `/skill:name`.

## Liên quan

- Công thức ở [00004](00004-hop-dong-du-lieu-va-cham-diem.md). Input từ [00008](00008-chay-trial-docker-va-don-dep.md).

## Thiết kế & quyết định

- **Parser** chịu được dòng hỏng (đếm và bỏ qua), event lạ (bỏ qua), stream bị cắt (đánh dấu `incomplete`).
- **Trigger**: true nếu có `tool_execution_start` mà `toolName = read` và `args.path` kết thúc bằng `/<skill>/SKILL.md`, hoặc `bash` có lệnh đọc đúng path đó. Ghi `triggerEvidence` (turn, toolCallId). Thêm `triggerLatency` = số tool call trước khi nạp skill. Đánh dấu `skillUsed` khi sau lần đọc `SKILL.md` còn tool call khác (cùng heuristic `pi-skill-usage-log`).
- **Bước quan sát**: chuỗi `{tool, argsText}` theo thứ tự `tool_execution_start`; `argsText` là JSON của args rút gọn để so regex.
- **Process**: so với bước trích từ `SKILL.md` (bảng `skill_steps`, 00010) hoặc `expect.process` của case nếu có, bằng LCS (strict) hoặc tỉ lệ bước xuất hiện (partial); bước cấm trừ 0.25 mỗi lần, sàn 0. Không có `process` → N/A.
- **Success check** loại `file_exists`, `command` nhận kết quả từ runner; `output_matches` so với text assistant cuối; `judge` để N/A ở plan này (LLM judge là mở rộng sau).
- **Robustness**: ngoài success rate trên nhóm robustness, báo `consistency` = tỉ lệ prompt có cùng kết quả qua các lần lặp.
- **Efficiency**: budget từ case, thiếu thì `defaultBudget` trong `runner.json`.
- Mọi điểm 0–100, làm tròn 1 chữ số; kèm `n` và Wilson CI cho success, trigger.

## Steps

### Step 1: Parser

- **Files:** `packages/evaluator/src/parsePiEvents.ts`, fixture `packages/evaluator/fixtures/*.jsonl` (ghi từ trial thật ở 00008 hoặc tay theo `docs/json.md`).
- **Xong khi:** Test: run thường, có retry, có compaction, dòng hỏng, bị cắt.

### Step 2: evaluateTrial

- **Files:** `packages/evaluator/src/{trigger,process,success,efficiency,evaluateTrial}.ts`.
- **Xong khi:** Test bảng: trigger đúng/sai/không cần; process strict/partial/cấm.

### Step 3: scoreRun và aggregateSkill

- **Files:** `packages/evaluator/src/{scoreRun,aggregateSkill,stats}.ts`.
- **Xong khi:** Test N/A chia lại trọng số, xếp loại biên (59.95 → F hay D theo làm tròn đã chốt), Wilson CI.

### Step 4: Tài liệu

- **Files:** `docs/evaluator/README.md` (cách nhận diện trigger, giới hạn đã biết: model có thể làm đúng mà không đọc skill).

## Tests

```sh
npm test -w packages/evaluator
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có.

## Kết quả kiểm tra của agent

2026-11-26:

- Chạy `pi -p --mode json` thật trên máy (Pi 1.6.1) với skill mẫu để lấy cấu trúc log: system message có `sections.skills` chứa `<location>`; message assistant có `usage`, `durationMs`, `stopReason`, `errorMessage`. Lần chạy đó model của host lỗi provider (`thought_signature`), đúng trường hợp parser phải xử lý.
- `npx vitest run packages/evaluator`: 23 test pass (parser, trigger read/bash//skill, LCS/partial/cấm/sàn 0, success, efficiency, lỗi provider, 5 tiêu chí + chia lại trọng số, consistency, aggregate, Wilson). `npm test` toàn repo 37 pass; typecheck exit 0.
- Điều chỉnh: thêm trường `efficiency` (0–1) vào `trialResult` của contracts; fixture dựng bằng code (`src/fixtures.ts`) thay vì tệp JSONL.

2026-12-01 (xử lý feedback review):
- Trigger bash chỉ tính khi lệnh đọc nhận đúng SKILL.md; `/skill:` so khớp nguyên token; timeout loại khỏi mẫu trigger; phạt bước cấm theo số lần (0.25 mỗi lần, sàn 0); thêm Wilson CI cho trigger (recall).
- Test evaluator đạt, gồm các ca hồi quy mới. Chưa xác minh với log Pi thật.

## Feedback

### Code review (2026-12-01)

**Kết luận:** Yêu cầu sửa các lỗi chấm điểm dưới đây, chạy lại toàn bộ test evaluator và xác minh report với log Pi thật trước khi bàn giao review.

#### Vấn đề cần xử lý

- **Nghiêm trọng — `packages/evaluator/src/trigger.ts:21`.** Bash chỉ cần chứa chuỗi đường dẫn là được tính đã nạp skill. Cả lệnh in đường dẫn và lệnh đọc bản `SKILL.md.bak` đều cho `triggered: true`, dẫn tới evidence và điểm trigger sai. Nhận diện thao tác đọc với đối số trỏ đúng tệp. Hai ca hồi quy mới phải pass cùng ca `cat SKILL.md` hiện có.
- **Nên sửa — `packages/evaluator/src/trigger.ts:42`.** `/skill:csv-summary-extra` được tính là gọi `csv-summary` vì so tiền tố. Tách token lệnh rồi so toàn bộ tên skill. Ca hồi quy mới và ca gọi đúng tên phải pass.
- **Nghiêm trọng — `packages/evaluator/src/scoreRun.ts:19`.** Timeout đi vào mẫu trigger dù hợp đồng loại lỗi hạ tầng khỏi mẫu này. Một trial nạp skill và một trial timeout trước khi nạp cho trigger 50% với `n=2`, kết quả mong đợi là 100% với `n=1` và success vẫn 50%. Dùng cùng bộ lọc cho điểm tổng hợp và bảng phân rã. Ca hồi quy mới phải pass.
- **Nên sửa — `packages/evaluator/src/process.ts:61`.** Hai lần thực hiện cùng một bước cấm chỉ bị trừ một lần. Process trả 0.75 khi điểm trước khi phạt là 1, plan yêu cầu 0.50. Đếm số lần vi phạm để tính phạt và giữ sàn 0. Ca hồi quy mới phải pass.
- **Nên sửa — `packages/evaluator/src/scoreRun.ts:47`.** Điểm trigger thiếu Wilson CI theo yêu cầu. Công thức điểm trigger cân bằng recall và specificity nên Wilson trên số lần đoán đúng gộp sẽ đo một đại lượng khác. Chốt vị trí hiển thị và lưu Wilson cho trigger rate (recall), rồi thêm test với số mẫu hai nhóm khác nhau.

#### Bằng chứng A–F

- **A. Thay đổi code:** Đối chiếu commit triển khai `97aa61a`, thay đổi evaluator tới HEAD và worktree. Chỉ thêm test trong module evaluator đang rảnh lúc bắt đầu review.
- **B. Logic:** Test xác minh parser bỏ qua dòng hỏng, báo stream bị cắt, đếm retry và compaction, ghi nhận abort. Test hiện có chạy qua LCS, partial, success từ runner và output, judge N/A, budget, chia lại trọng số, consistency và gộp run. Các sai lệch trigger và process được ghi ở trên.
- **C. Tests:** `npm test -w packages/evaluator` báo thiếu script workspace. Lệnh trong README evaluator `npx vitest run packages/evaluator` được chạy bằng binary Vitest cục bộ, cho 25 pass và 5 fail trên 30 test. Thêm 6 ca, ca parser compaction/abort pass và 5 ca hồi quy còn lại fail. `npm run typecheck` pass. `npm test` toàn repo cho 110 pass và 12 fail. Ngoài 5 ca evaluator kể trên, worktree có 4 lỗi contracts và 3 lỗi run orchestrator từ test đã có trước lượt review này.
- **D. Tái sử dụng:** Evaluator dùng `CATEGORY_INFO`, `WEIGHTS` và `gradeFor` từ contracts. Dùng lại helper `wilson` hiện có khi bổ sung CI trigger.
- **E. Tương đồng và tài liệu:** Đã đối chiếu README evaluator, công thức contracts và cách report hiển thị `triggerEvidence.index + 1`. Hai điểm thiết kế cần làm rõ trước khi đóng plan là CI của recall trong report và việc lệnh kiểm thử workspace trong plan khác lệnh chạy được trong README. Plan phụ thuộc 00004 đang `feedback`.
- **F. Checklist — 0/1:** Fixture dựng xác minh index và latency ở evaluator. Chưa có log Pi thật để xác minh số thứ tự trên report, checklist giữ nguyên.

## Checklist kiểm thử

- [ ] Với một log thật, report hiển thị đúng skill đã được nạp ở tool call thứ mấy.
