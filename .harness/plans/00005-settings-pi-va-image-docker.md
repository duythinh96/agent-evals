---
title: "Settings Pi và image Docker"
description: "Trang Settings lưu cấu hình Pi vào data/config/pi/ (local, không commit), lệnh cài Pi + pi-ext, build image pi-runner và kiểm tra cấu hình."
state: direct
status: idle
modules: [server, web, runner]
depends_on: ["00004"]
review: "1/3"
approve: false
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

2026-12-01 (xử lý feedback review):
- `verify.ts`: `pi list` lỗi khi thiếu pi-ext; thêm bước `pi --list-models <model>` (không gửi prompt). `routes/settings.ts`: che secret từ env.json/auth.json trong log và kết quả job, đưa exit code vào lỗi; thêm test redaction.
- `npx vitest run packages/runner apps/server/src/routes/settings`: 27/27 đạt; `tsc` không lỗi ở runner/settings.
- Chưa xác minh: thao tác lưu/tải lại trên trình duyệt; verify trên Docker thật.

## Feedback

### Code review (2026-12-01)

Kết luận: cần sửa luồng **Kiểm tra** và chạy pass hai testcase mới trong `packages/runner/src/runner.test.ts`.

- **A · Thay đổi code:** `apps/server/src/routes/settings.ts:52` ghi command và output thô vào job log. Verify truyền cấu hình và credential vào Pi, nên output của Pi hoặc extension có thể chứa credential. Cần che các giá trị bí mật đã biết trước khi ghi log và trước khi trả kết quả job. Cùng vị trí này không ghi `exitCode` của bước lỗi vào log. Cần đưa mã thoát vào thông báo lỗi và có test với output giả chứa một giá trị bí mật.
- **B · Logic theo yêu cầu:** `packages/runner/src/verify.ts:60` đánh dấu bước thành công nếu `pi list` thoát 0, kể cả khi không có pi-ext. Kiểm tra output và báo lỗi khi thiếu pi-ext. Tại `verify.ts:61`, luồng mặc định bỏ qua `pi --list-models <defaultModel>`. Thêm bước xác nhận model cấu hình có trong danh sách, độc lập với tùy chọn gửi prompt tốn token.
- **C · Tests:** Settings API 6/6 pass, live build image mặc định 1/1 pass với `vitest.live.config.ts`. Build thật với lệnh cố ý thoát 37 ghi được lệnh, stderr và mã thoát 37. Hai test mới fail đúng hai lỗi nhóm B (runner 10 pass, 2 fail). Lệnh npm workspace ghi trong plan thiếu script `test` và lệnh live cần chỉ định config. Lần chạy server + runner trước khi thêm test có 72 pass và 6 fail trong các tệp đã có sửa đổi của plan 00006 (2), 00008 (1), 00011 (3). Typecheck pass.
- **D · Trùng lặp:** Settings dùng lại Docker wrapper, JobManager, SSE và JobPanel. Có thể dùng callback kiểm tra output hiện có trong `verifyConfig` cho bước package/model.
- **E · Tài liệu:** README server và runner mô tả luồng hiện tại. README runner liệt kê các bước verify nhưng thiếu kiểm tra danh sách model theo plan. Sau khi sửa, đồng bộ README và lệnh test.
- **F · Checklist kiểm thử (1/3):** (1) API import/save và quy tắc ignore đã kiểm tra, còn thiếu thao tác lưu/tải lại trên trình duyệt. (2) Image mặc định build/verify thành công, nhưng verify báo đạt khi thiếu pi-ext và bỏ qua kiểm tra model. (3) Build lỗi xác minh đạt ở runner bằng Docker thật, gồm lệnh, stderr và exit code.


## Checklist kiểm thử

- [ ] Nhập từ host → Lưu → `data/config/pi/settings.json` có đúng model, packages; `git status` không thấy tệp này.
- [ ] Build image → Kiểm tra → thấy phiên bản Pi và pi-ext trong `pi list`.
- [ ] Sửa một lệnh cài sai → Build báo đúng lệnh lỗi.
