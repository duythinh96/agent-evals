---
title: "Nền tảng repo, stack và khung app"
description: "Dựng npm workspaces, khung server Hono và web React, đăng ký hệ thống mới trong docs và bảng module."
state: planned
status: idle
modules: [root, harness, server, web]
depends_on: []
---

# Nền tảng repo, stack và khung app

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md).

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

- [ ] Step 1
- [ ] Step 2
- [ ] Step 3
- [ ] Step 4
- [ ] Cập nhật tài liệu liên quan nếu có thay đổi hành vi.
- [ ] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Đã chốt SQLite và stack ở plan tổng.

## Kết quả kiểm tra của agent

## Feedback

## Checklist kiểm thử

- [ ] `npm run dev` → mở trình duyệt thấy menu 5 trang.
