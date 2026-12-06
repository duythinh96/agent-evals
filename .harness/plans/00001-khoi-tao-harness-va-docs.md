---
title: "Khởi tạo Harness và docs"
description: "Dựng hệ thống Harness và mục lục docs tối thiểu, chọn lọc phần cốt lõi từ t-dashboard."
state: direct
status: idle
modules: [harness]
depends_on: []
---

# Khởi tạo Harness và docs

## Yêu cầu

Tham khảo `.harness/` và `AGENTS.md` của t-dashboard, dựng tối thiểu hai phần **harness** và **docs** cho agent-evals. Source code và app khác nhau nên chỉ lấy phần cốt lõi, không phụ thuộc mã nguồn app.

## Khảo sát

- Repo agent-evals hiện chỉ còn `.gitignore`; các tệp cũ đang ở trạng thái xóa chưa commit.
- t-dashboard: `.harness/` gồm rules, workflows, roles, guides, checks, bot-scripts, plans, timeline; `docs/` gồm mục lục, conventions và README từng hệ thống.

## Liên quan

Nguồn: `~/Desktop/myapp/t-dashboard/.harness/`, `~/Desktop/myapp/t-dashboard/docs/README.md`, `~/Desktop/myapp/t-dashboard/docs/conventions/README.md`.

## Thiết kế & quyết định

| Giữ (đã tổng quát hóa) | Bỏ (gắn với app t-dashboard) |
| --- | --- |
| `rules/plans.md`, `rules/modules.md` (bảng module chỉ còn `harness`, `root`) | `rules/scripts.md` và runner `scripts/run.js` |
| `workflows/plan-lifecycle.md` (bỏ hàng đợi bot / nút web) | `bot-scripts/plan-checker.*`, Local Bots |
| `roles/` planner, implement, code-review | `guides/ui-verification.md`, `make build-admin` |
| `guides/plan-template.md`, `guides/checker.md` | Audit log, mã lỗi, harness server, Review API |
| `checks/check-links.mjs`, `checks/check-secrets.mjs` (chạy bằng `node` trực tiếp) | `check-docs-coverage.mjs`, `check-ui-convention.mjs` |
| `docs/README.md`, `docs/harness/`, `docs/conventions/` (chung, chưa theo stack) | Docs của các sub-server, web, schema |

`CLAUDE.md` chỉ import `AGENTS.md` để Claude Code và Codex dùng chung một điểm vào.

## Steps

### Step 1: Harness

- **Files:** `AGENTS.md`, `CLAUDE.md`, `.harness/**`.
- **Xong khi:** Các tệp quy tắc không còn tham chiếu tới thành phần của t-dashboard.

### Step 2: Docs

- **Files:** `docs/README.md`, `docs/harness/README.md`, `docs/conventions/README.md`.
- **Xong khi:** Mục lục có Harness và quy ước đăng ký hệ thống mới.

## Tests

```sh
node .harness/checks/check-links.mjs AGENTS.md .harness docs
node .harness/checks/check-secrets.mjs
grep -rnE 't-dashboard|web-admin|build-admin|scripts/run.js|audit' AGENTS.md CLAUDE.md .harness docs --exclude=00001-*
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Cập nhật tài liệu liên quan nếu có thay đổi hành vi.
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Mặc định: giữ tiếng Việt như nguồn; convention theo stack (server, frontend, test) để trống cho tới khi chốt stack của app.

## Kết quả kiểm tra của agent

- `check-links`: 18 tệp, 0 link hỏng (exit 0).
- `check-secrets`: 0 ứng viên (exit 0).
- `grep` tham chiếu t-dashboard / web-admin / runner / audit: không còn kết quả.
- Chưa xác minh: agent mới đọc `AGENTS.md` và tự tạo plan theo quy tắc (cần chạy thử ở phiên sau).

## Feedback

## Checklist kiểm thử

- [ ] Mở `AGENTS.md` → đi theo link tới `docs/README.md` và `.harness/README.md`, đủ thông tin để agent tạo plan mới.
- [ ] Cấu trúc `.harness/` và `docs/` chỉ còn phần cốt lõi, không lẫn thành phần của t-dashboard.
