---
title: "Trang Test và điều phối run"
description: "Trang Test chọn case (lọc theo skill), số prompt mỗi loại, số lần lặp; RunOrchestrator sinh prompt, chạy trial song song trong Docker, chấm và ghi report."
state: planned
status: idle
modules: [server, web]
depends_on: ["00007", "00008", "00009", "00010"]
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

- [ ] Step 1
- [ ] Step 2
- [ ] Step 3
- [ ] Step 4
- [ ] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có.

## Kết quả kiểm tra của agent

## Feedback

## Checklist kiểm thử

- [ ] Lọc skill → chọn 2 case → 3 loại × 2 prompt × 1 lặp → TEST → 12 trial chạy xong.
- [ ] Hủy giữa chừng → không còn container, run ghi `cancelled`.
