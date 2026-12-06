---
title: "Dọn dẹp trước bản promo"
description: "Xử lý các tồn đọng sau plan 00014: kiểm chứng janitor, cài đặt agent-skill-evals, dọn tiến trình và dữ liệu thử nghiệm, phát hành 1.1.0."
state: direct
status: idle
modules: [root, server, runner, harness]
depends_on: []
---

# Dọn dẹp trước bản promo

Người dùng yêu cầu (2026-12-02): commit rồi lên plan dọn dẹp và tự thực hiện. Nối tiếp [00014](00014-nang-cap-hien-thi-rate-limit-va-extension.md).

## Yêu cầu

1. Kiểm chứng janitor không xóa container của run đang chạy; thêm test nếu thiếu.
2. Cài đặt `agent-skill-evals` không kéo `promptfoo` (peer) và không lỗi khi `npm install`.
3. Dọn thứ ngoài repo: bản sao `models.json` có khóa API, tiến trình thử nghiệm.
4. Cập nhật README, CHANGELOG, phiên bản `1.1.0`, gắn tag.
5. Ghi rõ các việc không làm.

## Khảo sát

- `maintenance.ts` bỏ qua container có `runId` nằm trong `ctx.activeRuns`; run thêm vào `activeRuns` ngay khi job bắt đầu (trước mọi container) ở cả run mới và `rerun-errors`. Container chỉ bị xóa khi run không hoạt động hoặc quá `containerMaxAgeMin` (120 phút). Lỗi đua mà nhóm runner nêu ở 00008 không còn; chưa có test giữ hành vi này.
- `promptfoo` không có trong lockfile; `npm ci --dry-run` chạy không lỗi; `npm install` thường sẽ kéo peer `promptfoo`.
- Tiến trình thử nghiệm: `promptfoo view` (cổng 15500) và `tsx watch` pid 377 của bản tạm cũ `tmp.6cwCTVFu5H` (không phải của repo).

## Liên quan

- [00008](00008-chay-trial-docker-va-don-dep.md), [00014](00014-nang-cap-hien-thi-rate-limit-va-extension.md).

## Thiết kế & quyết định

- Thêm `.npmrc` với `legacy-peer-deps=true` để `npm install` không kéo `promptfoo`.
- **Không làm** (ghi trong CHANGELOG/README): cờ `--keep` và giữ thêm tag image cũ (không cần cho promo), số lỗi lint trong bảng Skills (mỗi dòng một tiến trình), plan 00013, `pi-coding-agent-eval` trong image (không cài được vì `node-pty`).
- Không chuyển plan sang `done`: người dùng là người test cuối.

## Steps

### Step 1: Test janitor
- **Files:** `apps/server/src/services/maintenance.test.ts`.
- **Xong khi:** test chứng minh container của run trong `activeRuns` không bị xóa, container của run đã xong thì bị xóa.

### Step 2: Cài đặt và tài liệu
- **Files:** `.npmrc`, `README.md`, `CHANGELOG.md`, `package.json` và `package.json` của workspace (1.1.0).
- **Xong khi:** `npm install --dry-run` không thêm `promptfoo`; README ghi mức rate limit, thinking, lint, chạy lại trial lỗi.

### Step 3: Dọn ngoài repo
- **Thay đổi:** xóa `scratchpad/ase` (có `piagent/models.json`), dừng `promptfoo view` và pid 377.
- **Xong khi:** các tiến trình đã dừng, không còn bản sao khóa.

### Step 4: Kiểm tra và phát hành
- `npm run typecheck`, `npm test`, `npm run build`, kiểm tra link/secret; commit, tag `v1.1.0`.

## Tests

- `npm test`, `npm run typecheck`, `npm run build`, `node .harness/checks/check-links.mjs docs .harness`, `node .harness/checks/check-secrets.mjs docs .harness apps packages runner`.

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Mặc định: tag `v1.1.0` trên nhánh hiện tại, không push.

## Kết quả kiểm tra của agent

- Step 1: janitor đã đúng; thêm 2 test (run trong `activeRuns` được giữ container mới, container quá 120 phút bị xóa; orchestrator đánh dấu run hoạt động suốt lúc chạy trial). Không có lỗi đua cần sửa.
- Step 2: thêm `.npmrc` (`legacy-peer-deps=true`); `npm install --dry-run` không thêm `promptfoo`. README, CHANGELOG cập nhật; phiên bản 1.1.0 (`npm version`, cả lockfile).
- Step 3: đã xóa thư mục thử nghiệm có bản sao `models.json`, dừng `promptfoo view` và `tsx watch` của bản tạm cũ. Thư mục `tmp.6cwCTVFu5H` trong `/var/folders` không phải của repo, để nguyên.
- Step 4: typecheck sạch, `npm test` 173/173, build đạt, kiểm tra link (40 tệp) và secret đạt.
- Chưa xác minh: giao diện trên trình duyệt, chạy thật qua proxy, `npm install` trong thư mục sạch (mới chạy `--dry-run`).

## Feedback

## Checklist kiểm thử

- [ ] `npm install` trong thư mục sạch không cài `promptfoo`.
- [ ] README và CHANGELOG khớp các tính năng của bản 1.1.0.
