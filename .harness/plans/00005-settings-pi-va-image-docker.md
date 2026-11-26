---
title: "Settings Pi và image Docker"
description: "Trang Settings lưu cấu hình Pi vào data/config/pi/ (local, không commit), lệnh cài Pi + pi-ext, build image pi-runner và kiểm tra cấu hình."
state: reviewable
status: idle
modules: [server, web, runner]
depends_on: ["00004"]
---

# Settings Pi và image Docker

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Tính năng 1.

## Yêu cầu

Người dùng nhập settings Pi, đường dẫn và lệnh cài đặt; app lưu vào `data/config/pi/` (local, không commit). Nút **Build image** và **Kiểm tra** chạy lệnh thật, lệnh sai thì hiển thị lỗi (lệnh, exit code, stderr) để sửa lại.

## Khảo sát

- `~/.pi/agent/settings.json` của host: `defaultProvider`, `defaultModel`, `packages` (có `git:github.com/tomsej/pi-ext`), `compaction`.
- Pi đọc cấu hình từ `PI_CODING_AGENT_DIR` (mặc định `~/.pi/agent`): `settings.json`, `models.json`, `auth.json`.
- Image mẫu trong `docs/containerization.md` của Pi.

## Liên quan

- Schema `piSettings` ở [00004](00004-hop-dong-du-lieu-va-cham-diem.md). Image được [00008](00008-chay-trial-docker-va-don-dep.md) dùng.

## Thiết kế & quyết định

`data/config/pi/` (cả thư mục bị ignore):

| Tệp | Nội dung | Ghi chú |
| --- | --- | --- |
| `settings.json` | Copy nguyên vào `$PI_CODING_AGENT_DIR/settings.json` trong container (provider, model, packages, compaction…) | |
| `models.json` | Tùy chọn, custom provider/model | |
| `auth.json` | Credential Pi (từ `pi auth`/OAuth), lưu tạm local | Chỉ copy vào container lúc chạy, mất cùng container |
| `env.json` | Biến môi trường như `ANTHROPIC_API_KEY`, lưu tạm local | Truyền bằng `docker exec -e`, không ghi vào image |
| `runner.json` | `piVersion`, `baseImage`, `aptPackages`, `installCommands[]` (mặc định gồm `npm i -g @earendil-works/pi-coding-agent@<piVersion>` và `pi install git:github.com/tomsej/pi-ext@<commit>`), `piArgs` mặc định, `concurrency`, `defaultBudget`, `retention` | Khi chưa có, server tạo từ mặc định trong code |

- Nút **Nhập từ host**: đọc `~/.pi/agent/settings.json` và `models.json` của host làm giá trị khởi đầu (không đọc `auth.json` trừ khi người dùng bấm riêng “Copy credential từ host”).
- Image tag `agent-evals/pi-runner:<sha256(runner.json + Dockerfile)[:12]>`; build bằng `docker build` với `Dockerfile.pi-runner` sinh từ template + `installCommands` thành từng `RUN`. Log build stream về UI qua job (dùng JobManager ở 00007 nếu đã có; nếu chưa, chạy đồng bộ có SSE riêng — chốt khi implement).
- **Kiểm tra**: chạy container tạm từ image, copy config, `pi --version`, `pi list` (thấy pi-ext), `pi --list-models <defaultModel>`, và một lệnh `pi -p --mode json "Reply OK"` tùy chọn (tốn token, có checkbox).
- Không ghi secret ra log hay response; API trả `auth.json` dạng `{ present: true }`.

## Steps

### Step 1: Lưu/đọc config

- **Files:** `apps/server/src/routes/settings.ts` (`GET/PUT /api/settings`, `POST /api/settings/import-host`), `apps/server/src/services/piConfig.ts` (gồm `defaultRunnerConfig()`).
- **Xong khi:** PUT hợp lệ ghi tệp, không hợp lệ trả 400 kèm lỗi schema; test với thư mục tạm.

### Step 2: Image builder

- **Files:** `runner/docker/Dockerfile.pi-runner.tpl`, `packages/runner/src/image.ts` (`renderDockerfile`, `imageTag`, `buildImage` stream log), test cho render/tag.
- **Xong khi:** Unit test render; `image.live.test.ts` build thật thành công trên máy dev.

### Step 3: Kiểm tra cấu hình

- **Files:** `packages/runner/src/verify.ts`, `POST /api/settings/verify`.
- **Xong khi:** Lệnh cài sai (ví dụ package không tồn tại) trả về bước lỗi, exit code, 50 dòng stderr cuối.

### Step 4: UI Settings

- **Files:** `apps/web/src/pages/Settings.tsx`: form provider/model/thinking, editor JSON cho `settings.json`, danh sách `installCommands`, ô credential (password), nút Lưu / Nhập từ host / Build image / Kiểm tra, khung log.
- **Xong khi:** Sửa → Lưu → tải lại trang thấy giá trị mới.

### Step 5: Tài liệu

- **Files:** `docs/server/README.md`, `docs/runner/README.md` (cấu hình, tệp ignore, cách build).

## Tests

```sh
npm test -w apps/server -w packages/runner
npx vitest run packages/runner/src/image.live.test.ts   # cần Docker + mạng
node .harness/checks/check-secrets.mjs
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Step 5
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Credential lưu tạm local (plan tổng, quyết định 2). Mặc định ghim commit pi-ext hiện tại của bản cài trên host.

## Kết quả kiểm tra của agent

2026-11-26:

- Unit: `npx vitest run packages/runner apps/server` pass (render Dockerfile, tag chỉ đổi theo nội dung build, đổi localhost, gộp package của image vào settings, argv Docker không qua shell, settings API ẩn secret/quyền 0600, nhập từ host không kèm auth mặc định, job build báo lỗi Docker).
- Live: `image.live.test.ts` pass — build image mặc định (Pi 1.6.1 + pi-ext `e132c44`), `readImageMeta` thấy pi-ext, `verifyConfig` đạt 4 bước. Lần chạy đầu bị timeout 15 phút ở bước build (lần đầu tải base image + 532 gói npm của pi-ext); build tay ngay sau đó mất ~2 phút, chạy lại test pass. Job build trong app có timeout 30 phút và stream log lên UI.
- Phát hiện: `models.json` trên máy trỏ `http://localhost:40004/v1` → thêm `rewriteLocalhost` (mặc định bật) đổi thành `host.docker.internal` và `--add-host host-gateway`.
- Điều chỉnh: `settings.json` khi copy vào container dùng `packages` của image (tránh Pi tự cài package thiếu lúc khởi động). JobManager (Step 1 của 00007) làm trong plan này vì build image cần job nền.
- Commit chung với 00006, 00007 vì `app.ts`, `context.ts`, `testing.ts` dùng chung.
- Chưa xác minh trên UI bằng trình duyệt; nút "Dọn ngay" gọi API của 00008.

## Feedback

## Checklist kiểm thử

- [ ] Nhập từ host → Lưu → `data/config/pi/settings.json` có đúng model, packages; `git status` không thấy tệp này.
- [ ] Build image → Kiểm tra → thấy phiên bản Pi và pi-ext trong `pi list`.
- [ ] Sửa một lệnh cài sai → Build báo đúng lệnh lỗi.
