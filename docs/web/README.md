---
type: reference
description: "Web UI agent-evals: React + Vite, các trang Settings, Skills, Test suites, Test, Reports."
---

# Web

Code: `apps/web/`. Dev: `npm run dev` ở gốc (Vite cổng 5317, proxy `/api` tới server). Build: `npm run build` → `apps/web/dist`, được server phục vụ khi `npm start`.

## Trang

| Route | Việc |
| --- | --- |
| `/settings` | Môi trường (Docker, pi/claude/codex), cấu hình Pi, runner, build/kiểm tra image, dọn dẹp |
| `/skills`, `/skills/:name` | Bảng skill (số test case, lần chạy gần nhất); upload (thư mục, zip, kéo thả thư mục), xem tệp, bước process (parser/Claude/Codex/sửa tay) |
| `/suites?skill=` | Danh sách suite, xem/sửa `index.json`; tạo suite bằng Claude/Codex (job nền) |
| `/test?skill=` | Chọn case, số prompt mỗi loại, CLI sinh prompt, lặp, song song, model → TEST; theo dõi run |
| `/reports` | Danh sách report theo skill; bấm một skill mở trang tổng hợp |
| `/reports/:skill` | **Trang tổng hợp**: summary do agent viết (ổn không, điểm mạnh/yếu/thiếu sót, nguyên nhân điểm thấp và câu cần sửa) |
| `/reports/:skill/details`, `/runs/:id`, `/runs/:id/trials/:trialId` | Số liệu: cả skill, một run, một trial |

Job dài theo dõi bằng `JobPanel` (SSE `/api/jobs/:id/events`); run theo dõi bằng `RunProgress` (làm mới 2,5 giây). Danh sách loại prompt ở `src/categories.ts` là bản sao nhãn của `CATEGORY_INFO` để bundle web không kéo zod.

## Test và Report (bổ sung)

- Trang Test tính số prompt theo từng case (`allowedCategories` do API suite trả về, cùng quy tắc với server, gồm chế độ seed), chặn TEST khi có case không có prompt và cho chọn run nguồn để dùng lại bộ prompt. Panel tiến độ lấy từ `GET /api/runs?active=1`, hiện bộ prompt đã lưu trước khi có trial và link log theo trial.
- Xu hướng điểm tách đường theo (model, skill hash), có bộ lọc model; run cũ thiếu metadata gom vào nhóm "không rõ". Chi tiết run có ma trận case × loại prompt và commit pi-ext.

## Quyết định

- Không thư viện state/UI ngoài React Router; gọi API qua `src/api.ts` (`api<T>()` ném `ApiError` có message của server).
- Màu khai báo bằng biến CSS trong `src/style.css`, có chế độ tối theo `prefers-color-scheme`.

## Kiểm thử

```sh
npm run build
npm run typecheck
```

## Trang tổng hợp và Claude eval (plan 00017)

- `SummaryView` chỉ hiện summary, không có bảng số liệu, trình bày gọn như một tệp markdown (một khung, tiêu đề `##`, danh sách) và có nút "Tải .md" (`summaryToMarkdown` trong `summaryLogic.ts` dựng tệp `summary-<skill>.md` ngay trên trình duyệt, không cần endpoint). Nội dung gồm: huy hiệu verdict + điểm tổng, headline, giải thích điểm, ba khối điểm mạnh/điểm yếu/thiếu sót (mỗi mục kèm dẫn chứng), phần "Điểm thấp: nguyên nhân và cách sửa" với câu trong `SKILL.md` (khung vàng) và đoạn gợi ý viết lại (khung xanh, có nút sao chép), ghi chú nguồn dữ liệu và cảnh báo. Có nút "Tạo lại summary" (chọn Claude/Codex); summary lỗi hiện lý do và nút thử lại. Trang tự làm mới khi summary đang tạo.
- Trang run có bảng **Bản ghi đánh giá** (`EvalRecordsTable`): mỗi case một dòng gồm điểm Pi, điểm Claude eval có skill, không skill, mức skill giúp được và lý do trượt; "chưa chạy" khác "không đủ dữ liệu". Nút "Chạy Claude eval" (số lần mỗi nhánh, trần chi phí) khóa kèm lý do khi `GET /api/system` báo máy thiếu `claude plugin eval`.
- Trang Test có mục "Sau khi test xong": ô Claude eval (mặc định tắt, hiện số lượt chạy model ước tính, không hiện số tiền) và CLI viết summary (mặc định Claude, hoặc không tạo). Logic thuần ở `summaryLogic.ts` (có test).

## Giới hạn tốc độ

Settings có ô chọn mức nghỉ sau mỗi test (10, 20, 30, 60 giây; mặc định 10s) và số lần thử lại lỗi tạm thời. Trang Test cho chọn mức riêng cho từng lần chạy. Trang tiến độ của run luôn hiện mức đang dùng; khi đang nghỉ hoặc chờ thử lại 429/502/503 thì hiện thêm đồng hồ đếm ngược.

## Kiểm tra skill

Trang chi tiết skill có khung "Kiểm tra skill" (`SkillLintPanel`): nút gọi `POST /api/skills/:name/lint`, hiện số lỗi/cảnh báo và bảng mức, nội dung, cách sửa. Chưa có tóm tắt trong bảng Skills vì mỗi dòng sẽ phải chạy một tiến trình CLI.

## Hiển thị report (plan 00014, Step 2)

- **Lưới case × loại prompt** (trang run): mỗi ô tô màu theo kết quả của các trial trong ô: đạt (xanh), có trượt (đỏ), toàn lỗi hạ tầng = không đủ dữ liệu (vàng), đã hủy (xám). Ô vẫn hiện S/T/P (Success/Trigger đúng/Process) từ logic phân rã của Evaluator. Lọc theo kết quả, loại prompt, case; bấm ô để lọc đúng ô đó (ô một trial mở luôn ngăn chi tiết).
- **Ngăn chi tiết trial**: bấm dòng trial hoặc ô. Có prompt, lý do chấm (trigger kỳ vọng và thực tế, từng check success, bước process, hiệu quả), chuỗi tool call, câu trả lời cuối, link log và link trang trial đầy đủ. Đóng bằng Esc hoặc bấm nền.
- **Lỗi hạ tầng**: trial `error` hiện nhãn "lỗi hạ tầng" (tooltip là thông báo lỗi), không tính vào điểm. Run đã xong mà không trial nào chấm được hiện "không đủ dữ liệu" thay vì F/0 ở danh sách, trang skill, trang run và tiến độ.
- **Chạy lại trial lỗi**: nút "Chạy lại N trial lỗi" ở trang run gọi `POST /api/runs/:id/rerun-errors`; trang tự làm mới và trở lại report khi xong.
- **So sánh hai run** (trang skill): chọn run A và B, xem điểm tổng và 5 tiêu chí, hiệu số B − A, các trial khác kết quả. Cảnh báo khi hai run khác model hoặc skill hash, hoặc khi prompt sinh lại khác nhau. Logic thuần ở `reportLogic.ts` (có test).

Trang Test có thêm ô "Thinking của Pi" (mặc định theo Settings); `off` dùng ít token nhất nên hạn chế 429. Danh sách run gần đây hiện "không đủ dữ liệu" cho run toàn lỗi hạ tầng.
