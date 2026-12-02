---
title: "Chạy trial trong Docker và dọn dẹp"
description: "Vòng đời container cho một trial: tạo, copy config/skill/workspace, chạy pi -p --mode json, thu log, chạy check, xóa; janitor dọn container và .tmp."
state: direct
status: idle
review: "1/2"
approve: false
modules: [runner, server]
depends_on: ["00005"]
---

# Chạy trial trong Docker và dọn dẹp

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Bước 1–4 và dọn dẹp của quy trình test.

## Yêu cầu

`runTrial(spec) → { exitCode, eventsPath, stderrPath, checkResults, workspaceSnapshot }` chạy một prompt trên một case trong một container mới, có timeout, luôn dọn container dù lỗi. Janitor dọn phần thừa.

## Khảo sát

- Pi JSON mode: stdout chỉ có JSONL, diagnostic ra stderr; phải đọc stdout liên tục, tách theo LF (không dùng `readline`).
- Biến hữu ích: `PI_CODING_AGENT_DIR`, `PI_SKIP_VERSION_CHECK=1`, `PI_TELEMETRY=0`.

## Liên quan

- Image và config từ [00005](00005-settings-pi-va-image-docker.md). Output được [00009](00009-phan-tich-event-va-cham-diem.md) phân tích.

## Thiết kế & quyết định

Bố cục trong container:

```text
/root/.pi/agent/           settings.json, models.json, auth.json (copy từ data/config/pi)
/root/.pi/agent/skills/<skill>/   skill cần test (vị trí user, Pi tự phát hiện)
/workspace/                workspace của case (+ workspaceOverride của prompt)
/eval/checks/              script kiểm tra của case (agent không được nhắc tới)
```

Các bước:

1. `docker create --label agent-evals.run=<runId> --label agent-evals.trial=<trialId> --label agent-evals.created=<epoch> --memory 2g --cpus 2 -w /workspace <image> sleep infinity`.
2. `docker cp` config, skill, workspace, checks (dùng tar stream khi copy nhiều tệp).
3. `docker start`; `git init` + commit workspace để sau so diff.
4. `docker exec <c> pi -p --mode json --model <model> [piArgs] -- "<prompt>"` (giữ session mặc định để copy ra session JSONL làm bằng chứng phụ). Stdout → `.tmp/runs/<runId>/<trialId>/events.jsonl`, stderr → `stderr.log`. Timeout theo `limits.timeoutSec` → `docker kill`.
5. Chạy `expect.success` loại `command` bằng `docker exec` trong `/workspace`; thu `git status --porcelain`, `git diff --stat`, các tệp được assertion tham chiếu → `.tmp/runs/<runId>/<trialId>/workspace/`.
6. `docker rm -f` trong `finally`.

Janitor (`packages/runner/src/janitor.ts`):

- Khi server khởi động và mỗi 10 phút: xóa container có label `agent-evals.run` mà run không còn chạy hoặc quá `maxAge` (mặc định 2 giờ).
- Xóa `.tmp/runs/*` cũ hơn `retention.tmpDays` (mặc định 7) và `.tmp/jobs/*` đã xong cũ hơn 3 ngày; dữ liệu report trong SQLite không bị xóa.
- Xóa image `agent-evals/pi-runner:*` không phải tag hiện tại (tùy chọn, mặc định giữ 1 tag cũ).
- API `POST /api/maintenance/cleanup` và nút trên trang Settings; trả về số container/tệp/image đã xóa.

## Steps

### Step 1: Docker wrapper

- **Files:** `packages/runner/src/docker.ts` (`create`, `cpTar`, `start`, `exec` stream, `kill`, `rm`, `listByLabel`), test bằng executor giả ghi lại argv.
- **Xong khi:** argv đúng, không dùng shell, prompt truyền sau `--`.

### Step 2: runTrial

- **Files:** `packages/runner/src/trial.ts`, `packages/runner/src/jsonlWriter.ts` (tách LF đúng chuẩn Pi).
- **Xong khi:** Unit test với docker giả; `trial.live.test.ts` chạy một prompt “Reply OK” thật, có `events.jsonl` chứa `agent_settled`, container đã bị xóa.

### Step 3: Janitor

- **Files:** `packages/runner/src/janitor.ts`, test với docker giả và thư mục tạm có mtime cũ.
- **Xong khi:** Chỉ xóa đúng đối tượng có label/thời gian quá hạn.

### Step 4: Tài liệu

- **Files:** `docs/runner/README.md` (bố cục container, nhãn, timeout, janitor, cách debug bằng `--keep`).

## Tests

```sh
npm test -w packages/runner
npx vitest run packages/runner/src/trial.live.test.ts
docker ps -a --filter label=agent-evals.run   # phải rỗng sau test
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Credential từ `data/config/pi/` chỉ tồn tại trong container và bị xóa cùng container.

## Kết quả kiểm tra của agent

2026-11-26:

- Unit (`packages/runner`): 16 test — argv của `pi` (prompt sau `--`, chứa ký tự shell vẫn là một tham số), luồng đầy đủ với Docker giả (events stream, env, workspaceOverride, checks, `rm` cuối), timeout → `pkill` rồi vẫn check, pi lỗi, lỗi hạ tầng, hủy, janitor chỉ xóa đúng container/thư mục/image.
- Live `trial.live.test.ts`: một trial thật với skill mẫu `csv-summary` và cấu hình `~/.pi/agent` (provider `local-proxy` qua `host.docker.internal`): model chạy `validate.sh` → `summarize.mjs` → ghi `summary.md`, 2 check đạt, ~9 giây, không còn container.
- Thêm vào server (module `server`, ngoài phạm vi ban đầu nhưng plan có ghi API): `POST /api/maintenance/cleanup`, janitor khởi động + 10 phút, `ctx.activeRuns`.
- Điều chỉnh: dùng `--no-session` (log JSON đã đủ), xóa thư mục `stage/` ngay sau khi copy vì chứa credential.

2026-12-01 (xử lý feedback review):
- `trial.ts`: staging luôn xóa; `docker rm` trả false hoặc ném lỗi thì trial không còn `ok` (ghi `Không xóa được container`). `docker.removeImage` trả boolean, janitor chỉ đếm image xóa được và tiếp tục tag còn lại. Live test đòi `status: ok`.
- `npx vitest run packages/runner`: 20/20 đạt (gồm test janitor đếm image).
- Chưa làm: cờ `--keep`/giữ một tag cũ (README ghi rõ); kiểm tra janitor đua với run mới ở `apps/server/src/services/maintenance.ts` (ngoài phạm vi nhóm B); live test chưa chạy lại; timeout 5s trên Docker thật.

## Feedback

### Code review (2026-12-01)

Kết luận: cần xử lý feedback và chạy lại regression test trước khi duyệt.

- **A. Thay đổi code — Nghiêm trọng:** `packages/runner/src/trial.ts:157` bỏ qua kết quả `false` từ `docker.rm`, nên trial có thể trả `ok` dù container còn tồn tại. Nếu lệnh ném lỗi, bước xóa staging trong `finally` cũng bị bỏ qua. Tách việc xóa staging khỏi kết quả Docker, xử lý hoặc báo rõ lỗi xóa container và thêm test cho hai nhánh này.
- **B. Logic — Nên sửa:** `packages/runner/src/janitor.ts:59` tăng bộ đếm ngay cả khi Docker từ chối xóa image. `packages/runner/src/docker.ts:53` bỏ qua exit code của `image rm`. Dùng kết quả xóa để chỉ đếm image đã xóa thành công và tiếp tục xử lý các tag còn lại. Ngoài ra, bộ lọc hiện chỉ giữ tag hiện tại, trong khi thiết kế giữ thêm một tag cũ theo mặc định.
- **B. Logic — Nên sửa:** `apps/server/src/services/maintenance.ts:14` chụp danh sách run đang chạy trước khi chờ Docker liệt kê container. Nếu một run bắt đầu và tạo container trong khoảng đó, janitor có thể coi container mới là mồ côi. Kiểm tra trạng thái run tại thời điểm quyết định xóa và thêm test bắt đầu run trong lúc đang liệt kê container.
- **C. Tests:** `npx vitest run packages/runner apps/server/src/services/maintenance.test.ts` có 18 pass, 1 fail. Test mới `counts only images that Docker successfully removes` mong đợi 1, nhận 2. `npm run typecheck` pass. Live test với config live pass và sinh 37 event JSONL, có `agent_settled`, nhưng workspace snapshot thiếu `summary.md`. `packages/runner/src/trial.live.test.ts:39` chấp nhận cả `error` và thiếu assertion cho các check. Cần bắt buộc `status: ok` và xác nhận các check mong đợi đạt để kiểm tra luồng chạy thành công.
- **D. Trùng lặp:** Trial và janitor dùng chung wrapper Docker; `Docker.rm` đã có mẫu trả kết quả xóa để áp dụng cho image.
- **E. Tương đồng & tài liệu:** Đối chiếu nhãn, lệnh Pi, timeout và retention với runner README. Plan yêu cầu `--keep` và giữ một image cũ, còn luồng hiện tại luôn yêu cầu Docker xóa container và chỉ giữ tag đang cấu hình. Cần đối chiếu lại hành vi với thiết kế trước khi duyệt.
- **F. Checklist kiểm thử:** 1/2. Trial Docker thật sinh log trong thư mục tạm do live test tạo và `docker ps -a --filter label=agent-evals.run` rỗng sau khi chạy. Nhánh timeout 5 giây đã pass bằng Docker giả, chưa xác minh timeout 5 giây trên Docker thật.

## Checklist kiểm thử

- [ ] Chạy một trial thật → có log trong `.tmp/runs/`, không còn container.
- [ ] Ép timeout 5 giây → trial `timeout`, container vẫn bị xóa.
