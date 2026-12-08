---
title: "Trang tổng hợp summary do agent viết + bảng Claude skill eval"
description: "Thêm bước cuối mỗi run: đưa toàn bộ số liệu cho Claude/Codex CLI viết bản summary dễ hiểu (ổn không, điểm mạnh/yếu, nguyên nhân điểm thấp, câu cần sửa). Thêm nguồn đánh giá thứ hai là `claude plugin eval` (chỉ chấm, không sửa skill) ghi vào bảng chung trước khi tổng hợp."
state: direct
status: idle
modules: [contracts, server, web, evaluator, harness]
depends_on: []
---

# Trang tổng hợp summary do agent viết + bảng Claude skill eval

Yêu cầu của người dùng (2026-12-07). Nối tiếp [00012](00012-report-theo-skill.md) (report theo skill) và [00014](00014-nang-cap-hien-thi-rate-limit-va-extension.md) (hiển thị report). Người dùng chỉ lên plan, chưa giao implement.

## Yêu cầu

1. **Summary do agent viết.** Report hiện chỉ có số liệu nên khó hiểu kết quả. Thêm một bước sau khi run xong: đưa toàn bộ thông số của lần test cho một agent CLI (Claude hoặc Codex) để ra bản summary. Trang tổng hợp **chỉ hiển thị summary**, không hiển thị bảng số liệu.
2. **Nội dung trang tổng hợp:**
   - Skill test có ổn không, điểm này nghĩa là gì.
   - Điểm mạnh, điểm yếu, thiếu sót.
   - Với skill điểm thấp: nguyên nhân do đâu, câu/đoạn nào trong `SKILL.md` gây sai, nên sửa thế nào (gợi ý sửa cụ thể).
3. **Nguồn đánh giá thứ hai: Claude skill eval.** Bên cạnh test thực tế (Pi trong Docker), chạy thêm bài test của skill-creator/`claude plugin eval`. Chỉ **đánh giá**, không sửa skill. Kết quả ghi thành một **bảng record chung** cùng với kết quả test thực tế, và phải có trước khi tổng hợp summary.

Đạt khi: một run xong (có hoặc không có Claude eval) tự sinh được summary; trang `/reports/:skill/summary` hiện summary tiếng Việt với đủ ba phần; `SKILL.md` và dữ liệu skill không bị đổi byte nào sau khi chạy Claude eval.

## Khảo sát

- Report hiện có: `GET /api/reports`, `/api/reports/:skill`, `aggregateSkill` (`packages/evaluator`), UI `apps/web/src/pages/Reports.tsx`, `reportLogic.ts`. Run lưu ở bảng `runs` (cột `data` JSON, schema `runReport` trong `packages/contracts/src/runReport.ts`).
- Luồng run: `apps/server/src/services/runOrchestrator.ts` (bước 5 `scoreRun` là điểm kết thúc). Job nền: `apps/server/src/jobs/` (`JobKind`, `DEFAULT_LIMITS`).
- Mẫu gọi agent CLI chỉ đọc có schema: `apps/server/src/agents/`, `services/promptGenerator.ts`, `services/steps.ts` (cache theo hash). Dùng lại cho bước summary.
- Migration chỉ thêm vào cuối `apps/server/src/db/migrations.ts`.
- `claude plugin eval` (Claude Code 2.1.337 trên máy, đã đọc `--help`):
  - Đọc `<skill>/evals/<case>/{prompt.md, case.yaml, graders/*.md}`; chạy mỗi case **có và không có skill** (ablation `with-without`), trả điểm chênh.
  - `--json [path]` xuất kết quả đầy đủ; `--output-dir`; `--report <html>`; `--runs`, `-j`, `--model`, `--judge-model` (mặc định haiku), `--max-cost-usd`, `--allow-tools`, `--threshold`, `--trust-plugin`, `--no-publish`.
  - Mặc định ghi kết quả vào `<eval dir>/results/` **ngay trong thư mục skill** và có thể publish báo cáo lên claude.ai. Cả hai phải tắt/chuyển hướng.
  - Skill-creator (`SKILL.md`, `references/schemas.md`) cùng dùng định dạng thư mục này, và có `agents/grader.md`, `scripts/aggregate_benchmark.py` cho cách chấm thủ công; không dùng đường này vì cần subagent và viewer riêng.
- Test suite của app (`data/testsuites/<skill>-<case>/index.json`) khác định dạng `claude plugin eval`, nên cần bước chuyển đổi.
- Chưa biết, phải kiểm bằng spike ở Step 0: cấu trúc chính xác của JSON `--json`, cách `claude plugin eval` nhận skill nằm ngoài plugin (skill đơn lẻ trong thư mục, không có manifest), có cần `--trust-plugin` khi chạy tự động không.

## Liên quan

- Tái sử dụng: mẫu job + agent CLI chỉ đọc (`promptGenerator`, `steps`), `extractJson`, `forClaude/forCodex`, `HttpError`, `createTestContext`, `RunProgress`/`JobPanel` ở web, `aggregateSkill`.
- Khác với **lint** (00014, `skillLint.ts`): lint kiểm tĩnh `SKILL.md`, không chạy model. Claude eval chạy model thật và tốn tiền.
- Không phụ thuộc plan nào chưa `done` (`depends_on: []`).

## Thiết kế & quyết định

### Luồng mới của một run

```text
Run Pi (Docker) xong ──► [tùy chọn] Claude eval ──► Bảng record chung ──► Summary (agent CLI) ──► Trang tổng hợp
        scoreRun               claude plugin eval        eval_records            skill_summaries
```

Hai nguồn đánh giá độc lập, cùng ghi vào một bảng; summary đọc cả hai. Claude eval lỗi hoặc bị tắt thì summary vẫn chạy với dữ liệu Pi và ghi rõ "không có Claude eval".

### Bảng record chung `eval_records`

Một dòng cho mỗi (run, nguồn, case): `source` (`pi` | `claude-eval`), `case`, `passed`, `score` (0–1), `runs`, `detail` JSON (lý do, từng grader, có/không skill, token, chi phí). Dữ liệu Pi **không chép đúp** từ `trials`: ghi bản chiếu gọn (case, prompt, kết quả, lý do trượt) lúc run xong để summary và UI so sánh hai nguồn cùng một hình dạng. Schema zod `evalRecord` ở `packages/contracts`.

### Claude eval (chỉ đánh giá, không sửa skill)

- Chạy trên **bản sao** skill trong staging `.tmp/jobs/<id>/claude-eval/<skill>/`, không bao giờ trên `data/skills/<skill>`. Sau job, so `hash` skill (đã có trong `services/skills.ts`) trước/sau; khác thì job `failed`.
- Nguồn case: chuyển từ `data/testsuites/<skill>-*/index.json` sang định dạng `evals/<case>/`: `prompt.md` = prompt gốc, `case.yaml` có `expected_outcome` lấy từ `description`/`promptGeneration.notes`, `graders/NN-*.md` mỗi check `output_matches`/`file_*` thành một grader `type: llm` mô tả bằng lời (kiểu `regex` chỉ dùng nếu spike xác nhận chạy được trên câu trả lời cuối). Check `command` không có tương đương → bỏ và ghi cảnh báo. Thiếu `graders/` thì case không tải được nên luôn sinh ít nhất grader `expected-output`.
- Lệnh: `claude plugin eval <staging-skill> --json <out.json> --output-dir <dir> --no-publish --runs N -j C --model M --max-cost-usd X`. Không truyền `--scaffold`, `--allow-real-servers`. `--allow-tools` mặc định rỗng, chỉ thêm nếu suite cần ghi tệp. `--threshold 0` để exit code không biểu thị "skill kém" (app tự đọc điểm).
- Mặc định **bật `--no-publish`**: không đẩy nội dung skill/prompt của người dùng lên claude.ai. Không có tùy chọn bật publish trong UI.
- Chi phí: đây là run model thật có tính phí. Mặc định `runs = 1`, `--max-cost-usd` lấy từ Settings (mặc định thấp), TEST hiện ước lượng số lần chạy trước khi bấm; Claude eval là ô chọn (mặc định **tắt**) ở trang Test.
- Kết quả đọc từ `--json`, map sang `eval_records`: với mỗi case lấy điểm có skill, điểm không skill và chênh lệch (đây là phần Pi chưa đo được, xem "Giới hạn đã biết" ở docs Evaluator).

### Summary do agent viết

- Đầu vào gói thành một tệp `INPUT.json` trong staging (không dán số liệu thô vào prompt): điểm 5 tiêu chí + xếp loại + xu hướng, phân rã theo loại prompt/case, `eval_records` cả hai nguồn, các trial trượt (prompt, check trượt, câu trả lời cuối rút gọn, chuỗi tool call), bước process kỳ vọng, `SKILL.md` + tệp tham chiếu, cảnh báo lint. Giới hạn kích thước: chỉ giữ tối đa N trial trượt đại diện mỗi case.
- Agent chạy chỉ đọc (Claude `--tools Read,Glob,Grep`, Codex `-s read-only`), cwd = staging, có `--json-schema` `skillSummary`. Có `GUIDE.md` (`src/prompts/summary-guide.md`) quy định: viết tiếng Việt cho người không rành số liệu, mọi nhận định phải dẫn chứng (case/trial/dòng SKILL.md), không bịa nguyên nhân khi dữ liệu không đủ, không sửa tệp.
- Schema `skillSummary` (zod, xuất JSON Schema):
  - `verdict`: `good` | `acceptable` | `needs_work` | `insufficient_data`, kèm `headline` một câu và `scoreExplanation`.
  - `strengths[]`, `weaknesses[]`, `gaps[]`: mỗi mục `{ text, evidence[] }`.
  - `lowScoreAnalysis[]`: `{ criterion, cause, evidence[], skillMdQuote?, suggestedRewrite?, confidence }`; `skillMdQuote` phải là chuỗi có thật trong `SKILL.md` (server kiểm bằng `includes`, không khớp thì bỏ trích dẫn và hạ `confidence`).
  - `sourceNotes`: nguồn nào có/thiếu (Pi, Claude eval), cảnh báo lỗi hạ tầng.
- Cache theo `(skill, runId, hash skill, generator, hash INPUT)`; sinh lại bằng nút. Summary lỗi không làm run `failed`, chỉ hiện trạng thái lỗi + nút thử lại.
- Tự chạy: sau khi run (và Claude eval nếu bật) xong, job `summary` được xếp hàng với CLI người dùng chọn ở trang Test (mặc định `claude`). Bỏ qua khi run không có trial chấm được → `verdict: insufficient_data` không gọi agent.
- Run theo lô (nhiều skill chung `batchId`): mỗi skill một summary.

### Trang tổng hợp

- Route mới `/reports/:skill/summary` (và là trang đích mặc định khi mở report của skill; số liệu chi tiết cũ giữ ở các route hiện có, link "Xem số liệu" ở cuối trang). Hiện duy nhất summary: huy hiệu verdict + headline, ba khối (điểm mạnh / điểm yếu / thiếu sót), danh sách "Skill điểm thấp: nguyên nhân & cách sửa" với trích dẫn `SKILL.md` và đoạn viết lại gợi ý (nút sao chép), ghi chú nguồn, thời điểm sinh, CLI đã dùng, nút "Tạo lại".
- Không hiện bảng điểm trên trang này. Bảng record chung nằm ở trang run (`/reports/:skill/runs/:id`) tab "Bản ghi đánh giá": cột case × nguồn (Pi, Claude có skill, Claude không skill, chênh).

### Trường hợp biên

- Claude eval tắt/lỗi/hết ngân sách: summary vẫn chạy, `sourceNotes` ghi rõ; record chưa có hiện "chưa chạy".
- `claude` CLI thiếu hoặc quá cũ (không có `plugin eval`): ô Claude eval bị khóa kèm lý do (từ `GET /api/system`).
- Case có `command` check hoặc cần workspace/tệp đầu vào: Claude eval bỏ case đó, ghi vào cảnh báo; không `--scaffold`.
- Suite không chuyển được case nào → bỏ Claude eval cho run, cảnh báo.
- Agent trả `suggestedRewrite` ngoài `SKILL.md`: chỉ hiển thị, không bao giờ ghi vào skill.
- Hủy job: dọn staging, giữ record đã có; run Pi không bị ảnh hưởng.

### Quyết định mở (có mặc định, không chặn)

| Câu hỏi | Mặc định |
| --- | --- |
| Claude eval dùng case lấy từ đâu | Chuyển từ suite của app (một nguồn sự thật) |
| Mặc định bật Claude eval? | Tắt (tốn tiền); bật bằng ô ở trang Test |
| Summary tự chạy hay bấm tay? | Tự chạy sau run, có nút tạo lại |
| Model viết summary | CLI người dùng chọn (mặc định `claude`) |

## Steps

### Step 0: Spike `claude plugin eval` (trước khi code)

- **Files:** không sửa repo; chạy trong `.tmp/` trên bản sao `data/skills/file-finder` với 1 case viết tay.
- **Thay đổi:** chạy lệnh ở mục thiết kế với `--runs 1 --no-publish --max-cost-usd 0.5`; lưu mẫu JSON thật làm fixture.
- **Xong khi:** biết chắc (a) cấu trúc `--json`, (b) nhận skill đơn lẻ không có manifest, (c) có ghi gì ngoài `--output-dir`/thư mục staging không, (d) cách lấy điểm có/không skill. Nếu (b) không chạy được, cập nhật plan sang phương án bọc skill thành plugin tối thiểu trong staging, hoặc chuyển `ask_user`.

### Step 1: Contracts

- **Files:** `packages/contracts/src/evalRecord.ts` (mới), `skillSummary.ts` (mới), `job.ts` (thêm `JobKind` `claude-eval`, `summary`), `runReport.ts` (`runConfig`: `claudeEval?: { enabled, runs, maxCostUsd, model? }`, `summaryCli?: 'claude'|'codex'|'off'`), `index.ts`, `docs/contracts/README.md`.
- **Thay đổi:** zod schema theo mục thiết kế; `jsonSchemas.skillSummary()`; hàm `forCodex` đã có dùng lại.
- **Xong khi:** `npm test -w packages/contracts` có test parse mẫu hợp lệ/không hợp lệ và JSON Schema xuất được.

### Step 2: DB + store

- **Files:** `apps/server/src/db/migrations.ts` (thêm cuối: bảng `eval_records`, `skill_summaries`), `apps/server/src/services/evalRecords.ts`, `summaries.ts` (mới).
- **Thay đổi:** `eval_records(run_id, source, case_id, data, created_at, PRIMARY KEY(run_id, source, case_id))`; `skill_summaries(id, skill, run_id, key, status, data, error, created_at)`. Hàm `projectPiRecords(run, trials)` chiếu trial Pi vào record; xóa theo run khi `DELETE /api/runs/:id`.
- **Xong khi:** test migration từ DB cũ lên mới giữ nguyên dữ liệu; test chiếu record.

### Step 3: Claude eval service

- **Files:** `apps/server/src/services/claudeEval.ts`, `claudeEvalExport.ts` (chuyển suite → `evals/`), `routes/runs.ts`, `jobs/jobManager.ts` (`DEFAULT_LIMITS` cho `claude-eval` = 1), `apps/server/src/agents/` (spawn `claude plugin eval`, không qua shell, có `AbortSignal`, SIGTERM→SIGKILL 5s như job khác).
- **Thay đổi:** staging, chuyển case, chạy lệnh, đọc `--json`, ghi `eval_records`, so hash skill trước/sau, dọn staging theo retention. Phát hiện hỗ trợ `plugin eval` qua `claude plugin eval --help` và đưa vào `GET /api/system`.
- **Xong khi:** test với executable giả in JSON mẫu (fixture ở Step 0); test hash đổi → job `failed`; test case `command` bị bỏ kèm cảnh báo. Chạy thật 1 case (ghi chi phí) sau khi xong.

### Step 4: Summary service

- **Files:** `apps/server/src/services/summaryBuilder.ts` (dựng `INPUT.json`), `summaryGenerator.ts` (gọi agent, validate, kiểm `skillMdQuote`), `src/prompts/summary-guide.md`, `routes/summaries.ts` (`GET /api/reports/:skill/summary?runId=`, `POST /api/reports/:skill/summary` tạo lại), `runOrchestrator.ts` (xếp job `claude-eval` rồi `summary` sau `scoreRun`).
- **Thay đổi:** theo mục thiết kế; lỗi agent → 1 lần hỏi lại kèm danh sách lỗi validate (giống `suiteGenerator`), vẫn lỗi thì lưu `status: failed`.
- **Xong khi:** test với agent giả: summary hợp lệ được lưu; trích dẫn không có trong `SKILL.md` bị bỏ và hạ `confidence`; run không có trial chấm được → `insufficient_data` không gọi agent; cache hit không gọi lại.

### Step 5: Web

- **Files:** `apps/web/src/pages/Reports.tsx` (route `/reports/:skill/summary`, mặc định), `components/SummaryView.tsx`, `EvalRecordsTable.tsx` (mới), `pages/Test.tsx` (ô Claude eval + CLI summary + ước lượng chi phí), `types.ts`, `api.ts`, `style.css`, `reportLogic.ts` (+ test).
- **Thay đổi:** như mục "Trang tổng hợp"; trạng thái đang tạo/lỗi/thử lại dùng `JobPanel`; chế độ tối theo biến CSS sẵn có.
- **Xong khi:** `npm run build`, `npm run typecheck`; mở trang với summary mẫu hiện đúng ba phần, không có bảng số liệu; trang run có tab "Bản ghi đánh giá".

### Step 6: Tài liệu

- **Files:** `docs/server/README.md` (API, job, `eval_records`, `skill_summaries`, an toàn Claude eval), `docs/web/README.md` (trang tổng hợp, tab bản ghi), `docs/contracts/README.md`, `docs/evaluator/README.md` (cập nhật "Giới hạn đã biết": baseline không skill nay lấy từ Claude eval), `.harness/plans/README.md` nếu cần.
- **Xong khi:** [kiểm tra chung](../../docs/harness/README.md#kiểm-tra) chạy sạch (link, secret).

## Tests

- `npm run typecheck`, `npm test` (thêm test ở contracts, server, web `reportLogic`).
- Test an toàn: sau mọi test Claude eval, `hash` thư mục `data/skills/<skill>` không đổi; không có lệnh nào truyền `--publish-report`.
- Chạy thật có chi phí (xin xác nhận trước): 1 run seed 2 trial + Claude eval 1 case, `--max-cost-usd` thấp, kiểm summary ra đủ ba phần bằng tiếng Việt.
- Chưa tự động hóa được: chất lượng nội dung summary (có hữu ích, đúng nguyên nhân không) cần người đọc.

## Checklist implement

- [x] Step 0
- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Step 4
- [x] Step 5
- [x] Step 6
- [x] Cập nhật tài liệu liên quan nếu có thay đổi hành vi.
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có điểm chặn; các mặc định ở bảng "Quyết định mở". Hai điểm nên xác nhận trước khi implement vì ảnh hưởng chi phí và quyền riêng tư: (1) Claude eval mặc định **tắt** và luôn `--no-publish`; (2) summary gửi nội dung `SKILL.md`, prompt và câu trả lời trial cho Claude/Codex.

## Kết quả kiểm tra của agent

**Điều chỉnh so với thiết kế (đã làm theo mặc định có căn cứ):**

- **Step 0 (spike):** `claude plugin eval` chạy được với skill đơn lẻ không manifest (không cần bọc thành plugin); toàn bộ kết quả nằm trong `--output-dir`, thư mục skill không bị ghi. JSON có `cases[].arms.with/without[]` và `aggregates.{score,scoreWithout,delta}`. Một case (hai nhánh, `--runs 1`) tốn khoảng $0,19. Mẫu JSON (đã cắt log, đường dẫn) lưu làm fixture.
- **Job:** bước sau run là job `summary` riêng (`finalizeRun`: record Pi → Claude eval tùy chọn → summary), không phải hai job `claude-eval` rồi `summary` nối nhau. `POST /api/runs/:id/claude-eval` dùng job kind `claude-eval` và cũng viết lại summary.
- **Không làm:** bộ nhớ đệm summary theo hash đầu vào (mỗi lần gọi là một bản ghi mới, lấy bản mới nhất); lint không đưa vào đầu vào summary (lint đã có panel riêng, và mỗi lần gọi spawn một tiến trình).
- **Route web:** `/reports/:skill` là trang tổng hợp; trang số liệu cả skill chuyển sang `/reports/:skill/details`.
- **Check chuyển sang Claude eval:** chỉ `output_matches` và `judge`; `command`/`file_*` và suite có `workspace/` bị bỏ kèm cảnh báo (regex được mô tả bằng lời cho judge, không dùng grader `regex` vì chưa kiểm định dạng của nó).
- Đổi tên kiểu `SkillSummary` của contracts thành `SkillSummaryPayload` để không trùng `SkillSummary` của evaluator.

**Đã chạy:**

- `npm run typecheck` sạch; `npm test` 219/219 (trước plan: 177); `npm run build` thành công; `check-links` (41 tệp, 0 link hỏng) và `check-secrets` (0 ứng viên) sạch.
- Test mới: contracts (schema summary, record, cấu hình mặc định), `evalRecords`/`EvalRepo` (chiếu record, cascade, recover), `claudeEval` (xuất case, bỏ check/case không hỗ trợ, parse JSON thật, tham số CLI không có `--publish-report`/`--scaffold`, hash skill đổi → job `failed`, thiếu `plugin eval`), `summaryGenerator` (INPUT.json và skill chỉ đọc, hỏi lại một lần, bản ghi `failed`, bỏ trích dẫn không khớp, `insufficient_data` không gọi agent, Claude eval lỗi vẫn có summary), route summary/records/claude-eval, hai test orchestrator (tự xếp job `summary`; `summaryCli: off` thì không), schema Codex strict, `summaryLogic` ở web.

**Chưa xác minh:**

- Chưa chạy thật Claude/Codex viết summary (chỉ agent giả): chưa biết `--json-schema` của Claude nhận schema `skillSummary` trong thực tế và chất lượng nội dung (có đúng nguyên nhân, trích dẫn có khớp không). Cần một lần chạy có tốn phí API.
- Chưa chạy thật Claude eval qua server trên suite của app (chỉ spike tay trên một case).
- Chưa mở giao diện trong trình duyệt (chỉ build và typecheck); layout trang tổng hợp, bảng record và ô Claude eval ở trang Test cần người xem.

## Feedback

## Checklist kiểm thử

- [ ] Chạy một run xong: tự có summary; trang `/reports/<skill>/summary` hiện verdict, điểm mạnh/yếu/thiếu sót, phân tích skill điểm thấp có trích `SKILL.md` và gợi ý sửa.
- [ ] Trang tổng hợp không hiện bảng số liệu; link "Xem số liệu" dẫn tới report chi tiết cũ.
- [ ] Bật Claude eval: trang run có bảng record chung hai nguồn (Pi, Claude có/không skill), trước khi summary được tạo.
- [ ] Sau Claude eval, thư mục `data/skills/<skill>` không đổi (so hash/`git status`), không có báo cáo nào bị publish lên claude.ai.
- [ ] Tắt Claude eval hoặc claude CLI thiếu: summary vẫn có, ghi rõ thiếu nguồn.
- [ ] Run toàn lỗi hạ tầng: hiện "không đủ dữ liệu", không gọi agent.
- [ ] Nút "Tạo lại" sinh summary mới; lỗi agent hiện thông báo và nút thử lại.

## Phản hồi sau bàn giao (2026-12-07)

- Người dùng muốn trang summary gọn như tệp markdown và tải được `.md`. Đã làm: `SummaryView` thành một khung dạng tài liệu; `summaryToMarkdown` (web, có test) là nguồn cho nút "Tải .md". Không đổi server. typecheck sạch, `npm test` 220/220, build OK. Chưa xem trên trình duyệt thật.
