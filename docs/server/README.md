---
type: reference
description: "Server agent-evals: API Hono, SQLite, job nền, điều phối run."
---

# Server

Code: `apps/server/`. Chạy bằng `tsx` trên Node 24, nghe `127.0.0.1:${AGENT_EVALS_PORT}` (mặc định 4317). Khi có `apps/web/dist`, server phục vụ luôn UI.

## Cấu hình

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `AGENT_EVALS_PORT` | `4317` | Cổng HTTP |
| `AGENT_EVALS_DATA_DIR` | `./data` | Dữ liệu người dùng: `app.db`, `config/pi/`, `skills/`, `testsuites/` |
| `AGENT_EVALS_TMP_DIR` | `./.tmp` | Log job (`jobs/`) và trial (`runs/`) |

Đường dẫn tương đối tính từ gốc repo, chỉ tính ở `apps/server/src/paths.ts`. Cả `data/` và `.tmp/` bị ignore: chỉ code được commit.

## Quyết định

- SQLite qua `node:sqlite` (không thêm phụ thuộc). Migration là danh sách SQL trong `src/db/migrations.ts`, chỉ thêm vào cuối; `PRAGMA user_version` ghi số migration đã chạy.
- Route nhận `AppContext` (`paths`, `db`) để test tạo context cô lập bằng `createTestContext()`.
- Lỗi nghiệp vụ ném `HttpError(status, message, details)`; body sai schema trả 400 với danh sách `{ path, message }`.

## Kiểm thử

```sh
npm test
npm run typecheck
```
