---
title: "Report theo skill"
description: "Trang tổng hợp theo skill (điểm 5 tiêu chí, xu hướng, so sánh run), trang chi tiết run và trial với bằng chứng."
state: direct
status: idle
review: "0/2"
approve: false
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

2026-12-01 (xử lý feedback review, nhóm D):

- Tổng hợp và `GET /api/reports` tính trên toàn bộ lịch sử (`listRuns({limit:null})`), danh sách hiển thị giới hạn bằng `?limit` kèm `runsTotal`; test 501 run đạt.
- Xu hướng tách series theo (model, skillHash) với bộ lọc model (`trendGroups.ts` + test); chi tiết run có ma trận case × loại prompt (`caseCategoryMatrix`, dùng `scoreRun` của Evaluator) và `env.piExtCommit`, run cũ thiếu giá trị vẫn hiển thị.
- Chốt hợp đồng: giữ route chung `/api/runs/…`; URL UI theo skill tự chuyển sang skill đúng của run/trial (trial trả kèm `skill`). Đã ghi vào docs/server và docs/web.
- `npx vitest run` 148/148 đạt, typecheck và build đạt. Chưa xác minh trên trình duyệt thật.

2026-11-26:

- Unit `reports.test.ts`: danh sách skill, xu hướng 2 run, điểm gộp (success 50%, trigger 50%), CSV có escape dấu phẩy/ngoặc kép, 404. `npm test` 104 pass.
- Chạy bản build (`npm start` với thư mục dữ liệu của lần e2e) và chụp bằng Chrome headless: Reports/skill, run, trial, Test, Settings render đúng dữ liệu thật.
- Sửa sau khi xem UI: (1) phân rã theo loại/case chỉ tính success/process trên loại áp dụng (trước đó prompt "không liên quan" hiện 0%); (2) trial "không được gọi" hiện "không áp dụng" cho Success/Process; (3) trang Settings hiện nguyên `apiKey` trong models.json → che bằng `********`, lưu lại giữ secret cũ; (4) `/api/*` không tồn tại trả JSON 404 thay vì index.html.
- Biểu đồ xu hướng một series SVG có hover; bảng run bên dưới là bản dạng bảng của cùng dữ liệu.
- Chưa xác minh: xu hướng với ≥ 2 run thật (mới có 1 run e2e), thao tác click trên trình duyệt thật.

## Feedback

### Code review (2026-12-01)

Kết luận: `feedback`. Xử lý các mục dưới đây và chạy lại `npm test`, gồm test hồi quy 501 run. Checklist giữ nguyên.

- **A. Thay đổi code.** Đối chiếu commit `d56db12` với code hiện tại. API report cắt lịch sử tại 500 run. CSV và JSON có đường tải, UI có đủ luồng điều hướng từ skill qua run đến trial trong mã.
- **B. Logic theo yêu cầu.** ScoreBoard hiển thị năm tiêu chí và các CI do evaluator cung cấp. Biểu đồ trộn model và phiên bản skill. Chi tiết run còn thiếu commit pi-ext và ma trận case × loại prompt.
- **C. Tests.** Bản sao HEAD kèm test review đạt 105/106, với một lỗi hồi quy ở mốc 501 run. Test API cho trial không trigger và test report/CSV có sẵn đều đạt. Workspace đạt 112/138. Ngoài lỗi report, workspace có các test trượt và typecheck báo `saveTrial` tại `apps/server/src/services/runOrchestrator.ts:213` còn gọi hai đối số sau thay đổi ngoài plan ở `RunsRepo`. Typecheck trên bản sao HEAD và build web trên workspace đạt.
- **D. Trùng lặp.** Report dùng lại `aggregateSkill`, `scoreRun` và các route run/trial/log. Giữ nguồn điểm và dữ liệu dùng chung khi bổ sung phần còn thiếu.
- **E. Tương đồng và tài liệu.** README Server mô tả route thực tế. Tài liệu chấm điểm có phần đọc report. Cần đồng bộ lại thiết kế endpoint với lựa chọn tái sử dụng API.
- **F. Checklist kiểm thử (0/2).** Fixture hai run xác nhận API trả thứ tự xu hướng và điểm gộp. Fixture trial không trigger xác nhận prompt, loại, kỳ vọng và vắng bằng chứng đọc SKILL.md. Chưa xác minh đầy đủ hai mục trên trình duyệt.

**Vấn đề cần xử lý**

1. **Nghiêm trọng — lịch sử và số liệu tích lũy bị cắt.** `apps/server/src/routes/reports.ts:23`, `apps/server/src/routes/reports.ts:38`, `apps/web/src/pages/Reports.tsx:100`. Với 501 run hoàn tất, tổng hợp báo 500 run và 500 trial dù UI ghi “Gộp toàn bộ”. Run hoàn tất gần nhất còn có thể biến mất nếu 500 run mới hơn đều chưa thành công. Tính tổng hợp và chọn run thành công gần nhất từ lịch sử đầy đủ, phân trang danh sách hiển thị nếu cần. Yêu cầu test `apps/server/src/routes/reports.test.ts:70` đạt.
2. **Nghiêm trọng — đường xu hướng so sánh run khác model và khác phiên bản skill.** `apps/web/src/pages/Reports.tsx:105`, `apps/web/src/components/Scores.tsx:95`, `apps/web/src/components/Scores.tsx:113`. Một đường nối mọi điểm có overall, khiến đổi model hoặc hash trông như thay đổi chất lượng giữa hai run tương đương. Dùng bộ lọc model và tách series theo hash, xử lý dữ liệu cũ thiếu metadata. Thêm test với nhiều model và hash để xác nhận các nhóm không bị nối chung.
3. **Nên sửa — thiếu ma trận và commit pi-ext trong chi tiết run.** `apps/web/src/pages/Reports.tsx:163`, `apps/web/src/pages/Reports.tsx:174`, `packages/contracts/src/runReport.ts:22`. Hai bảng hiện tổng hợp từng chiều độc lập, nên không xem được điểm của một loại prompt trong một case cụ thể. Dùng danh sách trial và logic phân rã hiện có để tạo ô case × loại prompt. Lưu và hiển thị commit pi-ext thực tế của image dùng cho run, cho phép dữ liệu cũ thiếu giá trị.
4. **Lệch thiết kế plan — API chi tiết dùng route chung.** `apps/server/src/routes/reports.ts:36`, `apps/web/src/pages/Reports.tsx:146`, `apps/web/src/pages/Reports.tsx:225`. Plan ghi đường dẫn report theo skill cho run, trial và log, code dùng `/api/runs/…`. Chốt hợp đồng trong plan và tài liệu. Nếu giữ URL giao diện theo skill, kiểm tra route run/trial thuộc skill hiển thị để breadcrumb và thao tác đúng ngữ cảnh.

**Phụ thuộc có sẵn.** Plan 00011 đang `feedback` và có lỗi lưu trial giữa các run ảnh hưởng report thật. Xác minh lại với hai run cùng case sau khi 00011 hoàn tất.

## Checklist kiểm thử

- [ ] Sau 2 run cùng skill, trang skill hiển thị xu hướng và điểm mỗi tiêu chí.
- [ ] Từ trial bị fail trigger, thấy rõ prompt, loại, và không có tool call đọc `SKILL.md`.
