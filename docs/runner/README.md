---
type: reference
description: "Runner: image Docker có Pi + pi-ext, vòng đời container của một trial, janitor dọn dẹp."
---

# Runner

Code: `packages/runner/`, template `runner/docker/Dockerfile.pi-runner.tpl`. Mọi lệnh Docker đi qua lớp `Docker` (CLI `docker`, mảng tham số, không shell); test thay `exec` bằng bản giả.

## Image

- Dockerfile sinh từ template + `runner.json`: `baseImage`, `aptPackages`, mỗi dòng `installCommands` thành một `RUN`.
- Mặc định: `node:24-bookworm-slim`, `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@<piVersion>`, `pi install git:github.com/tomsej/pi-ext@<commit>` (commit ghim trong `src/defaults.ts`).
- Tag `agent-evals/pi-runner:<sha256(Dockerfile)[:12]>`: chỉ đổi khi nội dung build đổi.
- Bước cuối ghi `/opt/agent-evals/pi-version` và `/opt/agent-evals/image-settings.json` (danh sách package đã cài); `readImageMeta()` đọc lại và cache theo tag.
- `PI_SKIP_VERSION_CHECK=1`, `PI_TELEMETRY=0` trong image.

## Cấu hình Pi trong container

`stageAgentDir()` dựng thư mục agent tạm từ `data/config/pi/` rồi `docker cp <dir>/. /root/.pi/agent`: `settings.json` của người dùng với `packages` thay bằng package của image, `models.json` (đổi localhost khi `rewriteLocalhost`), `auth.json` nếu có. `env.json` truyền bằng `docker exec -e`. Không mount `~/.pi/agent` của máy.

## Kiểm tra cấu hình

`verifyConfig()`: Docker daemon → image tồn tại → container tạm → `pi --version` → `pi list` (lỗi nếu không thấy pi-ext) → `pi --list-models <model>` (model = `runner.model` hoặc `defaultModel`; không tốn token, lỗi nếu model không có trong danh sách) → (tùy chọn) `pi -p --mode json "Reply with exactly: OK"`. Mỗi bước trả lệnh, exit code và 50 dòng output cuối; container luôn bị xóa. Job verify ở server che giá trị bí mật đã biết (`env.json`, `auth.json`) khỏi log và kết quả, và đưa exit code vào thông báo lỗi.

## Một trial (`runTrial`)

Bố cục trong container:

```text
/root/.pi/agent/                 settings.json, models.json, auth.json (từ data/config/pi)
/root/.pi/agent/skills/<skill>/  skill cần test (Pi tự phát hiện)
/workspace/                      workspace của case + workspaceOverride của prompt; git init để xem thay đổi
/eval/checks/                    script kiểm tra của case
```

1. `docker create` với nhãn `agent-evals.run`, `agent-evals.trial`, `agent-evals.created`, `--memory`, `--cpus`.
2. `docker cp` cấu hình, skill, workspace, checks (dựng sẵn trong `stage/` rồi copy, xóa `stage/` ngay sau đó vì chứa credential).
3. `docker exec pi -p --mode json --no-session [--model] [--thinking <thinking>] [piArgs] -- "<prompt>"`, env từ `env.json`. Stdout → `.tmp/runs/<runId>/<trialId>/events.jsonl`, stderr → `stderr.log`.
4. Timeout (`limits.timeoutSec`): hủy `docker exec` phía host không dừng process trong container, nên `pkill -KILL -f bin/pi` rồi vẫn chạy check.
5. Check `file_exists`, `file_contains`, `command` chạy trong `/workspace`; `workspace-changes.txt` (git status + diff stat) và bản sao `/workspace` để xem lại.
6. `docker rm -f` trong `finally`. Hủy run: dừng ngay, không chạy check.

Trạng thái: `ok`, `timeout`, `error` (pi exit ≠ 0 hoặc lỗi hạ tầng), `cancelled`.

## Dọn dẹp (`cleanup`)

Server chạy janitor khi khởi động và mỗi 10 phút; nút "Dọn ngay" ở Settings gọi `POST /api/maintenance/cleanup` (thêm xóa image runner khác tag hiện tại; chỉ đếm image Docker thực sự xóa được, image đang dùng bị bỏ qua). Container sau trial: `docker rm` thất bại thì trial không báo `ok` mà ghi lỗi `Không xóa được container`; staging luôn được xóa. Chưa làm: cờ `--keep` và giữ thêm một tag cũ..

- Container có nhãn `agent-evals.run` không thuộc run đang chạy, hoặc quá `retention.containerMaxAgeMin`.
- `.tmp/runs/*` quá `retention.tmpDays`, `.tmp/jobs/*` quá `retention.jobDays` (trừ run/job đang chạy).
- Bản ghi job phụ trợ quá hạn; job `run` và dữ liệu report trong SQLite được giữ.

## Kiểm thử

```sh
npx vitest run packages/runner
npx vitest run --config vitest.live.config.ts packages/runner   # cần Docker + mạng; trial live dùng ~/.pi/agent, LIVE_PI_MODEL=provider/id để chọn model
```

## Tắt thinking và gói `pi-coding-agent-eval`

`runner.json` có trường `thinking` (`off`, `minimal`, … `max`; để trống = mặc định của model), truyền cho Pi bằng `--thinking`. `off` giảm token và số request nên ít chạm rate limit hơn. Nếu `piArgs` đã có `--thinking` thì trường này bị bỏ qua.

Khảo sát 2026-12-02: không cài [`pi-coding-agent-eval`](https://github.com/alexshpunt/pi-coding-agent-eval) vào image mặc định.

- `pi install npm:pi-coding-agent-eval@0.1.1` **lỗi** trong image (phụ thuộc `node-pty` cần biên dịch native, image không có công cụ build).
- Manifest `pi` của gói chỉ khai báo `skills`, không khai báo extension, nên cài được cũng không tự nạp `disable-thinking`; phải nạp bằng `pi -e <đường dẫn>/disable-thinking.js`.
- Cài thủ công bằng `npm install --ignore-scripts` (254 gói, khoảng 1 phút) thì Pi 1.6.1 nạp được tệp extension qua `-e` mà không báo lỗi tải, nhưng gói yêu cầu peer Pi `^0.84.0` và chưa kiểm chứng tác dụng thật vì cần gọi model.
- Cờ `--thinking off` có sẵn ở Pi 1.6.1 nên đủ dùng.
