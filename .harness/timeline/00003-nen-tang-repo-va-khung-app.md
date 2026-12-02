---
title: "Nền tảng repo, stack và khung app"
description: "Dựng npm workspaces, khung server Hono và web React, đăng ký hệ thống mới trong docs và bảng module."
state: done
status: idle
modules: [root, harness, server, web]
depends_on: []
review: "1/1"
approve: true
---

# Nền tảng repo, stack và khung app

Thuộc [plan tổng 00002](../plans/00002-app-kiem-thu-skill-pi.md).

## Yêu cầu

Repo chạy được `npm install`, `npm run dev` (server + web), `npm test`, `npm run typecheck`. Đăng ký các hệ thống `contracts`, `server`, `web`, `runner`, `evaluator` vào docs và bảng module. Chưa có tính năng nghiệp vụ.

## Khảo sát

- Repo chỉ có `AGENTS.md`, `CLAUDE.md`, `.harness/`, `docs/`. Không còn `package.json`.
- Node 24.22 trên máy dev.

## Liên quan

- Bảng module: [modules.md](../rules/modules.md). Quy ước đăng ký: [docs/README.md](../../docs/README.md#quy-ước).

## Thiết kế & quyết định

- npm workspaces: `apps/*`, `packages/*`. TypeScript strict, ESM, `tsx` chạy dev server, Vite cho web (proxy `/api` → server).
- Phụ thuộc mới: `typescript`, `tsx`, `vitest`, `hono`, `@hono/node-server`, `react`, `react-dom`, `react-router`, `vite`, `@vitejs/plugin-react`, `zod`. Lý do: xem plan tổng.
- Biến môi trường (`.env.example`): `AGENT_EVALS_PORT=4317`, `AGENT_EVALS_DATA_DIR=./data`, `AGENT_EVALS_TMP_DIR=./.tmp`.
- `apps/server/src/paths.ts` là nơi duy nhất tính đường dẫn dữ liệu.
- SQLite: `apps/server/src/db/` dùng `DatabaseSync` của `node:sqlite` (Node 24, không thêm phụ thuộc), bật `journal_mode=WAL`, migration là danh sách SQL đánh số chạy khi khởi động, lưu `user_version`. Bảng tạo dần ở plan dùng tới.

## Steps

### Step 1: Gốc repo

- **Files:** `package.json`, `tsconfig.base.json`, `.gitignore` (thêm `node_modules/`, `dist/`, `data/`, `.tmp/`, `.env`), `.env.example`.
- **Xong khi:** `npm install` thành công.

### Step 2: Khung server

- **Files:** `apps/server/package.json`, `apps/server/src/main.ts` (khởi Hono, `GET /api/health`), `apps/server/src/paths.ts` (tạo `data/` và `.tmp/` nếu thiếu), `apps/server/src/db/{open,migrate}.ts`, `apps/server/src/main.test.ts`, `db/migrate.test.ts`.
- **Xong khi:** `curl localhost:4317/api/health` trả `{ "ok": true, "db": true }`; migration chạy lại không lỗi; test pass.

### Step 3: Khung web

- **Files:** `apps/web/` (Vite + React Router), layout có menu: Settings, Skills, Test suites, Test, Reports; mỗi trang placeholder.
- **Xong khi:** `npm run dev` mở được 5 route.

### Step 4: Docs và module

- **Files:** `docs/{contracts,server,web,runner,evaluator}/README.md` (front matter, mục **Kiểm thử**), `docs/README.md` (bảng Hệ thống), `.harness/rules/modules.md` (5 module mới), `docs/conventions/typescript.md` (ESM, strict, đặt tên, test).
- **Xong khi:** `node .harness/checks/check-links.mjs AGENTS.md .harness docs` exit 0.

## Tests

```sh
npm install && npm run typecheck && npm test
node .harness/checks/check-links.mjs AGENTS.md .harness docs
node .harness/checks/check-secrets.mjs
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Cập nhật tài liệu liên quan nếu có thay đổi hành vi.
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Đã chốt SQLite và stack ở plan tổng.

## Kết quả kiểm tra của agent

2026-11-26:

- `npm install` OK (TypeScript 7.0.2, Vitest 5.1.2, Vite 8.3.8, Hono 4.13, React 19.3, React Router 8.5, zod 4.6).
- `npm run typecheck` exit 0; `npm test` 2 tệp, 3 test pass (health, migrate chạy lại và rollback).
- Chạy server thật: `GET /api/health` → `{"ok":true,"db":true}`; `npm run build` web OK.
- check-links 35 tệp 0 lỗi; check-secrets 0 ứng viên.
- Điều chỉnh so với plan: lệnh test chạy từ gốc (`npm test`, `npx vitest run <đường dẫn>`) thay cho `npm test -w`, vì Vitest cấu hình một lần ở gốc. Các plan sau dùng cách này.
- npm chặn script `postinstall` của esbuild (chính sách install-scripts); tsx và Vite vẫn chạy được nhờ gói binary theo nền tảng.
- Commit này cũng ghi nhận việc xóa bản app cũ (người dùng đã xóa trước đó).

## Feedback

### Code review (2026-02-22)

Duyệt 1/1. Kiểm tra riêng commit nền tảng `6d39ee6`. Lỗi typecheck ở `saveTrial` trong working tree thuộc phần run/report phát sinh sau commit này.

- A. npm workspaces, TypeScript strict và cấu hình Vite/Hono đúng phạm vi nền tảng.
- B. Health qua proxy trả `{"ok":true,"db":true}`. SQLite migration chạy lại được và rollback khi lỗi.
- C. Trên snapshot `6d39ee6`, `npm install --offline`, typecheck, test (3/3) và build đều đạt. Trong working tree, 6/6 test health, migration và paths đạt, gồm testcase mới kiểm tra khi chỉ override đường dẫn tạm.
- D. Server tái sử dụng `resolvePaths` và cấu hình Vitest từ gốc.
- E. Năm hệ thống đã có trong mục lục docs và bảng module. Server và Web mô tả cấu hình và lệnh kiểm thử.
- F. Đạt 1/1. Chrome headless mở trang Skills qua `npm run dev` và render đủ năm mục menu.

## Checklist kiểm thử

- [ ] `npm run dev` → mở trình duyệt thấy menu 5 trang.
