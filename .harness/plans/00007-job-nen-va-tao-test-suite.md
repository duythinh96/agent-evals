---
title: "Job nền và tạo test suite bằng Claude/Codex"
description: "JobManager chạy process tách khỏi request, adapter Claude Code/Codex, trang Test suites với danh sách, textbox, chọn CLI, Submit và tiến độ."
state: direct
status: idle
modules: [server, web]
depends_on: ["00004", "00006"]
review: "0/3"
approve: false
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

- Nhóm C (2026-12-01): `npx vitest run apps/server/src/routes/suites` đạt 8/8. Sửa `apps/server/src/sse.ts`: stream SSE chờ ghi xong sự kiện cuối trước khi đóng, nên client mở stream sau khi job xong nhận đủ `status: succeeded` và kết quả. Sửa `validateOutput` (`suiteGenerator.ts`): `workspace` là tệp → case không hợp lệ, job `failed`, không publish suite.
- Chưa xác minh: tạo suite thật bằng Claude/Codex (hết hạn mức), thao tác trên trình duyệt.

2026-11-26:

- Step 1 (JobManager) đã làm trong 00005.
- Unit: parse stream Claude/Codex, tham số CLI theo mode, `extractJson`; tạo suite với agent giả: hợp lệ → chuyển vào `data/testsuites`, case lỗi → gọi sửa 1 lần rồi giữ case hợp lệ, trùng tên → `basic-2`, agent lỗi → job failed, skill không tồn tại → 404; sửa `index.json` có validate.
- Live: `agents.live.test.ts` pass với Claude Code 2.1.332 và Codex 0.172.0 (JSON có schema ở chế độ read).
- Chưa chạy tạo suite thật bằng CLI qua UI; sẽ kiểm ở bước đầu-cuối (00011).

## Feedback

### Code review (2026-12-01)

Kết luận **feedback**, checklist 0/3. Hai test hồi quy thuộc plan đang fail. Giữ nguyên code sản phẩm và checkbox.

- **A. Thay đổi code.** Nghiêm trọng ở `apps/server/src/services/suiteGenerator.ts:72`. Nếu CLI tạo một tệp tại đường dẫn `workspace`, validator vẫn đưa case vào danh sách hợp lệ và job báo `succeeded`. Runner cần một thư mục để dựng workspace cho trial. Kiểm tra kiểu và phạm vi của đường dẫn workspace trước khi publish, đưa case lỗi vào lượt sửa và yêu cầu pass test `fails without publishing a suite whose workspace is a file`.
- **B. Logic theo yêu cầu.** Nghiêm trọng ở `apps/server/src/sse.ts:13` và `apps/web/src/components/JobPanel.tsx:30`. Khi mở lại SSE sau lúc job hoàn tất, test nhận body rỗng. Handler kết thúc stream mà chưa đợi ghi snapshot terminal. Fallback GET chỉ cập nhật badge, nên có thể bỏ qua callback tải lại danh sách suite. Đợi gửi xong snapshot trước khi đóng SSE và xử lý trạng thái terminal nhất quán ở SSE lẫn GET. Yêu cầu pass test `returns the completed suite job to a client that opens a new stream` và xác minh danh sách cập nhật khi quay lại trang. Nên sửa ở `apps/web/src/pages/TestSuites.tsx:105`. Năm job mới nhất có thể che job cũ vẫn đang chạy khi nhiều job mới bị hủy. Lấy toàn bộ job đang hoạt động và giới hạn riêng lịch sử đã hoàn tất.
- **C. Tests.** `npm test -w apps/server` thiếu script trong workspace. Dùng `npm test -- apps/server` từ gốc, 55 pass, 11 fail. Hai fail thuộc plan nêu trên. Chín fail còn lại thuộc skills, reports và run orchestration. `npm run typecheck` báo hai nơi gọi `RunsRepo.saveTrial` sai số đối số ở `reports.test.ts:24` và `runOrchestrator.ts:213`, ngoài phạm vi 00007. `npm run build` pass. `npm run test:live -- apps/server/src/agents/agents.live.test.ts` pass 2/2 ở chế độ đọc. Test mới `retries once and fails when the agent produces no cases` pass, xác nhận retry đúng một lần rồi fail và danh sách suite vẫn rỗng.
- **D. Tái sử dụng.** Generator dùng registry CLI, schema và JobManager dùng chung. Trang dùng `JobPanel` thay vì tự triển khai SSE. Sửa lỗi snapshot ở handler SSE dùng chung.
- **E. Thiết kế và tài liệu.** Nên sửa ở `apps/server/src/services/suiteGenerator.ts:121` và `apps/server/src/agents/claudeCli.ts:40`. Plan yêu cầu ghi giới hạn ở `staging/out/` và bản sao skill chỉ đọc, nhưng CLI chạy từ staging với chỉ dẫn bằng prompt để giới hạn ghi trong `out/`. Cần thực thi giới hạn quyền ghi và kiểm tra bằng test, hoặc chốt lại yêu cầu. Code và README server cũng dùng thời hạn SIGKILL 5 giây, plan ghi 10 giây. Đồng bộ quyết định và sửa lệnh kiểm thử trong plan.
- **F. Checklist.** Claude Submit và Codex Submit qua UI chưa xác minh. Luồng đóng tab/mở lại có lỗi tái hiện ở SSE khi job đã hoàn tất. Điểm 0/3.

## Checklist kiểm thử

- [ ] Chọn skill + Claude + mô tả → Submit → có ít nhất một thư mục suite hợp lệ.
- [ ] Lặp lại với Codex.
- [ ] Đóng tab giữa chừng, mở lại → job vẫn chạy/đã xong.
