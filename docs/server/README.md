---
type: reference
description: "Server agent-evals: API Hono, SQLite, job nền, điều phối run."
---

# Server

Code: `apps/server/`. Chạy bằng `tsx` trên Node 24, nghe `127.0.0.1:${AGENT_EVALS_PORT}` (mặc định 4317). Khi có `apps/web/dist`, server phục vụ luôn UI.

## Cấu hình

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `AGENT_EVALS_PORT` | `4317` | Cổng HTTP |
| `AGENT_EVALS_DATA_DIR` | `./data` | Dữ liệu người dùng: `app.db`, `config/pi/`, `skills/`, `testsuites/` |
| `AGENT_EVALS_TMP_DIR` | `./.tmp` | Log job (`jobs/`) và trial (`runs/`) |

Đường dẫn tương đối tính từ gốc repo, chỉ tính ở `apps/server/src/paths.ts`. Cả `data/` và `.tmp/` bị ignore: chỉ code được commit.

## Cấu hình Pi (`data/config/pi/`)

| Tệp | Nội dung |
| --- | --- |
| `settings.json` | Settings của Pi (provider, model, compaction…). `packages` bị thay bằng danh sách package đã cài trong image khi copy vào container, để Pi không tự cài package thiếu lúc khởi động |
| `models.json` | Custom provider/model. Khi `rewriteLocalhost` bật, URL `localhost`/`127.0.0.1` đổi thành `host.docker.internal` |
| `auth.json` | Credential Pi, quyền 0600. API chỉ trả `{ present }` |
| `env.json` | Biến môi trường truyền vào `docker exec -e`, quyền 0600. API chỉ trả tên biến |
| `runner.json` | Cấu hình image và chạy (schema `runnerConfig`); thiếu thì dùng `defaultRunnerConfig()` |

"Nhập từ host" copy `settings.json`, `models.json` (và `auth.json` khi chọn) từ `~/.pi/agent` (hoặc `PI_CODING_AGENT_DIR`), đồng thời ghim phiên bản Pi trong `runner.json` theo `pi --version` của máy.

## API

| Route | Việc |
| --- | --- |
| `GET /api/system` | Docker và phiên bản `pi`, `claude`, `codex` trên máy |
| `GET/PUT /api/settings` | Đọc/ghi cấu hình Pi (`piConfigUpdate`) |
| `POST /api/settings/import-host` | `{ includeAuth }` |
| `POST /api/settings/build` | Job `image-build`, `{ noCache }` |
| `POST /api/settings/verify` | Job `verify`, `{ probeModel }` |
| `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/jobs/:id/events` (SSE), `GET /api/jobs/:id/log`, `POST /api/jobs/:id/cancel` | Job nền |

## Skills (`data/skills/<name>/`)

`POST /api/skills` nhận multipart: `zip` (một .zip) hoặc `files` + `paths` (JSON mảng đường dẫn tương đối từ `webkitRelativePath`). `?overwrite=1` để ghi đè.

- Bỏ `__MACOSX`, `.DS_Store`, `.git`; bỏ thư mục bọc ngoài chung nếu `SKILL.md` không ở gốc.
- Từ chối đường dẫn tuyệt đối hoặc chứa `..`; giới hạn 20 MB và 2000 tệp.
- `SKILL.md` phải có front matter `name` (kebab-case, là tên thư mục) và `description` (thiếu thì Pi không nạp skill). Cảnh báo khi `disable-model-invocation: true` hoặc description quá ngắn.
- Ghi vào `.upload-<uuid>` rồi `rename`, không có skill dở dang.
- `hash` = sha256 (16 ký tự) của mọi tệp, dùng để cache bước process và tách phiên bản skill trong report.

Route khác: `GET /api/skills`, `GET /api/skills/:name`, `GET /api/skills/:name/file?path=`, `DELETE /api/skills/:name`.

## Test suites (`data/testsuites/`)

Route: `GET /api/suites?skill=`, `GET /api/suites/:id`, `GET /api/suites/:id/file?path=`, `PUT /api/suites/:id` (sửa tay `index.json`, phải hợp lệ), `DELETE /api/suites/:id`, `POST /api/suites/generate` (job `suite-gen`, body `{ skill, cli: "claude"|"codex", request, count? }`).

Luồng tạo suite (`services/suiteGenerator.ts`):

1. Dựng staging `.tmp/jobs/<id>/staging/`: `skill/` (bản sao), `example/` (suite mẫu), `GUIDE.md` (`src/prompts/suite-guide.md`), `SCHEMA.json` (JSON Schema `testCase`), `out/`.
2. Chạy CLI với cwd = staging, quyền ghi chỉ trong staging (Claude `--tools Read,Write,Edit,Glob,Grep --permission-mode acceptEdits`, Codex `-s workspace-write`).
3. Validate `out/*/index.json`. Còn case lỗi → gọi CLI thêm một lần kèm danh sách lỗi.
4. Case hợp lệ chuyển vào `data/testsuites/`; trùng tên thì đổi `case` thành `<case>-2`… (giữ quy tắc thư mục = `skill-case`). Thiếu `workspace/` thì tạo rỗng và ghi cảnh báo.

## Agent CLI (`src/agents/`)

| CLI | Lệnh | Kết quả cuối |
| --- | --- | --- |
| Claude Code | `claude -p --output-format stream-json --verbose --no-session-persistence --strict-mcp-config --tools … --permission-mode … [--append-system-prompt] [--json-schema]`, prompt qua stdin | Sự kiện `result` (`result`, `structured_output`) |
| Codex | `codex exec --json --ephemeral --skip-git-repo-check -C <cwd> -s workspace-write\|read-only -o <file> [--output-schema <file>] -`, prompt qua stdin | Tệp `-o` |

Log thô của CLI lưu `.tmp/jobs/<id>/agent-*.jsonl`. `extractJson()` lấy JSON từ câu trả lời (bỏ code fence).

## Job nền

`JobManager` (`src/jobs/`) chạy hàm async trong process server, tách khỏi request: đóng tab hay chuyển trang không dừng job. Trạng thái lưu bảng `jobs`; 200 dòng log cuối giữ trong bản ghi, log đầy đủ ở `.tmp/jobs/<id>/output.log`. Giới hạn đồng thời theo loại (`DEFAULT_LIMITS`). Hủy job gọi `AbortSignal`; process con nhận SIGTERM rồi SIGKILL sau 5 giây. Server khởi động lại → job đang chạy thành `failed`.

## Quyết định

- SQLite qua `node:sqlite` (không thêm phụ thuộc). Migration là danh sách SQL trong `src/db/migrations.ts`, chỉ thêm vào cuối; `PRAGMA user_version` ghi số migration đã chạy.
- Route nhận `AppContext` (`paths`, `db`) để test tạo context cô lập bằng `createTestContext()`.
- Lỗi nghiệp vụ ném `HttpError(status, message, details)`; body sai schema trả 400 với danh sách `{ path, message }`.

## Kiểm thử

```sh
npm test
npm run typecheck
```
