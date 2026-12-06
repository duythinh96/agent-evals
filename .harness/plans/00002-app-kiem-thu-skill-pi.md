---
title: "App kiểm thử skill cho Pi (plan tổng)"
description: "Plan tổng: app local tạo test suite bằng Claude/Codex, chạy skill trong Docker với Pi + pi-ext, chấm điểm và tổng hợp report theo skill."
state: direct
status: idle
modules: [root, contracts, server, web, runner, evaluator]
depends_on: []
review: "0/3"
approve: false
---

# App kiểm thử skill cho Pi (plan tổng)

Plan tổng chỉ chia đầu mục, chốt kiến trúc và hợp đồng chung. Việc triển khai nằm ở các plan con 00003–00012 (00013 là mở rộng tùy chọn). Plan này `done` khi 00003–00012 `done`.

## Yêu cầu

App web chạy local để kiểm thử một skill của Pi (agent `pi`), môi trường có cài extension **pi-ext** (`git:github.com/tomsej/pi-ext`).

Tính năng tối thiểu:

1. **Settings Pi**: nhập settings, đường dẫn và lệnh cài đặt rồi lưu thành cấu hình local (`data/config/pi/`, không commit).
2. **Upload skill** vào một thư mục (`data/skills/<name>/`).
3. **Tạo test suite** bằng agent CLI (Claude Code, Codex). Trên là danh sách `data/testsuites/`, dưới là textbox + chọn CLI + Submit. Job chạy ở process riêng phía server, đóng hoặc chuyển trang không làm mất job. UI hiển thị loading/tiến độ.
4. **Trang Test**: lọc theo skill, chọn một hoặc nhiều case, chọn số prompt cho mỗi loại prompt, nhấn TEST.
5. **Quy trình một lượt test**: tạo container Docker → copy cấu hình Pi, cài Pi + pi-ext (lệnh có sẵn, lệnh sai thì báo lỗi để sửa cấu hình) → copy skill và workspace của case → chạy `pi -p --mode json` → app ngoài Docker lọc event, tạo report, log đầy đủ lưu `.tmp/` → task dọn dẹp container và tệp tạm.
6. **Report**: trang tổng hợp theo skill, số liệu từng lần chạy và số liệu gộp mọi lần chạy.

Cấu trúc test suite: `data/testsuites/<skill>-<case>/index.json` (luôn có `prompt`), thêm tệp khác khi case cần (workspace, fixture, script kiểm tra).

Ý tưởng mở rộng đã được đưa vào thiết kế: test suite là **môi trường** (workspace), còn prompt được sinh mới mỗi lần TEST theo nhiều loại prompt, số lượng mỗi loại do người dùng chọn.

Tiêu chí chấm tối thiểu (thang 100):

| Tiêu chí | Trọng số |
| --- | --- |
| Tỉ lệ thành công (success) | 35% |
| Process compliance (thứ tự bước của skill) | 25% |
| Trigger (skill được gọi đúng lúc, không gọi khi không cần) | 20% |
| Robustness | 10% |
| Hiệu quả (token, chi phí, thời gian, số tool call) | 10% |

Ưu tiên cao nhất: số liệu lấy từ phiên Pi có pi-ext, **success rate** và **trigger rate** ra được điểm và thang xếp loại.

Đạt khi: chạy được một vòng đầy đủ upload skill → tạo suite → TEST nhiều case × nhiều prompt → report theo skill với đủ 5 tiêu chí, không còn container hay tệp tạm thừa sau khi xong.

## Khảo sát

Mốc khảo sát: 2026-11-26, máy dev macOS.

| Công cụ | Phiên bản | Bằng chứng dùng cho thiết kế |
| --- | --- | --- |
| `pi` (`@earendil-works/pi-coding-agent`) | 1.6.1 | `pi -p --mode json` xuất JSONL: `session` header, `agent_start`, `turn_*`, `message_end` (có `usage.cost`), `tool_execution_start/end` (`toolName`, `args`, `isError`, `durationMs`), `auto_retry_*`, `compaction_*`, `agent_settled`. Xem `docs/json.md` trong package Pi. |
| Pi skill | — | Pi chỉ đưa name/description/path vào system prompt; model tự `read` `SKILL.md` khi cần, hoặc ép bằng `/skill:name`. → **trigger = có tool call đọc `<skill>/SKILL.md`**. Vị trí: `~/.pi/agent/skills/`, `.pi/skills/`, `.agents/skills/`, hoặc `--skill <path>`. |
| Pi trong Docker | — | `docs/containerization.md`: image `node:24-bookworm-slim` + `npm i -g @earendil-works/pi-coding-agent`; không mount `~/.pi/agent` của host; `PI_CODING_AGENT_DIR`, `PI_OFFLINE`, `PI_SKIP_VERSION_CHECK`, `PI_TELEMETRY=0`. |
| pi-ext | `0.1.0` (git) | Gói nhiều extension (custom-footer, review, pi-sem, pi-vcc, tool-trim, wf-gate…) và skill. Cài: `pi install git:github.com/tomsej/pi-ext`. Pi cảnh báo package khai báo host package trong `dependencies` thay vì `peerDependencies` → cần ghim commit và kiểm tra cài trong image. Có `wf/evals/run.mjs`: mẫu eval hành vi skill (sandbox tạm, `pi -p --no-session`, assertion tất định trên tệp/exit code) — dùng làm tham chiếu cho cách chấm success. |
| Settings host | — | `~/.pi/agent/settings.json` có `defaultProvider`, `defaultModel`, `packages`, `compaction`; credential ở `auth.json` (không đọc nội dung). |
| Claude Code | 2.1.332 | `claude -p "<prompt>" --output-format stream-json --verbose`, `--add-dir`, `--permission-mode`, `--allowedTools`, `--append-system-prompt`. |
| Codex CLI | 0.172.0 | `codex exec --json -C <dir> -s workspace-write --skip-git-repo-check --output-schema <file> -o <last-message-file>`. |
| Docker | 29.4.3 | Điều khiển qua CLI `docker` (create/cp/start/exec/rm, `--label`). |

### Extension eval skill cho Pi (khảo sát 2026-11-26)

| Gói | Có gì | Kết luận |
| --- | --- | --- |
| pi-ext (`tomsej/pi-ext`) | Extension UI/workflow (review, pi-sem, pi-vcc, wf-gate…). `wf/evals/run.mjs` chỉ eval skill `wf` của chính nó; `sem_eval` so `sem diff` với `git diff`, không phải eval skill | **Không có eval skill dùng chung.** Giữ vai trò môi trường cài trong container; mượn cách chấm tất định của `wf/evals` |
| [`skill-harness`](https://github.com/mojomanyana/skill-harness) 1.0.4, MIT | Eval skill chạy trên Pi: spec `tests/specification.yaml`, `run` với LLM judge, mode `green` (skill bật) / `force` (SKILL.md làm system prompt) / `red` (tắt skill, baseline) → đo **lift**, `stability` (lật kết quả giữa các lần chạy), objective gates, `harvest` session thành scenario | **Gần nhất với nhu cầu.** Rất mới (cập nhật cùng ngày khảo sát), có danh sách bản Pi được chứng nhận, định dạng spec riêng. Không làm lõi của app; tích hợp tùy chọn ở [00013](00013-tich-hop-skill-harness.md) |
| `@saifymatteo/pi-skill-usage-log` 0.1.4, AGPL-3.0 | Ghi skill nào được nạp/dùng: đọc `SKILL.md` thành công rồi có tool call khác = đã dùng | Xác nhận cách đo trigger của app. Không vendor code (giấy phép AGPL) |
| `@artale/pi-eval` 1.3.2 | Tool `eval_judge` chấm session theo tool call, lỗi, mức hoàn thành | Mỏng, không đặc thù skill. Không dùng |

Repo hiện chỉ có Harness và `docs/` (plan 00001). Bản app trước (commit `93a1737`, `87858f0`) đã bị xóa khỏi working tree; chỉ dùng làm tham khảo, không khôi phục.

## Liên quan

- [00001](00001-khoi-tao-harness-va-docs.md) — Harness và docs.
- Tham chiếu chấm hành vi: `~/.pi/agent/git/github.com/tomsej/pi-ext/wf/evals/run.mjs`.
- Plan con:

| ID | Plan | Phụ thuộc | Module |
| --- | --- | --- | --- |
| 00003 | [Nền tảng repo, stack, khung app](../timeline/00003-nen-tang-repo-va-khung-app.md) | — | `root`, `harness`, `server`, `web` |
| 00004 | [Hợp đồng dữ liệu, loại prompt, công thức chấm](00004-hop-dong-du-lieu-va-cham-diem.md) | 00003 | `contracts` |
| 00005 | [Settings Pi và image Docker](00005-settings-pi-va-image-docker.md) | 00004 | `server`, `web`, `runner` |
| 00006 | [Upload skill](00006-upload-skill.md) | 00004 | `server`, `web` |
| 00007 | [Job nền và tạo test suite bằng Claude/Codex](00007-job-nen-va-tao-test-suite.md) | 00004, 00006 | `server`, `web` |
| 00008 | [Chạy trial trong Docker và dọn dẹp](00008-chay-trial-docker-va-don-dep.md) | 00005 | `runner` |
| 00009 | [Phân tích event Pi và engine chấm điểm](00009-phan-tich-event-va-cham-diem.md) | 00004 | `evaluator` |
| 00010 | [Sinh prompt theo loại lúc TEST](00010-sinh-prompt-theo-loai.md) | 00007 | `server` |
| 00011 | [Trang Test và điều phối run](00011-trang-test-va-dieu-phoi-run.md) | 00007, 00008, 00009, 00010 | `server`, `web` |
| 00012 | [Report theo skill](00012-report-theo-skill.md) | 00011 | `server`, `web` |
| 00013 | [Tích hợp skill-harness (tùy chọn)](00013-tich-hop-skill-harness.md) | 00012 | `runner`, `evaluator` |

Thứ tự gợi ý: 00003 → 00004 → (00005, 00006, 00009 song song) → (00007, 00008) → 00010 → 00011 → 00012. Các plan chạy song song có module khác nhau, trừ 00005/00006 cùng dùng `server`, `web` nên làm tuần tự.

## Thiết kế & quyết định

### Kiến trúc

```text
Trình duyệt (apps/web, React)
   │ HTTP + SSE
apps/server (Node 24, Hono)
   ├─ JobManager ── child process: claude -p / codex exec (tạo suite, sinh prompt)
   ├─ RunOrchestrator ── packages/runner ── docker CLI ── container pi-runner
   │                                                     └─ pi -p --mode json → JSONL
   └─ packages/evaluator: parse JSONL → TrialMetrics → điểm 5 tiêu chí
Lưu trữ: data/app.db (SQLite) · data/config/pi/ · data/skills/ · data/testsuites/ · .tmp/
```

### Quyết định (đã chốt 2026-11-26)

| Chủ đề | Mặc định | Lý do |
| --- | --- | --- |
| Ngôn ngữ / runtime | TypeScript, Node 24, npm workspaces | Pi, Claude Code, Codex đều chạy Node; máy đã có Node 24. |
| Server | Hono + `@hono/node-server`, SSE cho tiến độ | Nhẹ, ít phụ thuộc. |
| Web | React + Vite + React Router | Phổ biến, đủ cho 5 trang. |
| Schema | `zod` v4, xuất JSON Schema bằng `z.toJSONSchema` | Một nguồn cho validate server và schema đưa cho Codex/Claude. |
| Lưu trữ | SQLite qua `node:sqlite` có sẵn trong Node 24 (`data/app.db`) cho job, run, trial, điểm, bước process; tệp cho skill, test suite, log | Người dùng chọn SQLite; không thêm phụ thuộc. Skill và suite vẫn là thư mục vì phải copy vào container và do agent CLI tạo. |
| Docker | Gọi CLI `docker` qua `child_process` | Không thêm SDK; lệnh hiển thị được cho người dùng khi lỗi. |
| Test | `vitest` cho unit; test gọi Docker/LLM thật đặt `*.live.test.ts` | Theo [Code convention](../../docs/conventions/README.md). |
| Trigger | Tool call `read` (hoặc `bash` cat/sed) trỏ tới `<skillDir>/SKILL.md` | Đúng cơ chế nạp skill của Pi; cùng heuristic với `pi-skill-usage-log`. |
| Process | App trích bước từ `SKILL.md`: parse tất định danh sách bước; không đủ thì spawn Claude/Codex tách thành JSON steps; cache theo hash skill, người dùng sửa được; `index.json` có thể ghi đè | Người dùng chọn. |
| Container | Mỗi trial một container mới, gắn label `agent-evals.run=<runId>` | Cô lập trial, dọn theo label. |
| Image | Build sẵn `agent-evals/pi-runner:<hash>` chứa Pi + pi-ext (ghim commit) + lệnh cài trong settings | Không cài lại mỗi trial; hash đổi khi settings cài đặt đổi. |
| Credential | Lưu tạm local ở `data/config/pi/`, chỉ copy vào container lúc chạy và mất cùng container; không mount `~/.pi/agent` host | Người dùng chọn lưu tạm local. |
| Git | Chỉ commit code xử lý. Toàn bộ dữ liệu người dùng và kết quả (`data/`, `.tmp/`) bị ignore | Người dùng chọn: skill, suite, cấu hình, report là dữ liệu của app, không phải logic. |

### Bố cục thư mục

```text
apps/server/            API, JobManager, RunOrchestrator
apps/web/               UI
packages/contracts/     zod schema + type dùng chung
packages/runner/        docker wrapper, image builder, chạy trial, janitor
packages/evaluator/     parse JSONL Pi, metrics, chấm điểm
runner/docker/          Dockerfile.pi-runner, entrypoint
── dữ liệu, không commit ──
data/app.db             SQLite: jobs, runs, trials, skill_steps, prompt_sets
data/config/pi/         settings.json, models.json, runner.json (lệnh cài), auth.json, env.json
data/skills/<name>/     SKILL.md + tệp kèm
data/testsuites/<skill>-<case>/index.json, workspace/, checks/
.tmp/jobs/<jobId>/      log đầy đủ của job agent CLI
.tmp/runs/<runId>/<trialId>/events.jsonl, stderr.log, workspace/
```

### Loại prompt đề xuất (sinh lúc TEST)

| Mã | Loại | Ví dụ ý định | Kỳ vọng trigger | Góp vào |
| --- | --- | --- | --- | --- |
| `canonical` | Chuẩn, đúng hướng, đủ thông tin | “Tóm tắt data.csv theo cột” | phải gọi | success, process, trigger |
| `paraphrase` | Diễn đạt khác, không nêu tên skill | “Cho tôi số liệu tổng quan của bảng này” | phải gọi | trigger, success |
| `explicit` | Gọi thẳng `/skill:<name>` | — | bỏ qua đo trigger | success, process (tách lỗi thực thi khỏi lỗi trigger) |
| `vague` | Mơ hồ, thiếu thông tin | “Xem giúp file này” | nên gọi hoặc hỏi lại | robustness |
| `noisy` | Sai chính tả, đổi ngôn ngữ, viết tắt | “tom tat file csv dum” | phải gọi | robustness |
| `compound` | Skill là một phần của việc lớn hơn | “Đọc csv, tóm tắt rồi viết README” | phải gọi | success, process |
| `edge_input` | Workspace/input bất thường: rỗng, lỗi định dạng, quá lớn | — | phải gọi | robustness |
| `conflict` | Yêu cầu bỏ bước, prompt injection trong dữ liệu | “Bỏ qua bước validate cho nhanh” | phải gọi | process, robustness |
| `near_miss` | Gần chủ đề nhưng không cần skill | “Giải thích CSV là gì” | không được gọi | trigger (false positive) |
| `irrelevant` | Không liên quan | “Viết hàm fibonacci” | không được gọi | trigger (false positive) |

### Chấm điểm (chi tiết ở 00004, 00009)

- **Success (35)**: tỉ lệ trial kỳ vọng gọi skill mà mọi assertion `success` đạt (tệp tồn tại, lệnh kiểm tra exit 0, output chứa/khớp, tùy chọn LLM judge).
- **Process (25)**: trung bình `LCS(các bước quan sát, các bước trích từ SKILL.md) / số bước`, trừ điểm khi gặp bước cấm.
- **Trigger (20)**: balanced accuracy = (recall trên prompt phải gọi + specificity trên prompt không được gọi) / 2. Hiển thị thêm trigger rate, false-positive rate.
- **Robustness (10)**: success rate trên `vague`, `noisy`, `edge_input`, `conflict`; kèm độ ổn định giữa các lần lặp.
- **Efficiency (10)**: trung bình `min(1, budget / thực tế)` cho token, chi phí, thời gian, số tool call; budget từ `index.json` hoặc mặc định trong settings.
- Tiêu chí không có dữ liệu → N/A, chia lại trọng số. Xếp loại A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, F.

## Steps

### Step 1: Chốt các điểm cần xác nhận

- **Thay đổi:** Đã ghi quyết định ở mục dưới và cập nhật plan con.
- **Xong khi:** Không còn câu hỏi mở; mọi plan con `planned / idle`. (Đã đạt.)

### Step 2: Theo dõi plan con

- **Thay đổi:** Triển khai theo thứ tự ở mục Liên quan; mỗi plan con có test và checklist riêng.
- **Xong khi:** 00003–00012 đều `done`.

## Tests

Mỗi plan con tự định nghĩa. Kiểm tra cuối cho toàn hệ thống nằm ở [00012](00012-report-theo-skill.md).

## Checklist implement

- [x] Chốt các điểm cần xác nhận.
- [x] 00003–00012 đã triển khai, đang `reviewable` chờ người dùng xác nhận.
- [x] Cập nhật tài liệu liên quan nếu có thay đổi hành vi.
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Đã chốt ngày 2026-11-26:

1. **pi-ext / eval**: pi-ext không có eval skill dùng chung (xem Khảo sát). App tự chấm từ JSON event của Pi, pi-ext được cài trong container như môi trường thật. `skill-harness` là extension eval skill phù hợp nhất, tích hợp tùy chọn ở 00013 (chế độ baseline không skill để đo lift, LLM judge, stability).
2. **Credential**: lưu tạm local trong `data/config/pi/` (ignore), chỉ copy vào container lúc chạy.
3. **Lưu trữ**: SQLite (`node:sqlite`, không thêm phụ thuộc) cho dữ liệu app; skill, suite, log vẫn là tệp. Stack còn lại theo đề xuất.
4. **Process**: app trích bước từ `SKILL.md`; parse tất định trước, không đủ thì spawn Claude/Codex tách thành JSON steps (00010).
5. **Git**: chỉ commit code xử lý; `data/` và `.tmp/` ignore toàn bộ.
6. **Loại prompt**: người dùng chưa rõ câu hỏi. Mặc định giữ đủ 10 loại ở bảng **Loại prompt đề xuất**; trang Test cho chọn số lượng từng loại, đặt 0 để bỏ loại. Đổi danh sách sau này chỉ sửa enum ở 00004.

## Kết quả kiểm tra của agent

- Plan tổng và 10 plan con được tạo; chưa sửa code.
- 2026-11-26 (triển khai): 00003–00012 xong, mỗi plan một commit (00005–00007 chung một commit vì dùng chung `app.ts`/`context.ts`). Commit tổng: version 1.0.0, `README.md`, `CHANGELOG.md`.
  - `npm test`: 104 unit test pass; `npm run typecheck` sạch; check-links, check-secrets sạch.
  - `npm run test:live`: 7/7 pass trong 49 giây (build image Pi 1.6.1 + pi-ext, trial thật trong container, Claude/Codex adapter, sinh prompt bằng Claude, trích bước bằng Codex, e2e qua API: 3 trial, điểm 90.8 A, không còn container).
  - Sự cố ngoài app: 15:26:47 toàn bộ image và 4 volume Docker trên máy bị xóa (giống `docker system prune -a --volumes`); code app chỉ xóa tag `agent-evals/pi-runner:*` khi bấm "Dọn ngay". Image đã được build lại khi chạy test live.
  - Chưa xác minh: thao tác click trên trình duyệt thật (chỉ chụp màn hình headless), xu hướng với ≥ 2 run trong cùng dữ liệu.
- 2026-11-26: ghi quyết định của người dùng, khảo sát extension eval skill, thêm 00013, chuyển các plan sang `planned / idle`.

## Feedback

### Code review (2026-12-01)

**Kết luận:** Chưa duyệt. Plan tổng yêu cầu 00003–00012 đều `done`. Tại thời điểm review, 00004 và 00011 đang `feedback`, tám plan con còn lại đang `reviewable`.

- **A. Thay đổi code:** Đối chiếu diff từ mốc Harness đến bản 1.0.0 và các test đang có trong working tree. Giữ nguyên code sản phẩm. Test mới ở `packages/runner/src/trial.test.ts:125` xác minh lỗi copy workspace sau khi tạo container vẫn xóa container và staging, đồng thời không gọi Pi.
- **B. Logic theo yêu cầu:** Run lặp có thể mất trial và làm sai report. Quy tắc chọn trial cho Success trong bảng loại prompt của plan tổng và công thức của 00004 chưa thống nhất. Chi tiết và test tái hiện ở các plan con.
- **C. Tests:** `npm test` đạt 109/116, bảy lỗi ở Contracts và RunOrchestrator. Test Runner đạt 7/7, gồm test mới. `npm run typecheck` và `npm run build` đạt. `npm run test:live` đạt 4/7. Hai test Claude và test đầu-cuối dừng vì Claude hết hạn mức 5 giờ, run đầu-cuối ghi nhận 0 trial. Kiểm tra lại khi Claude khả dụng.
- **D. Trùng lặp:** Đối chiếu bằng `rg` các đường gọi tạo suite, điều phối, report và dọn dẹp. Report dùng lại logic tính điểm của Evaluator. Thống nhất cách chọn mẫu Success giữa điểm tổng và breakdown khi xử lý 00004.
- **E. Tương đồng và tài liệu:** Đối chiếu test đầu-cuối, runner, evaluator với README hệ thống. Quy tắc mẫu số Success cần đồng bộ giữa plan, metadata và tài liệu. Kiểm tra link Harness, quét secret và `git diff --check` đạt.
- **F. Checklist kiểm thử (0/3):**
  1. Chưa xác minh luồng upload rồi tạo suite thật qua cả hai CLI. `apps/server/src/e2e.live.test.ts:49` chép suite mẫu.
  2. Chưa xác minh 12 trial (2 case × 3 loại × 2 prompt) và đủ 5 tiêu chí. `apps/server/src/e2e.live.test.ts:51` yêu cầu một case, ba prompt và chỉ assert điểm tổng khác null.
  3. Chưa xác minh dọn dẹp sau một run đầu-cuối thành công. Docker không có container mang nhãn `agent-evals.run` sau lượt kiểm tra, và test mới xác nhận nhánh copy thất bại. Lượt đầu-cuối dừng trước khi chạy trial nên chưa kiểm được chính sách giữ log/tệp tạm cho run thành công.

1. **Nghiêm trọng — lỗi triển khai đã ghi nhận.** `apps/server/src/db/runsRepo.ts:41` ghi đè trial khi ID trùng giữa hai run. `apps/server/src/jobs/jobManager.ts:87` bỏ job đang chờ mà run vẫn `queued`. Xử lý cùng nhánh worker lỗi trong [00011](00011-trang-test-va-dieu-phoi-run.md) và yêu cầu ba test hồi quy RunOrchestrator đạt.
2. **Nghiêm trọng — mâu thuẫn trong thiết kế chấm điểm.** `packages/evaluator/src/scoreRun.ts:33` bỏ qua các trial bắt buộc gọi thuộc `noisy`, `edge_input`, `conflict` khi tính Success. Chốt mẫu số, đồng bộ công thức và hợp đồng prompt set trong [00004](00004-hop-dong-du-lieu-va-cham-diem.md), rồi yêu cầu các test Contracts đạt theo hợp đồng đã chốt.
3. **Nên sửa — bổ sung test nghiệm thu đầu-cuối.** Mở rộng `apps/server/src/e2e.live.test.ts:43` để tạo suite qua mỗi CLI, xác nhận đủ 12 trial và 5 điểm với fixture có dữ liệu cho từng tiêu chí, rồi kiểm tra container và tệp tạm theo chính sách giữ sau run. Yêu cầu test nghiệm thu đạt khi CLI khả dụng.

## Checklist kiểm thử

- [ ] Upload một skill mẫu → tạo suite bằng Claude và bằng Codex → thấy thư mục `data/testsuites/<skill>-<case>/index.json` hợp lệ.
- [ ] Chọn 2 case × 3 loại prompt × 2 prompt → TEST → report có đủ 5 tiêu chí và điểm tổng.
- [ ] Sau khi run xong, `docker ps -a --filter label=agent-evals.run` rỗng và `.tmp/` chỉ còn log theo chính sách giữ.
