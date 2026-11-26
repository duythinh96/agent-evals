---
title: "Report theo skill"
description: "Trang tổng hợp theo skill (điểm 5 tiêu chí, xu hướng, so sánh run), trang chi tiết run và trial với bằng chứng."
state: reviewable
status: idle
modules: [server, web]
depends_on: ["00011"]
---

# Report theo skill

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Tính năng report.

## Yêu cầu

- **Tổng hợp skill**: điểm tổng và xếp loại gần nhất, 5 tiêu chí, success rate và trigger rate kèm CI, xu hướng qua các run, phân rã theo case và loại prompt, chi phí/token/thời gian tích lũy.
- **Chi tiết run**: cấu hình (model, phiên bản Pi, commit pi-ext, hash skill), điểm, ma trận case × loại prompt, danh sách trial.
- **Chi tiết trial**: prompt, kỳ vọng trigger vs thực tế (bằng chứng tool call), chuỗi bước so với bước khai báo, check success, usage, câu trả lời cuối, link log đầy đủ khi còn trong `.tmp`.

## Khảo sát

- Dữ liệu từ bảng `runs`, `trials` trong SQLite (00011).

## Liên quan

- `aggregateSkill` ở [00009](00009-phan-tich-event-va-cham-diem.md).

## Thiết kế & quyết định

- API: `GET /api/reports` (danh sách skill + điểm gần nhất), `GET /api/reports/:skill` (tổng hợp), `GET /api/reports/:skill/runs/:runId`, `GET /api/reports/:skill/runs/:runId/trials/:trialId`, `GET .../log` (404 khi `.tmp` đã dọn).
- Mỗi run lưu `skillHash` (sha256 nội dung skill) để tách xu hướng theo phiên bản skill; chỉ so sánh run có cùng model.
- Biểu đồ bằng SVG tự vẽ hoặc thư viện nhẹ (chốt khi implement, ưu tiên không thêm phụ thuộc).
- Xuất JSON run và CSV trial để người dùng tự lưu.

## Steps

### Step 1: API report

- **Files:** `apps/server/src/routes/reports.ts`, `apps/server/src/services/reports.ts`, test với DB `:memory:` có dữ liệu mẫu.

### Step 2: UI

- **Files:** `apps/web/src/pages/{Reports,SkillReport,RunReport,TrialReport}.tsx`, `components/{ScoreCard,CriteriaBar,TrendChart,CategoryMatrix}.tsx`.
- **Xong khi:** Điều hướng đủ 3 cấp với dữ liệu mẫu.

### Step 3: Tài liệu

- **Files:** `docs/web/README.md`, `docs/contracts/scoring.md` (cách đọc report).

## Tests

```sh
npm test
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có.

## Kết quả kiểm tra của agent

2026-11-26:

- Unit `reports.test.ts`: danh sách skill, xu hướng 2 run, điểm gộp (success 50%, trigger 50%), CSV có escape dấu phẩy/ngoặc kép, 404. `npm test` 104 pass.
- Chạy bản build (`npm start` với thư mục dữ liệu của lần e2e) và chụp bằng Chrome headless: Reports/skill, run, trial, Test, Settings render đúng dữ liệu thật.
- Sửa sau khi xem UI: (1) phân rã theo loại/case chỉ tính success/process trên loại áp dụng (trước đó prompt "không liên quan" hiện 0%); (2) trial "không được gọi" hiện "không áp dụng" cho Success/Process; (3) trang Settings hiện nguyên `apiKey` trong models.json → che bằng `********`, lưu lại giữ secret cũ; (4) `/api/*` không tồn tại trả JSON 404 thay vì index.html.
- Biểu đồ xu hướng một series SVG có hover; bảng run bên dưới là bản dạng bảng của cùng dữ liệu.
- Chưa xác minh: xu hướng với ≥ 2 run thật (mới có 1 run e2e), thao tác click trên trình duyệt thật.

## Feedback

## Checklist kiểm thử

- [ ] Sau 2 run cùng skill, trang skill hiển thị xu hướng và điểm mỗi tiêu chí.
- [ ] Từ trial bị fail trigger, thấy rõ prompt, loại, và không có tool call đọc `SKILL.md`.
