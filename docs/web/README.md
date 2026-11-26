---
type: reference
description: "Web UI agent-evals: React + Vite, các trang Settings, Skills, Test suites, Test, Reports."
---

# Web

Code: `apps/web/`. Dev: `npm run dev` ở gốc (Vite cổng 5317, proxy `/api` tới server). Build: `npm run build` → `apps/web/dist`, được server phục vụ khi `npm start`.

## Quyết định

- Không thư viện state/UI ngoài React Router; gọi API qua `src/api.ts` (`api<T>()` ném `ApiError` có message của server).
- Màu khai báo bằng biến CSS trong `src/style.css`, có chế độ tối theo `prefers-color-scheme`.

## Kiểm thử

```sh
npm run build
npm run typecheck
```
