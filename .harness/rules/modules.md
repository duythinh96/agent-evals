# Module của plan

Khai báo `modules` theo phạm vi các tệp sẽ sửa. Tệp dùng chung thuộc module quản lý tệp đó.

| Module | Phạm vi |
| --- | --- |
| `harness` | `.harness/`, `AGENTS.md`, `CLAUDE.md`, `docs/README.md`, `docs/harness/`, `docs/conventions/` |
| `root` | Tệp cấu hình ở gốc repo: `.gitignore`, `.env.example`, `package.json`, lockfile, `tsconfig*.json`, `vitest*.config.ts`, `Makefile`, CI, `README.md` |
| `contracts` | `packages/contracts/`, `docs/contracts/` |
| `server` | `apps/server/`, `docs/server/` |
| `web` | `apps/web/`, `docs/web/` |
| `runner` | `packages/runner/`, `runner/docker/`, `docs/runner/` |
| `evaluator` | `packages/evaluator/`, `docs/evaluator/` |

- Hệ thống mới có module cùng tên thư mục tài liệu `docs/<tên>/`. Thêm một dòng vào bảng này gồm thư mục code và thư mục tài liệu của hệ thống, đồng thời khai báo `harness` cho mục lục tài liệu.
- Lập plan, review và cập nhật tiến độ hoặc trạng thái của chính plan đang xử lý không cần giữ `harness`. Khi thay đổi quy tắc, mẫu hoặc metadata của các plan khác, khai báo `harness`.

## Kiểm tra trước khi implement

1. Đọc front matter các plan trong [plans/](../plans/). Module bận khi một plan khác có `status: doing` và có module đó trong `modules`.
2. Nếu có module trùng, chờ và báo tên plan đang giữ từng module trùng. Khi tất cả module đã khai báo đều rảnh, đặt `status: doing` cho plan đang triển khai.
3. Khi phát sinh module, kiểm tra trước khi sửa phần đó. Nếu rảnh, thêm module vào metadata rồi tiếp tục. Nếu bận, ghi vào plan và báo người dùng.
4. Đặt `status: idle` ngay khi dừng, chờ người dùng hoặc bàn giao review.

Lệnh đọc nhanh các plan đang giữ module:

```sh
grep -l '^status: doing$' .harness/plans/*.md | while IFS= read -r plan; do
  grep -H '^modules:' "$plan"
done
```
