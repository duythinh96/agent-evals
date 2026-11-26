---
title: "Sinh prompt theo loại và trích bước từ SKILL.md"
description: "Dùng Claude/Codex sinh bộ prompt mới mỗi lần TEST theo loại và số lượng người dùng chọn; trích bước process từ SKILL.md thành JSON steps."
state: reviewable
status: idle
modules: [server, web]
depends_on: ["00007"]
---

# Sinh prompt theo loại và trích bước từ SKILL.md

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md).

## Yêu cầu

1. Với mỗi case được chọn và cấu hình `{ category → count }`, sinh prompt mới bằng agent CLI. Test suite chỉ là môi trường; prompt khác nhau mỗi lần chạy nhưng được lưu vào run để tái lập.
2. Trích bước process từ `SKILL.md` của mỗi skill thành JSON steps dùng cho tiêu chí Process.

## Khảo sát

- Codex hỗ trợ `--output-schema` + `-o` để lấy JSON cuối. Claude: yêu cầu JSON trong prompt và validate lại.

## Liên quan

- Adapter + JobManager ở [00007](00007-job-nen-va-tao-test-suite.md); schema `promptSet`, `PromptCategory` ở [00004](00004-hop-dong-du-lieu-va-cham-diem.md).

## Thiết kế & quyết định

- Đầu vào cho generator: `SKILL.md` (name, description, nội dung), `index.json` (prompt gốc, `promptGeneration`), danh sách tệp workspace (không gửi nội dung lớn), mô tả từng loại prompt, số lượng cần.
- Generator chạy read-only (Codex `-s read-only`, Claude `--permission-mode plan` hoặc không cấp tool ghi); chỉ trả JSON.
- Ràng buộc kiểm tra sau khi nhận: đủ số lượng mỗi loại, không trùng nhau (chuẩn hóa khoảng trắng/hoa thường), `paraphrase`/`noisy` không chứa tên skill, `explicit` bắt đầu bằng `/skill:<name>`, `near_miss`/`irrelevant` có `expectTrigger: must_not`. Thiếu → hỏi lại một lần, vẫn thiếu thì dùng phần hợp lệ và ghi cảnh báo.
- Tùy chọn “Dùng lại prompt set của run trước” và “Chỉ dùng prompt gốc” (không gọi generator) để so sánh công bằng giữa các phiên bản skill.
- Lưu bảng `prompt_sets` (runId, case, JSON prompt set).

### Trích bước từ SKILL.md

1. **Parse tất định** (`stepsParser.ts`): lấy danh sách đánh số hoặc heading dạng `Step N` / `Bước N` / `## Workflow`, nhận diện lệnh trong code block (`scripts/x.sh` → `bash` + regex), tệp được nhắc (`references/*.md` → `read`). Đủ khi có ≥ 2 bước và mỗi bước map được tới một tool; ngược lại sang bước 2.
2. **Agent CLI** (job kind `steps-extract`): đưa `SKILL.md` + cây tệp skill + JSON Schema `skillSteps` cho Claude/Codex (read-only), nhận JSON steps, validate.
3. Lưu `skill_steps` theo `skillHash`; skill đổi nội dung thì trích lại. Trang Skill hiển thị và cho sửa tay (`source: manual`).
4. Không trích được → Process là N/A cho skill đó, report ghi lý do.

## Steps

### Step 1: Generator

- **Files:** `apps/server/src/services/promptGenerator.ts`, `apps/server/src/prompts/prompt-guide.md`.
- **Xong khi:** Test với adapter giả: đủ/thiếu/trùng/vi phạm ràng buộc.

### Step 2: Tích hợp job

- **Files:** kind `prompt-gen` trong JobManager; được 00011 gọi trước khi chạy trial.
- **Xong khi:** Prompt set lưu đúng đường dẫn và hiển thị được.

### Step 3: Trích bước process

- **Files:** `apps/server/src/services/{stepsParser,stepsExtractor}.ts`, `apps/server/src/prompts/steps-guide.md`, route `GET/PUT /api/skills/:name/steps`, `POST /api/skills/:name/steps/extract`; `apps/web/src/pages/SkillDetail.tsx` mục Steps (xem, sửa, trích lại).
- **Xong khi:** Test parser với 3 SKILL.md mẫu (có danh sách bước, không có, chỉ có prose); test extractor với adapter giả.

### Step 4: Tài liệu

- **Files:** `docs/server/README.md` mục Sinh prompt và Trích bước; `docs/contracts/test-suite-format.md` mục `promptGeneration`.

## Tests

```sh
npm test -w apps/server
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Giữ đủ 10 loại prompt; đặt số lượng 0 để bỏ loại.

## Kết quả kiểm tra của agent

2026-11-26:

- Unit: parser (skill mẫu → bash/bash/write strict; ưu tiên heading Workflow; prose → null; "any order" → partial), cache theo hash, fallback agent, route steps (parser job, sửa tay có validate), generator (lọc `allowedCategories`, chế độ seed, loại bỏ/tự sửa explicit, hỏi lại lần 2, agent lỗi), schema adapter Claude/Codex, `normalizeRegexes`. Server 46 test pass.
- Live (`generation.live.test.ts`): Claude sinh 6 prompt đủ 6 loại (có tiếng Việt, không dấu, `edge_input` kèm ghi đè tệp); Codex trích 3 bước `validate.sh → summarize.mjs → write summary.md` strict.
- Lỗi phát hiện khi chạy live và đã sửa: Claude từ chối `$schema` draft 2020-12; Codex strict cần `additionalProperties: false` + mọi khóa required; Codex escape regex thừa (do ví dụ trong hướng dẫn) → sửa hướng dẫn + chuẩn hóa.
- Điều chỉnh: thêm `write|edit` (nhiều tool) cho matcher của evaluator; upload chỉ chạy parser, không tự gọi agent (tránh tốn token ngoài ý muốn); prompt set lưu trong bảng `runs`/`prompt_sets` ở 00011 thay vì tạo bảng ở plan này.

## Feedback

## Checklist kiểm thử

- [ ] Chọn 3 loại × 2 prompt → xem được 6 prompt sinh ra, đúng loại, trước khi trial chạy.
- [ ] Upload một skill có quy trình nhiều bước → trang Skill hiển thị danh sách bước trích ra, sửa được.
