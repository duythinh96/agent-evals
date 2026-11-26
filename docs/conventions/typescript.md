---
type: reference
description: "Convention TypeScript cho server, web và các package."
---

# TypeScript

- ESM, `strict`, `noUncheckedIndexedAccess`. Import tệp TS kèm đuôi `.ts` / `.tsx`; import chỉ để lấy kiểu dùng `import type`.
- Package trong `packages/*` xuất thẳng mã nguồn (`exports` trỏ tới `src/index.ts`), không có bước build riêng.
- Gọi process ngoài (`docker`, `pi`, `claude`, `codex`) bằng `spawn`/`execFile` với mảng tham số, không qua shell.
- Dữ liệu đi qua ranh giới (HTTP body, tệp JSON, output của agent CLI, cột JSON trong SQLite) phải parse bằng schema ở `packages/contracts`.
- Test đặt cạnh mã: `*.test.ts` (mặc định, không mạng/Docker/LLM) và `*.live.test.ts` (chạy bằng `npm run test:live`).
