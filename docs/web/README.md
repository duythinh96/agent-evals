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
| `/skills`, `/skills/:name` | Upload (thư mục, zip, kéo thả), xem tệp, bước process (parser/Claude/Codex/sửa tay) |
| `/suites?skill=` | Danh sách suite, xem/sửa `index.json`; tạo suite bằng Claude/Codex (job nền) |
| `/test?skill=` | Chọn case, số prompt mỗi loại, CLI sinh prompt, lặp, song song, model → TEST; theo dõi run |
| `/reports/...` | Report theo skill, run, trial |

Job dài theo dõi bằng `JobPanel` (SSE `/api/jobs/:id/events`); run theo dõi bằng `RunProgress` (làm mới 2,5 giây). Danh sách loại prompt ở `src/categories.ts` là bản sao nhãn của `CATEGORY_INFO` để bundle web không kéo zod.

## Quyết định

- Không thư viện state/UI ngoài React Router; gọi API qua `src/api.ts` (`api<T>()` ném `ApiError` có message của server).
- Màu khai báo bằng biến CSS trong `src/style.css`, có chế độ tối theo `prefers-color-scheme`.

## Kiểm thử

```sh
npm run build
npm run typecheck
```
