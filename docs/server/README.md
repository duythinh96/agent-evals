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

Secret trong `settings.json`/`models.json` (chuỗi có khóa chứa key, token, secret, password, authorization, credential) trả về UI dạng `********`; khi lưu, giá trị `********` được thay lại bằng secret cũ (`maskSecrets`/`restoreSecrets`).

"Nhập từ host" copy `settings.json`, `models.json` (và `auth.json` khi chọn) từ `~/.pi/agent` (hoặc `PI_CODING_AGENT_DIR`), đồng thời ghim phiên bản Pi trong `runner.json` theo `pi --version` của máy.

## API

| Route | Việc |
| --- | --- |
| `GET /api/system` | Docker, phiên bản `pi`, `claude`, `codex` trên máy và `claudeEval` (Claude Code có lệnh `plugin eval` không) |
| `GET/PUT /api/settings` | Đọc/ghi cấu hình Pi (`piConfigUpdate`) |
| `POST /api/settings/import-host` | `{ includeAuth }` |
| `POST /api/settings/build` | Job `image-build`, `{ noCache }` |
| `POST /api/settings/verify` | Job `verify`, `{ probeModel }` |
| `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/jobs/:id/events` (SSE), `GET /api/jobs/:id/log`, `POST /api/jobs/:id/cancel` | Job nền |

## Skills (`data/skills/<name>/`)

`POST /api/skills` nhận multipart: `zip` (một .zip) hoặc `files` + `paths` (JSON mảng đường dẫn tương đối từ `webkitRelativePath`). `?overwrite=1` để ghi đè.

- Bỏ `__MACOSX`, `.DS_Store`, `.git`; chỉ bỏ thư mục bọc ngoài khi mọi tệp nằm dưới cùng một thư mục và `SKILL.md` không ở gốc. Thiếu `SKILL.md` → 400 "Không thấy SKILL.md…".
- Từ chối đường dẫn tuyệt đối hoặc chứa `..`, đường dẫn đích trùng nhau (sau chuẩn hóa) và zip chứa symlink.
- Giới hạn 20 MB và 2000 tệp: kiểm `Content-Length` trước khi parse multipart; với zip, kiểm số entry và tổng dung lượng khai báo trước khi giải nén.
- `SKILL.md` phải có front matter `name` (kebab-case, là tên thư mục) và `description` (thiếu thì Pi không nạp skill). Cảnh báo khi `disable-model-invocation: true` hoặc description quá ngắn.
- Ghi vào `.upload-<uuid>` rồi `rename`, không có skill dở dang. Ghi đè giữ bản cũ ở `.backup-<uuid>` đến khi bản mới vào chỗ; lỗi thì khôi phục.
- `hash` = sha256 (16 ký tự) của mọi tệp, dùng để cache bước process và tách phiên bản skill trong report.

Route khác: `GET /api/skills`, `GET /api/skills/:name`, `GET /api/skills/:name/file?path=`, `DELETE /api/skills/:name`.

## Test suites (`data/testsuites/`)

Route: `GET /api/suites?skill=`, `GET /api/suites/:id`, `GET /api/suites/:id/file?path=`, `PUT /api/suites/:id` (sửa tay `index.json`, phải hợp lệ), `DELETE /api/suites/:id`, `POST /api/suites/generate` (job `suite-gen`, body `{ skill, cli: "claude"|"codex", request, count? }`).

Luồng tạo suite (`services/suiteGenerator.ts`):

1. Dựng staging `.tmp/jobs/<id>/staging/`: `skill/` (bản sao), `example/` (suite mẫu), `GUIDE.md` (`src/prompts/suite-guide.md`), `SCHEMA.json` (JSON Schema `testCase`), `out/`.
2. Chạy CLI với cwd = staging, quyền ghi chỉ trong staging (Claude `--tools Read,Write,Edit,Glob,Grep --permission-mode acceptEdits`, Codex `-s workspace-write`).
3. Validate `out/*/index.json`. Còn case lỗi → gọi CLI thêm một lần kèm danh sách lỗi.
4. Case hợp lệ chuyển vào `data/testsuites/`; trùng tên thì đổi `case` thành `<case>-2`… (giữ quy tắc thư mục = `skill-case`). Thiếu `workspace/` thì tạo rỗng và ghi cảnh báo.

## Bước process (`services/steps.ts`, bảng `skill_steps`)

Cache theo `(skill, hash)`. Thứ tự: cache → parser tất định (`stepsParser.ts`) → agent CLI (chỉ đọc, schema `extractedSteps`).

- Parser lấy danh sách đánh số đầu tiên ≥ 2 mục (ưu tiên dưới heading Steps/Workflow/Bước/Quy trình, bỏ code fence). Mỗi mục: script trong `code` → `bash`; tệp + động từ ghi → `write|edit`; tệp + động từ đọc → `read`; lệnh trong `code` → `bash`; "reply/trả lời…" bị bỏ. Có mục không ánh xạ được → trả null.
- Mặc định `strict`; `partial` khi skill ghi "any order"/"không cần theo thứ tự".
- Upload skill chỉ chạy parser (miễn phí). Agent CLI chạy khi bấm trên trang Skill hoặc lúc TEST nếu chưa có bước.
- `normalizeRegexes` gộp backslash escape thừa mà agent hay sinh ra.
- Route: `GET/PUT /api/skills/:name/steps`, `POST /api/skills/:name/steps/extract` (`{ cli: "parser"|"claude"|"codex" }`, job `steps-extract`).

## Sinh prompt (`services/promptGenerator.ts`)

Mỗi lần TEST, mỗi case: gửi SKILL.md, prompt gốc, `promptGeneration`, danh sách tệp workspace và hướng dẫn từng loại (`src/prompts/prompt-guide.md`) cho Claude/Codex ở chế độ chỉ đọc với schema `generatedPrompts`.

- Số lượng theo loại người dùng chọn, lọc theo `allowedCategories` của case.
- Loại bỏ: paraphrase/noisy/vague nhắc tên skill, loại khác bắt đầu `/skill:`, trùng lặp. `explicit` tự thêm tiền tố `/skill:<name>`. `expectTrigger` gán theo loại, không tin agent.
- Thiếu thì hỏi lại một lần (kèm danh sách đã có), vẫn thiếu thì ghi cảnh báo.
- Chế độ `seed`: không gọi agent; dùng prompt gốc (canonical) và `/skill:<name> <prompt gốc>` (explicit).

## Run (`services/runOrchestrator.ts`, bảng `runs`, `trials`, `prompt_sets`)

`POST /api/runs` body `{ suites[], categories: { loại: số }, repeats, generator: "claude"|"codex"|"seed", stepsExtractor?, model?, concurrency?, rateLimitSec? (10|20|30|60), thinking? (off|minimal|low|medium|high|xhigh|max, mặc định theo Settings), reusePromptsFrom?, claudeEval? { enabled, runs (1–5), maxCostUsd, model? }, summaryCli? (claude|codex|off, mặc định claude) }` → một job `run` cho cả lô, mỗi skill một `runId` (chung `batchId`). Trả `{ job, runs }` ngay.

Luồng mỗi run:

1. Kiểm tra Docker, image hiện tại (thiếu → lỗi "Build image"), đọc meta image.
2. Bước process: cache/parser/agent (`stepsExtractor` hoặc CLI sinh prompt); lỗi → Process N/A, run vẫn chạy.
3. Sinh prompt cho từng case, lưu `prompt_sets`.
4. Trial = case × prompt × lặp, chạy song song tối đa `concurrency` (`pool`). Giới hạn tốc độ: sau mỗi test xong, worker nghỉ `rateLimitSec` giây (chỉ nhận 10, 20, 30 hoặc 60; mặc định theo `rateLimitSec` trong runner.json, 10s) rồi mới chạy test tiếp; không nghỉ sau test cuối. Lỗi tạm thời 429, 502, 503 (hoặc thông báo rate limit / Bad Gateway / Service Unavailable) không bị tính là fail: chờ đúng `rateLimitSec` giây rồi chạy lại cùng trial, tối đa `transientRetries` lần (mặc định 5). Hết lượt thì trial ghi `error` (lỗi hạ tầng) và bị loại khỏi điểm Success, Process, Trigger, Robustness, Consistency; run không còn trial chấm được thì không có điểm tổng và hạng. Tiến độ job có `progress.wait { until, reason }` để UI đếm ngược.
5. `scoreRun` → cập nhật `runs` (`env.model` lấy từ log Pi). Hủy: không nhận trial mới, trial đang chạy dừng, run `cancelled` giữ phần đã có.

Trial khóa theo `(run_id, id)`: chạy lại cùng case không ghi đè run khác. `reusePromptsFrom` (runId) dùng lại bộ prompt đã lưu, không gọi CLI sinh prompt (prompt set `generator: "reuse"`). Job bị hủy khi còn chờ hoặc server khởi động lại giữa chừng đều đưa run về `cancelled`/`failed`. Pool worker đợi mọi trial đang chạy xong trước khi chốt điểm; khi run kết thúc, container còn sót của run bị xóa ngay (log/tệp tạm giữ theo retention). Sinh prompt chạy trong job `run` (không có job `prompt-gen` riêng). `env.piExtCommit` ghi commit pi-ext thực tế của image.

Run `succeeded` tự xếp một job `summary` cho từng skill (xem [Summary và Claude eval](#summary-và-claude-eval)); `claudeEval` bật mà máy thiếu `claude plugin eval` thì `POST /api/runs` trả 400.

Route khác: `GET /api/runs?skill=&limit=` hoặc `?active=1` (mọi run đang chờ/chạy), `GET /api/runs/:id` (run + prompt sets + trials + `matrix` case × loại prompt), `POST /api/runs/:id/cancel`, `DELETE /api/runs/:id`, `GET /api/runs/:id/trials/:trialId`, `GET /api/runs/:id/trials/:trialId/log?file=events|stderr|changes` (404 khi `.tmp` đã dọn), `GET /api/runs/:id/records` (bảng record chung), `POST /api/runs/:id/claude-eval` (chạy Claude eval cho run đã xong rồi viết lại summary; body `{ claudeEval?, summaryCli? }`).

## Report

`GET /api/reports/:skill/summary?runId=` (summary mới nhất kèm run và record; `summary: null` khi chưa có), `POST /api/reports/:skill/summary` (`{ runId?, cli? }`, job `summary` viết lại summary, không chạy lại test hay Claude eval), `GET /api/reports` (mỗi skill: run gần nhất xong, số run, tổng chi phí), `GET /api/reports/:skill?limit=` (`aggregateSkill` trên toàn bộ lịch sử: điểm run gần nhất, điểm gộp mọi trial của các run đã xong, xu hướng; `runs` chỉ giới hạn danh sách hiển thị, kèm `runsTotal`). Run và trial dùng route chung `/api/runs/…`; UI `/reports/:skill/runs/:id` tự chuyển sang đúng skill của run, `GET /api/reports/runs/:id/trials.csv`.

## Summary và Claude eval

Sau mỗi run xong, job `summary` (`services/summaryGenerator.ts`, `finalizeRun`) chạy tuần tự: (1) chiếu trial Pi thành record chung, (2) tùy chọn Claude eval, (3) viết summary. Chạy riêng khỏi job `run` để không giữ chỗ của nó; `claude-eval` và `summary` mỗi loại tối đa 1 job vì mọi tiến trình `claude` dùng chung một rate limit. Chạy lại trial lỗi cũng xếp lại job này.

### Bảng record chung (`eval_records`)

Khóa `(run_id, source, case_id)`, cột `data` theo schema `evalRecord`. Nguồn `pi`: mỗi suite một dòng, `score` = tỉ lệ trial chấm được đạt Success; trial `error` (lỗi hạ tầng) không tính, suite toàn lỗi → `passed/score = null` (không đủ dữ liệu, không phải F). Nguồn `claude-eval`: điểm có skill, điểm không skill và chênh lệch. Ghi lại một nguồn thì thay toàn bộ dòng của nguồn đó trong run; xóa run xóa luôn record (cascade).

### Claude eval (`services/claudeEval.ts`, `claudeEvalExport.ts`)

Chạy `claude plugin eval` chỉ để **đánh giá**, mặc định tắt vì chạy model thật nên tốn tiền.

- Skill được sao vào `.tmp/jobs/<id>/claude-eval/<skill>/`, nơi dựng `evals/<case>/{prompt.md,case.yaml,graders/}` từ các suite của run. Không bao giờ ghi vào `data/skills/`; hash skill gốc kiểm trước và sau, đổi thì job `failed` và bỏ kết quả. Tiến trình chạy với `cwd` là thư mục job nên mọi tệp phụ rơi vào `.tmp`.
- Lệnh: `claude plugin eval <staging> --json … --output-dir … --report … --no-publish --runs N -j 1 --max-cost-usd X --threshold 0 --trust-plugin [--model]`. **Luôn `--no-publish`** (không đưa skill/prompt lên claude.ai); không bao giờ truyền `--scaffold`, `--allow-real-servers` hay `--allow-tools` (case chạy chỉ với Read, Glob, Grep, Skill). Chạm trần chi phí (exit 2) vẫn lấy kết quả một phần và ghi cảnh báo.
- Chuyển suite: check `output_matches` và `judge` thành grader `llm` mô tả bằng lời (regex nằm trong câu, judge của CLI chấm), mỗi grader một tệp; check `optional` có trọng số 0.5. Check `command`/`file_*` bị bỏ kèm cảnh báo (chạy trong container Pi, không có tương đương read-only). Suite có tệp trong `workspace/` bị bỏ cả case vì cần `--scaffold`. Prompt có dòng `---` được thay để không đóng khối cấu hình sớm. Không còn case nào → job lỗi.
- Kết quả đọc từ `--json` bằng schema lỏng (`claudeEvalResult`, chỉ khai báo trường dùng) nên đổi phiên bản CLI ít gây vỡ. Mẫu thật lưu ở `services/fixtures/claude-eval-result.json` (đã cắt bỏ log và đường dẫn).
- Cổng ra CLI là `ctx.claudeEval` (`supported()`, `run()`); test thay bằng bản giả. `supported()` kiểm `claude plugin eval --help` có `--no-publish`.

### Summary (`summaryBuilder.ts`, `summaryGenerator.ts`, `prompts/summary-guide.md`, bảng `skill_summaries`)

- Dữ liệu gói thành `INPUT.json` trong `.tmp/jobs/<id>/summary/` cùng bản sao `skill/` (không dán số liệu vào prompt): điểm, phân rã theo loại prompt/case, xu hướng, record hai nguồn, tối đa 4 trial trượt mỗi case (prompt, check trượt, bước process thiếu, tool call, câu trả lời cuối rút gọn), bước process kỳ vọng, trạng thái từng nguồn. Trial lỗi hạ tầng không được coi là bằng chứng về skill.
- Agent (Claude hoặc Codex) chạy chỉ đọc với `--json-schema` = `skillSummary`. Trả sai schema → hỏi lại một lần kèm lỗi; vẫn sai → bản ghi `failed` có lý do (không làm run `failed`).
- `skillMdQuote` phải có thật trong `SKILL.md` (so sau khi gộp khoảng trắng); không khớp thì bỏ trích dẫn, hạ `confidence` xuống `low` và ghi vào `warnings`.
- Run không có trial chấm được từ nguồn nào → `verdict: insufficient_data` mà không gọi agent.
- Claude eval lỗi (thiếu `plugin eval`, hết ngân sách, skill đổi giữa chừng…) không chặn summary: summary vẫn chạy với dữ liệu Pi và `sources.claudeEval.error` cho agent ghi vào `sourceNotes`.
- Khởi động lại server: summary đang `queued/running` thành `failed`.
- Chưa có: bộ nhớ đệm summary theo hash đầu vào (mỗi lần gọi là một bản ghi mới, lấy bản mới nhất) và kết quả lint trong đầu vào.

## Agent CLI (`src/agents/`)

| CLI | Lệnh | Kết quả cuối |
| --- | --- | --- |
| Claude Code | `claude -p --output-format stream-json --verbose --no-session-persistence --strict-mcp-config --tools … --permission-mode … [--append-system-prompt] [--json-schema]`, prompt qua stdin | Sự kiện `result` (`result`, `structured_output`) |
| Codex | `codex exec --json --ephemeral --skip-git-repo-check -C <cwd> -s workspace-write\|read-only -o <file> [--output-schema <file>] -`, prompt qua stdin | Tệp `-o` |

Schema output: Claude bỏ `$schema` (`forClaude`); Codex cần dạng strict (`forCodex`: mọi object `additionalProperties: false`, mọi khóa required, khóa tùy chọn thành `anyOf [x, null]`, bỏ `default`), kết quả bỏ null (`stripNulls`) trước khi parse.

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

## Kiểm tra skill (lint)

`GET|POST /api/skills/:name/lint` chạy `agent-skill-evals check <thư mục skill> --json` (CLI `dist/cli/init.mjs` của gói, spawn bằng `node`, không qua shell, timeout 20s, không gọi agent). Trả `{ ok, errors, warnings, items: [{ severity, id, message, fix?, file? }] }`. Chỉ giữ chẩn đoán `skill.*`; bỏ `test_pack.*`, `budget.*`, `routing.*` vì chúng kiểm Test Pack của promptfoo, app này tự sinh test. Gói là peer của `promptfoo` nhưng phần `check` không cần nó, nên cài với `--legacy-peer-deps` (không kéo `promptfoo`). Chạy qua `npx`/symlink bin thì CLI không in gì, vì vậy luôn gọi trực tiếp tệp `.mjs`. Mã: `apps/server/src/services/skillLint.ts`.

### Chạy lại trial lỗi

`POST /api/runs/:id/rerun-errors` → 202 `{ job, run }`. Chỉ cho run đã kết thúc có trial `error` (404 không có run, 409 đang chạy hoặc thiếu bộ prompt đã lưu, 400 không có trial lỗi). Job `run` chạy lại đúng các trial lỗi bằng bộ prompt đã lưu của run, dùng cùng `rateLimitSec`, retry lỗi tạm thời và đồng thời của run; kết quả ghi đè trial cũ trong cùng run (cùng `trialId`), rồi điểm, `totals` và `env.model` được tính lại trên toàn bộ trial. Run chuyển `running` trong lúc chạy; lỗi hoặc hủy thì khôi phục trạng thái cũ (lỗi ghi vào `run.error`).
