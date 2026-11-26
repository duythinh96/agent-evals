---
title: "Job nền và tạo test suite bằng Claude/Codex"
description: "JobManager chạy process tách khỏi request, adapter Claude Code/Codex, trang Test suites với danh sách, textbox, chọn CLI, Submit và tiến độ."
state: reviewable
status: idle
modules: [server, web]
depends_on: ["00004", "00006"]
---

# Job nền và tạo test suite bằng Claude/Codex

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md). Tính năng 3.

## Yêu cầu

Trang Test suites: phía trên là danh sách `testsuites/` (lọc theo skill, mở xem `index.json`), phía dưới là textbox mô tả + chọn skill + chọn CLI (`claude` | `codex`) + Submit. Job chạy nền ở server; đóng tab hay chuyển trang vẫn chạy, quay lại thấy tiến độ/kết quả. Kết quả là một hoặc nhiều thư mục `data/testsuites/<skill>-<case>/` hợp lệ.

## Khảo sát

- `claude -p "<prompt>" --output-format stream-json --verbose --permission-mode acceptEdits --add-dir <dir> --append-system-prompt <text>` (Claude Code 2.1.332).
- `codex exec --json -C <dir> -s workspace-write --skip-git-repo-check -o <file> "<prompt>"` (Codex 0.172.0).

## Liên quan

- Schema `testCase`, `job` ở [00004](00004-hop-dong-du-lieu-va-cham-diem.md). JobManager được dùng lại ở [00010](00010-sinh-prompt-theo-loai.md), [00011](00011-trang-test-va-dieu-phoi-run.md) và có thể ở [00005](00005-settings-pi-va-image-docker.md).

## Thiết kế & quyết định

### JobManager

- Job = `{ id, kind, status: queued|running|succeeded|failed|cancelled, createdAt, progress, logTail, result, error }`, lưu bảng `jobs` trong SQLite; log đầy đủ ở `.tmp/jobs/<id>/output.jsonl`.
- Chạy bằng `child_process.spawn` (không `shell`), process chết theo server; khi server khởi động lại, job `running` cũ chuyển `failed` với lý do “server restart”.
- Giới hạn song song theo `kind` (mặc định 2 job agent CLI). Hủy job: `SIGTERM` rồi `SIGKILL` sau 10s.
- API: `POST /api/jobs/…`, `GET /api/jobs?kind=`, `GET /api/jobs/:id`, `GET /api/jobs/:id/events` (SSE), `POST /api/jobs/:id/cancel`.

### Adapter agent CLI

`AgentCli.run({ cwd, prompt, systemPrompt, schemaFile?, timeoutSec }) → stream event + finalText`. Hai bản `claudeCli`, `codexCli`; đọc event JSONL để báo tiến độ (tool đang dùng, tệp đang ghi).

### Luồng tạo suite

1. Tạo staging `.tmp/jobs/<id>/staging/`, copy skill vào `staging/skill/` (chỉ đọc), viết `staging/SCHEMA.json` (JSON Schema `testCase`) và `staging/GUIDE.md` (định dạng thư mục, loại prompt, ví dụ, quy tắc: mỗi case một thư mục `<skill>-<case>`, `prompt` bắt buộc, workspace nhỏ, check tất định).
2. Chạy CLI với cwd = `staging/out/`, prompt = mô tả của người dùng + chỉ dẫn.
3. Validate mọi `out/*/index.json`. Lỗi → job `failed`, giữ staging để xem; tùy chọn tự gửi lại lỗi cho CLI một lần (`--continue` / `codex exec resume`) — mặc định bật 1 lần sửa.
4. Hợp lệ → di chuyển vào `data/testsuites/`; trùng tên thì thêm hậu tố `-2`, không ghi đè.

## Steps

### Step 1: JobManager

- **Files:** `apps/server/src/jobs/{jobManager,jobStore}.ts` (`jobStore` dùng SQLite, migration bảng `jobs`), routes `jobs.ts`, test với process giả (`node -e`) và DB `:memory:`.
- **Xong khi:** Test: chạy, log, hủy, restart đánh dấu failed, giới hạn song song.

### Step 2: Adapter Claude/Codex

- **Files:** `apps/server/src/agents/{claudeCli,codexCli,types}.ts`, test parse stream từ fixture JSONL ghi sẵn; `agents.live.test.ts` gọi thật.
- **Xong khi:** Fixture parse đúng final text và sự kiện tool.

### Step 3: Generator suite

- **Files:** `apps/server/src/services/suiteGenerator.ts`, `apps/server/src/prompts/suite-guide.md`, routes `POST /api/suites/generate`, `GET /api/suites`, `GET /api/suites/:id`, `DELETE /api/suites/:id`.
- **Xong khi:** Với adapter giả ghi ra suite hợp lệ/không hợp lệ, kết quả đúng như luồng.

### Step 4: UI Test suites

- **Files:** `apps/web/src/pages/TestSuites.tsx`, `components/JobPanel.tsx` (dùng chung: trạng thái, spinner, log tail, hủy).
- **Xong khi:** Submit → spinner → chuyển trang → quay lại vẫn thấy job; xong thì danh sách tự cập nhật.

### Step 5: Tài liệu

- **Files:** `docs/server/README.md` (JobManager, adapter, cờ CLI), `docs/contracts/test-suite-format.md` (cách agent tạo suite).

## Tests

```sh
npm test -w apps/server
npx vitest run apps/server/src/agents/agents.live.test.ts   # cần claude/codex đã đăng nhập
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Step 5
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Mặc định: CLI chạy với quyền ghi chỉ trong `staging/out/` (Claude `acceptEdits` + `--add-dir`, Codex `workspace-write`), không bypass sandbox.

## Kết quả kiểm tra của agent

2026-11-26:

- Step 1 (JobManager) đã làm trong 00005.
- Unit: parse stream Claude/Codex, tham số CLI theo mode, `extractJson`; tạo suite với agent giả: hợp lệ → chuyển vào `data/testsuites`, case lỗi → gọi sửa 1 lần rồi giữ case hợp lệ, trùng tên → `basic-2`, agent lỗi → job failed, skill không tồn tại → 404; sửa `index.json` có validate.
- Live: `agents.live.test.ts` pass với Claude Code 2.1.332 và Codex 0.172.0 (JSON có schema ở chế độ read).
- Chưa chạy tạo suite thật bằng CLI qua UI; sẽ kiểm ở bước đầu-cuối (00011).

## Feedback

## Checklist kiểm thử

- [ ] Chọn skill + Claude + mô tả → Submit → có ít nhất một thư mục suite hợp lệ.
- [ ] Lặp lại với Codex.
- [ ] Đóng tab giữa chừng, mở lại → job vẫn chạy/đã xong.
