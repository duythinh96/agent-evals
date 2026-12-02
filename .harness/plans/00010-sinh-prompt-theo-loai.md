---
title: "Sinh prompt theo loại và trích bước từ SKILL.md"
description: "Dùng Claude/Codex sinh bộ prompt mới mỗi lần TEST theo loại và số lượng người dùng chọn; trích bước process từ SKILL.md thành JSON steps."
state: direct
status: idle
modules: [server, web]
depends_on: ["00007"]
review: "0/2"
approve: false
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

- Nhóm C (2026-12-01): `npx vitest run apps/server/src/services/promptGenerator apps/server/src/services/steps` đạt 16/16. Sửa: (1) `/skill:` kiểm đúng định danh đến ranh giới khoảng trắng, `/skill:<tên khác>` được thay bằng đúng tiền tố và giữ nội dung yêu cầu; (2) lần gọi bổ sung lỗi quota giữ prompt đã có và ghi cảnh báo "Thiếu N prompt loại …", vẫn ném lỗi khi abort hoặc chưa có prompt nào; (3) `stepsParser` hỗ trợ heading `Step N` / `Bước N` kèm lệnh trong code fence.
- Chưa làm (thuộc nhóm D, runOrchestrator/RunProgress): mục 4 (tái sử dụng bộ prompt đã lưu, hiển thị prompt trước khi chạy) và mục 5 (kind `prompt-gen`).

2026-11-26:

- Unit: parser (skill mẫu → bash/bash/write strict; ưu tiên heading Workflow; prose → null; "any order" → partial), cache theo hash, fallback agent, route steps (parser job, sửa tay có validate), generator (lọc `allowedCategories`, chế độ seed, loại bỏ/tự sửa explicit, hỏi lại lần 2, agent lỗi), schema adapter Claude/Codex, `normalizeRegexes`. Server 46 test pass.
- Live (`generation.live.test.ts`): Claude sinh 6 prompt đủ 6 loại (có tiếng Việt, không dấu, `edge_input` kèm ghi đè tệp); Codex trích 3 bước `validate.sh → summarize.mjs → write summary.md` strict.
- Lỗi phát hiện khi chạy live và đã sửa: Claude từ chối `$schema` draft 2020-12; Codex strict cần `additionalProperties: false` + mọi khóa required; Codex escape regex thừa (do ví dụ trong hướng dẫn) → sửa hướng dẫn + chuẩn hóa.
- Điều chỉnh: thêm `write|edit` (nhiều tool) cho matcher của evaluator; upload chỉ chạy parser, không tự gọi agent (tránh tốn token ngoài ý muốn); prompt set lưu trong bảng `runs`/`prompt_sets` ở 00011 thay vì tạo bảng ở plan này.

## Feedback

### Code review (2026-12-01)

Kết luận: cần xử lý các lỗi dưới đây và chạy lại test trước khi bàn giao review.

#### Vấn đề trong phạm vi plan

1. **Nghiêm trọng** — `apps/server/src/services/promptGenerator.ts:131`. Kiểm tra tiền tố chấp nhận `/skill:csv-summary-other` cho skill `csv-summary`, khiến trial explicit nhắm nhầm skill. Kiểm tra toàn bộ định danh đến ranh giới khoảng trắng và chỉ chuẩn hóa khi vẫn bảo toàn được nội dung yêu cầu.
2. **Nghiêm trọng** — `apps/server/src/services/promptGenerator.ts:119`. Khi lần đầu có prompt hợp lệ nhưng lần gọi bổ sung lỗi quota, generator ném lỗi và mất phần kết quả hợp lệ. Giữ prompt đã nhận, ghi cảnh báo thiếu loại và số lượng, đồng thời giữ nguyên luồng hủy khi có tín hiệu abort.
3. **Nghiêm trọng** — `apps/server/src/services/stepsParser.ts:15`. Parser bỏ qua nội dung code fence và chỉ thu mục đánh số. Skill có heading `Step N` với lệnh trong code block trả về `null`, nên trang Skill không có bước tự động sau upload và run seed có thể chấm Process N/A. Hỗ trợ heading `Step N` / `Bước N` và gắn lệnh fenced vào bước tương ứng.
4. **Nghiêm trọng** — `apps/server/src/services/runOrchestrator.ts:155`, `apps/web/src/components/RunProgress.tsx:62`. Run luôn gọi generator hoặc seed, chưa có tùy chọn chọn và dùng lại bộ prompt đã lưu. Prompt trong trang tiến độ chỉ xuất hiện theo trial đã có kết quả, còn preview log cắt ở 120 ký tự. Thêm lựa chọn run nguồn và hiển thị chính bộ prompt đã lưu trước khi bắt đầu trial. Kiểm thử run tái sử dụng giữ nguyên nội dung và không gọi CLI.
5. **Nên sửa** — `apps/server/src/jobs/jobManager.ts:26`, `apps/server/src/services/runOrchestrator.ts:155`. Kind `prompt-gen` được khai báo nhưng sinh prompt chạy trực tiếp trong job run. Đồng bộ với plan bằng cách triển khai luồng job đã cam kết hoặc chốt luồng chạy trong job run và bỏ khai báo thừa.

#### Bằng chứng A–F

- **A. Phạm vi và lỗi biên.** Đối chiếu commit `f23926e`, tích hợp ở `8aa9421` và working tree. Chỉ bổ sung test, giữ nguyên code sản phẩm.
- **B. Logic.** Generator lọc theo `allowedCategories`, loại trùng sau chuẩn hóa và gán `must_not` cho `near_miss`/`irrelevant`. Run lưu prompt set trước khi gọi trial. Các thiếu sót về explicit, fallback, parser, preview và tái sử dụng được ghi ở trên.
- **C. Tests.** `npm test -w apps/server` lỗi vì workspace thiếu script. Lệnh tương đương `npm test -- apps/server` cho 55 pass, 14 fail. Ba test mới tái hiện chính xác các vấn đề 1–3 tại `promptGenerator.test.ts` và `steps.test.ts`. Yêu cầu cả ba test pass sau khi sửa. Không chạy CLI thật hoặc Docker.
- **D. Trùng lặp.** Generator và extractor dùng chung adapter `agentJson` và schema Contracts. Chỗ tích hợp cần xử lý là kind `prompt-gen` hiện không có nơi sử dụng.
- **E. Tương đồng và tài liệu.** README Server mô tả adapter, chế độ seed và lưu prompt set. Định dạng suite đã mô tả trường `promptGeneration`. Chưa có luồng tái sử dụng và định dạng parser cần đồng bộ khi xử lý feedback.
- **F. Checklist.** (1) Chưa đạt vì không có preview đầy đủ trước trial. (2) Chưa đạt với SKILL.md dùng heading và code block. Test hiện có xác nhận GET/PUT/trích lại cho mẫu danh sách đánh số. Chưa kiểm tra trình duyệt. Điểm 0/2.

#### Lỗi đã có trong working tree trước review

- `npm run typecheck` lỗi TS2554 tại `apps/server/src/services/runOrchestrator.ts:213` và `apps/server/src/routes/reports.test.ts:24`. Thay đổi cục bộ trong `apps/server/src/db/runsRepo.ts:41` đổi `saveTrial` thành ba tham số, hai nơi gọi vẫn truyền hai. Trong 14 test đỏ có 11 test ngoài ba testcase mới, thuộc reports, skills upload, suites và run orchestration. Phụ thuộc 00007 đang ở `feedback`.

## Checklist kiểm thử

- [ ] Chọn 3 loại × 2 prompt → xem được 6 prompt sinh ra, đúng loại, trước khi trial chạy.
- [ ] Upload một skill có quy trình nhiều bước → trang Skill hiển thị danh sách bước trích ra, sửa được.
