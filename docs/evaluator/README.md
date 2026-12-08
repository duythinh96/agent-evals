---
type: reference
description: "Evaluator: đọc JSON event của Pi, nhận diện trigger, đo bước, chấm 5 tiêu chí."
---

# Evaluator

Code: `packages/evaluator/`. Hàm thuần, không I/O. Công thức chi tiết: [Chấm điểm](../contracts/scoring.md).

| Hàm | Việc |
| --- | --- |
| `parsePiEvents(jsonl)` | Đọc stream `pi -p --mode json` → `PiTrace` (skill khả dụng, tool call, usage, câu trả lời cuối, retry, compaction, lỗi provider) |
| `detectTrigger(trace, skill, prompt)` | Skill được nạp hay không, có dùng tiếp không, ở tool call thứ mấy |
| `scoreProcess(calls, spec)` | LCS (strict) hoặc tỉ lệ xuất hiện (partial), trừ bước cấm |
| `evaluateSuccess(checks, external, finalText)` | Gộp kết quả check từ runner với check trên câu trả lời cuối |
| `evaluateTrial(input)` | Ráp tất cả thành `TrialResult` |
| `scoreRun(trials)` / `scoreTrials` | Điểm 5 tiêu chí, điểm tổng, xếp loại, phân rã theo loại prompt và suite |
| `aggregateSkill(skill, runs, trials)` | Điểm gần nhất, điểm gộp mọi run, xu hướng |

## Quyết định

- Stream tách theo LF như chuẩn Pi (không dùng `readline`); dòng hỏng bị bỏ qua và ghi cảnh báo.
- Đường dẫn `SKILL.md` lấy từ `sections.skills` của system message trong log (Pi ≥ 1.6), dự phòng bằng hậu tố `/<skill>/SKILL.md`.
- `stopReason: "error"` của message assistant cuối → trial `error` (lỗi provider), bị loại khỏi trigger/process nhưng tính là không đạt success.
- Trigger qua `bash` chỉ tính khi lệnh đọc nhận đúng đường dẫn `SKILL.md`; timeout bị loại khỏi mẫu trigger như lỗi hạ tầng.
- Usage cộng dồn từ `message_end` của từng message assistant (Pi báo usage theo từng response).

## Giới hạn đã biết

- Model có thể làm đúng việc mà không đọc `SKILL.md` (tự biết cách làm): trigger tính là không nạp. Evaluator vẫn không đo baseline; mức "skill có giúp không" lấy từ nguồn Claude eval (chạy mỗi case có và không skill, cột `delta` trong bảng record chung, plan 00017).
- Check `judge` luôn N/A ở bản này.

## Kiểm thử

```sh
npm test -w packages/evaluator
```

`src/fixtures.ts` dựng JSONL giả theo đúng cấu trúc log thật của Pi 1.6.1; không commit log thật vì chứa đường dẫn và danh sách skill trên máy.
