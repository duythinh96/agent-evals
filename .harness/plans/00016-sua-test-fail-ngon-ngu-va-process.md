---
title: "Sửa test fail do ngôn ngữ prompt, check regex và process"
description: "Điều tra log run của file-finder: phần lớn fail không do skill mà do prompt sinh sai ngôn ngữ, regex không khớp nhiều dòng và Process tính bước tìm kiếm cho case chỉ cần hỏi lại."
state: direct
status: idle
modules: [server, evaluator, contracts, harness]
depends_on: []
---

# Sửa test fail do ngôn ngữ prompt, check regex và process

Người dùng báo (2026-12-02) test vẫn fail nhiều. Plan này ghi lại điều tra và sửa; nối tiếp [00009](00009-phan-tich-event-va-cham-diem.md), [00010](00010-sinh-prompt-theo-loai.md), [00014](00014-nang-cap-hien-thi-rate-limit-va-extension.md).

## Yêu cầu

Tìm nguyên nhân fail trong log các run gần đây và sửa phần nằm ở app/test, không sửa điểm cho hợp.

## Khảo sát

Run 30 trial (`82f8ee25`, rate 60s, thinking off, 0 lỗi hạ tầng): Trigger 100%, Success 0/10, Process 5%, tổng 33.9 F. Chỉ có 3 prompt khác nhau, mỗi prompt lặp 10 lần. Các nguyên nhân:

1. **Prompt sinh bằng tiếng Việt cho skill/case tiếng Nhật.** `prompt-guide.md` ghi "Prompts may be in English or Vietnamese". Model trả lời tiếng Việt nên check `output_matches` tiếng Nhật (`機関.*電路.*配管`, `船舶ファイル検索`) trượt dù hành vi đúng (hỏi lại loại sơ đồ).
2. **Regex không khớp nhiều dòng.** Chạy lại với prompt gốc tiếng Nhật, câu trả lời đúng vẫn trượt vì `new RegExp(pattern)` không có cờ `s`: các lựa chọn nằm trên nhiều dòng nên `.*` không đi qua xuống dòng. Pattern `^\s*1[.)]\s` của case khác cần cờ `m`.
3. **Process 0 cho case chỉ cần hỏi lại.** `suite-guide.md` cấm `expect.process`, nên `ambiguous-subject` bị chấm theo bước của SKILL.md (đọc `synonyms.md`, gọi tìm kiếm) trong khi hành vi đúng là không tìm kiếm.
4. **Lỗi 429 ở mức nghỉ 10s.** Run `b04ec068` (rate 10s): 9/30 trial `error` do 429 dù đã thử lại 5 lần; run `82f8ee25` (rate 60s): 0 lỗi. Với `local-proxy/gemini-flash-lite`, 10s chưa đủ.
5. **Hành vi model (không sửa):** một số trial `ambiguous-subject` gọi `bash` để dò `FILE_FINDER_PROXY_URL` (skill cần dịch vụ ngoài container) rồi kết thúc với câu trả lời rỗng. Đây là fail thật của model/skill, giữ nguyên là fail.

## Thiết kế & quyết định

- `prompt-guide.md`: prompt cùng ngôn ngữ với seed prompt.
- `suite-guide.md`: case chỉ hỏi lại/chuyển giao/từ chối khai `expect.process: { steps: [] }` (điểm Process thành N/A); `output_matches` viết theo ngôn ngữ của prompt.
- `success.ts`: `output_matches` chạy với cờ `ms`.
- Dữ liệu người dùng: `data/testsuites/file-finder-ambiguous-subject/index.json` thêm `expect.process: { steps: [] }`.
- Không đổi mặc định 10s do người dùng đã chốt; khuyến nghị dùng 30–60s với `gemini-flash-lite`.

## Steps

### Step 1: Sửa guide, regex, dữ liệu suite
- **Files:** `apps/server/src/prompts/{prompt,suite}-guide.md`, `packages/evaluator/src/success.ts`, `docs/contracts/test-suite-format.md`, `data/testsuites/file-finder-ambiguous-subject/index.json`.
- **Xong khi:** test mới đạt; run thật `ambiguous-subject` ra Success đạt, Process N/A.

## Tests

- `npm test` (thêm test cho guide, case `process: { steps: [] }`, regex nhiều dòng); run seed 2 trial qua proxy.

## Checklist implement

- [x] Step 1
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có.

## Kết quả kiểm tra của agent

- `npm run typecheck` sạch, `npm test` 177/177.
- Run thật (seed, rate 30s, thinking off, 2 trial `ambiguous-subject`): Success 2/2, Trigger 100, Process N/A, tổng 100 A. Trước khi sửa regex cùng prompt ra Success 0.
- Chưa xác minh: prompt sinh bằng Claude/Codex sau khi đổi guide có thực sự ra tiếng Nhật; hai suite còn lại (`content-question-handoff`, `small-talk-guard`) chưa chạy lại. Hai suite này là `near_miss`/`irrelevant` (`must_not`), nên Success/Process không vào điểm tổng.

## Feedback

## Checklist kiểm thử

- [ ] Sinh prompt mới cho `file-finder` và thấy prompt cùng ngôn ngữ với seed (Nhật).
- [ ] Chạy 1 lượt đủ 3 case ở mức nghỉ 30–60s: không còn Success 0 do ngôn ngữ, Process của `ambiguous-subject` là N/A.
