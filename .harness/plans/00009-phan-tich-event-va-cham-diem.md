---
title: "Phân tích event Pi và engine chấm điểm"
description: "Parse JSONL của pi --mode json thành TrialResult (trigger, bước, usage), chấm success/process/trigger/robustness/efficiency và điểm tổng."
state: reviewable
status: idle
modules: [evaluator]
depends_on: ["00004"]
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

## Feedback

## Checklist kiểm thử

- [ ] Với một log thật, report hiển thị đúng skill đã được nạp ở tool call thứ mấy.
