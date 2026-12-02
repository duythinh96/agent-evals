---
title: "Trang Test và điều phối run"
description: "Trang Test chọn case (lọc theo skill), số prompt mỗi loại, số lần lặp; RunOrchestrator sinh prompt, chạy trial song song trong Docker, chấm và ghi report."
state: direct
status: idle
modules: [server, web]
depends_on: ["00007", "00008", "00009", "00010"]
review: "0/2"
approve: false
---

# Trang Test và điều phối run

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Tính năng 4 và quy trình test đầy đủ.

## Yêu cầu

Người dùng lọc theo skill, chọn một hoặc nhiều case, chọn số prompt mỗi loại (mặc định theo `allowedCategories` của case), số lần lặp, CLI sinh prompt, model Pi (mặc định từ settings), rồi nhấn **TEST**. Run chạy nền, xem tiến độ từng trial trực tiếp, kết thúc thì có report và dọn dẹp.

## Khảo sát

- Mọi khối dựng sẵn ở 00007 (JobManager), 00008 (runTrial, janitor), 00009 (chấm), 00010 (sinh prompt, bước process).

## Liên quan

- Report hiển thị ở [00012](00012-report-theo-skill.md).

## Thiết kế & quyết định

Luồng `RunOrchestrator` (job kind `run`):

1. Kiểm tra trước: Docker chạy, image hiện tại tồn tại (nếu không → gợi ý Build ở Settings), skill và case hợp lệ.
2. Đảm bảo có `skill_steps` cho `skillHash` hiện tại (chưa có thì chạy trích bước), sinh prompt cho từng case (00010), lưu prompt set.
3. Lập danh sách trial = case × prompt × lặp; chạy với hàng đợi giới hạn `concurrency` (mặc định 2).
4. Mỗi trial: `runTrial` → `parsePiEvents` + `evaluateTrial` → ghi bảng `trials` (chỉ phần cần cho report, tóm tắt args; log đầy đủ ở `.tmp`).
5. Xong hết: `scoreRun` → cập nhật bảng `runs`; gọi janitor cho `runId`; trạng thái `succeeded` (kể cả khi có trial lỗi, ghi số lỗi) hoặc `failed` khi lỗi hạ tầng.
6. Hủy run: ngừng xếp trial mới, kill container đang chạy, ghi run `cancelled` với phần đã có.

Một run có thể gồm nhiều skill (khi chọn case của nhiều skill): tách thành một `runId` cho mỗi skill, chung `batchId`.

UI:

- Bộ lọc skill, bảng case (checkbox, chọn tất cả), ma trận loại prompt × số lượng, ô lặp, chọn CLI sinh prompt, ước lượng số trial.
- Panel run đang chạy: tiến độ `x/y`, bảng trial (case, loại, prompt rút gọn, trạng thái, trigger, success, thời gian, chi phí), link log.

## Steps

### Step 1: Orchestrator

- **Files:** `apps/server/src/services/runOrchestrator.ts`, `apps/server/src/db/runsRepo.ts` (migration bảng `runs`, `trials`), routes `POST /api/runs`, `GET /api/runs/:id`, `POST /api/runs/:id/cancel`, SSE dùng JobManager.
- **Xong khi:** Test với runner/generator giả: song song đúng giới hạn, hủy, trial lỗi không làm hỏng run, janitor được gọi.

### Step 2: UI Test

- **Files:** `apps/web/src/pages/Test.tsx`, `components/RunProgress.tsx`.
- **Xong khi:** Chọn case → TEST → thấy tiến độ trực tiếp; tải lại trang vẫn theo dõi được.

### Step 3: Kiểm thử đầu-cuối live

- **Files:** `apps/server/src/e2e.live.test.ts` với skill mẫu nhỏ trong `packages/contracts/examples/`.
- **Xong khi:** Một run 1 case × 2 prompt chạy thật, có bản ghi `runs` đủ điểm, không còn container.

### Step 4: Tài liệu

- **Files:** `docs/server/README.md` mục Run; `docs/web/README.md`.

## Tests

```sh
npm test
npx vitest run apps/server/src/e2e.live.test.ts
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

2026-12-01 (xử lý feedback review, nhóm D):

- Sửa `saveTrial(runId, skill, trial)`; migration 5 khóa `trials` theo `(run_id, id)`; `JobManager.start(..., onSkipped)` đóng run khi job bị hủy lúc chờ; `failInterruptedRuns` khi server khởi động; `pool` đợi worker đang chạy và dừng nhận việc mới khi lỗi; API suite trả `allowedCategories`, Test.tsx dùng chung quy tắc; `GET /api/runs?active=1`; link log theo trial; `cleanupRun` xóa container theo runId; thêm run dùng lại bộ prompt (`reusePromptsFrom`) và hiển thị bộ prompt trước trial; bỏ log cắt 120 ký tự; chốt sinh prompt chạy trong job `run`.
- `npx vitest run`: 19 file, 148 test đạt (gồm runOrchestrator 13/13). `npx tsc -p tsconfig.json` sạch. `npm run build` đạt.
- Chưa xác minh: thao tác trình duyệt (tải lại khi có >10 run, chọn run nguồn), chạy Docker thật cho cleanup theo run.

2026-11-26:

- Unit (`runOrchestrator.test.ts`, trial giả dùng JSONL theo cấu trúc Pi): run đầy đủ (prompt set, 4 trial, env, điểm A, log trial), giới hạn song song = 2, thiếu image → run `failed` có hướng dẫn, input sai → 400/404, hủy giữa chừng → `cancelled` giữ trial đã có. `npm test` 102 pass.
- Live `e2e.live.test.ts` (30 giây): build image → upload skill qua API → Claude sinh 3 prompt (canonical tiếng Việt, paraphrase tiếng Anh, irrelevant) → 3 container Pi chạy song song → điểm 95.4 (A): success 100% (2/2), trigger recall 100% / specificity 100%, process 83.3 (paraphrase bỏ một bước), efficiency 100; không còn container.
- Sửa sau e2e: `env.model` lấy model thật từ log Pi (`trialResult.model`) vì `settings.json` có thể bị Pi phân giải sang model khác.
- Chưa xác minh bằng trình duyệt: thao tác UI trang Test và hủy từ UI.

## Feedback

### Code review (2026-12-01)

Kết luận: chuyển sang `feedback`. Sửa các vấn đề dưới đây và chạy lại `npm test` với cả ba test hồi quy đạt trước khi bàn giao review.

- **A. Thay đổi code:** Review commit `8aa9421`, đối chiếu với code hiện tại và diff trong workspace. Hai lỗi dữ liệu và trạng thái tái hiện qua API. Test mới tái hiện pool kết thúc sớm và tiếp tục nhận việc khi worker ném lỗi.
- **B. Logic theo yêu cầu:** API có tách run theo skill, sinh prompt, giới hạn song song và lưu kết quả từng trial. Bộ lọc, chọn case, model và tiến độ có trong UI. Mặc định theo `allowedCategories`, liên kết log từng trial và dọn theo `runId` còn thiếu.
- **C. Tests:** `npm test` có 106/109 test đạt. Hai test hồi quy đã có trong workspace và test mới về vòng đời worker đều trượt. Test bổ sung xác minh một trial lỗi vẫn được ghi vào report và trial còn lại hoàn tất. Test không có prompt dùng được kiểm tra cả trạng thái job và run. `npm run typecheck` và `npm run build` đạt.
- **D. Trùng lặp:** Đã đối chiếu `JobManager`, `generatePromptSet`, `runTrial` và `cleanup`. Giữ các thành phần dùng chung, bổ sung đồng bộ trạng thái run theo vòng đời job và tái sử dụng cleanup cho phạm vi một run.
- **E. Tương đồng và tài liệu:** README Server và Web mô tả API và polling hiện tại. Lệnh live trong plan dùng cấu hình Vitest mặc định nên bị loại trừ. Đã chạy bằng `npm run test:live -- apps/server/src/e2e.live.test.ts`. Docker build qua, nhưng Claude báo hết hạn mức 5 giờ ở bước sinh prompt. Chưa xác minh trial và dọn container qua lượt live này. Chạy lại khi Claude khả dụng.
- **F. Checklist kiểm thử (0/2):** Chưa xác minh lọc skill và chạy đủ 12 trial qua trình duyệt. Test giả lập xác nhận hủy khi đang chạy giữ được một phần kết quả. Chưa xác minh hủy qua UI và không còn container thật. Hủy trước khi chạy đã tái hiện lỗi.

**Vấn đề cần xử lý**

1. **Nghiêm trọng — trial bị ghi đè giữa các run.** `apps/server/src/db/migrations.ts:37`, `apps/server/src/db/runsRepo.ts:41`, `apps/server/src/services/runOrchestrator.ts:179`. Hai run cùng suite và prompt sinh cùng trial ID. SQLite xung đột trên ID toàn cục và cập nhật JSON nhưng giữ `run_id` cũ. Test cho thấy run thứ hai có 0 trial dù job thành công. Thêm migration để khóa theo `(run_id, id)`, cập nhật UPSERT và kiểm tra report từng run kể cả khi chạy lại cùng case. Dữ liệu đã bị ghi đè cần được xử lý có chủ đích nếu phát hiện khi migrate.
2. **Nghiêm trọng — hủy job đang chờ để run treo ở `queued`.** `apps/server/src/jobs/jobManager.ts:87`, `apps/server/src/routes/runs.ts:24`, `apps/server/src/services/runOrchestrator.ts:103`. Job bị lấy khỏi hàng đợi mà callback điều phối không được gọi. API báo hủy thành công nhưng run thiếu `finishedAt` và không thể xóa. Đồng bộ trạng thái kết thúc của mọi run trong batch khi job kết thúc trước khi chạy, kể cả qua API job. Kiểm tra thêm trường hợp khởi động lại ở `apps/server/src/main.ts:20`, nơi hiện chỉ recover job.
3. **Nên sửa — lỗi worker có thể để các worker khác tiếp tục sau khi run đã kết thúc.** `apps/server/src/services/runOrchestrator.ts:48`, `apps/server/src/services/runOrchestrator.ts:229`. Nếu đọc log, chấm điểm hoặc lưu trial ném lỗi, `Promise.all` reject ngay trong khi worker khác vẫn có thể lấy việc mới và ghi trial sau khi report đã chốt. Ngừng nhận việc mới và đợi các worker đang chạy kết thúc trước khi chốt điểm và nhả run. Test mới tại `apps/server/src/services/runOrchestrator.test.ts:54` xác nhận pool trả lỗi khi worker thứ hai còn chạy và worker đó tiếp tục lấy mục thứ ba. Yêu cầu test này đạt sau khi sửa.
4. **Nên sửa — mặc định và ước lượng bỏ qua loại prompt được phép của từng case.** `apps/web/src/pages/Test.tsx:20`, `apps/web/src/pages/Test.tsx:40`. Dùng mặc định chung trong UI còn server lọc theo từng case, nên UI có thể tính thừa hoặc cho nhấn TEST với cấu hình không khả dụng. Trả loại được phép qua API suite và dùng chung quy tắc lập số lượng, gồm cả chế độ seed. Kiểm tra với hai case có loại được phép khác nhau.
5. **Nên sửa — tiến độ thiếu link log và có thể bỏ sót run sau khi tải lại.** `apps/web/src/components/RunProgress.tsx:65`, `apps/web/src/pages/Test.tsx:27`. Bảng có link report chung, chưa có link log theo trial. Sau khi tải lại, danh sách theo dõi chỉ lọc từ 10 run gần nhất nên batch có hơn 10 skill có thể mất panel của một số run. Thêm link log và truy vấn riêng cho run đang hoạt động.
6. **Lệch thiết kế plan — thiếu janitor theo run khi hoàn tất.** `apps/server/src/services/runOrchestrator.ts:242`, `apps/server/src/services/maintenance.ts:30`. Runner có dọn container trong `finally` và janitor chạy định kỳ. Plan yêu cầu thêm cleanup theo `runId` khi run kết thúc. Kiểm tra cleanup cho run thành công, lỗi và hủy, giữ log theo retention.

**Phụ thuộc có sẵn:** Các plan 00007–00010 đang ở `reviewable`. Đây là điều kiện cần kiểm tra cho lượt triển khai tiếp theo theo vòng đời Harness.

### Feedback người dùng (2026-12-01): chạy chậm lại vì rate limit

Run thật với `local-proxy/gemini-flash-lite` gặp `429 AGENT_RATE_LIMIT`. Đã xử lý: mặc định `concurrency` 1, bản đầu thêm `trialDelaySec`/`rateLimitRetries`; **đã thay bằng `rateLimitSec` (10/20/30/60, mặc định 10) và `transientRetries` theo [00014](00014-nang-cap-hien-thi-rate-limit-va-extension.md)**. Test: `runOrchestrator.test.ts` nhóm "pacing and rate limit". Chưa chạy với provider thật. Còn lại: run toàn lỗi hạ tầng vẫn ra hạng F (chưa làm, cần chốt ở 00009).

## Checklist kiểm thử

- [ ] Lọc skill → chọn 2 case → 3 loại × 2 prompt × 1 lặp → TEST → 12 trial chạy xong.
- [ ] Hủy giữa chừng → không còn container, run ghi `cancelled`.
