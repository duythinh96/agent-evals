---
title: "Hợp đồng dữ liệu, loại prompt và công thức chấm"
description: "Zod schema cho index.json test case, prompt set, kết quả trial, report, settings; tài liệu công thức chấm 5 tiêu chí."
state: direct
status: idle
modules: [contracts]
depends_on: ["00003"]
review: "1/1"
approve: false
---

# Hợp đồng dữ liệu, loại prompt và công thức chấm

Thuộc [plan tổng 00002](00002-app-kiem-thu-skill-pi.md).

## Yêu cầu

Một nguồn sự thật cho mọi định dạng tệp và bản ghi mà server, runner, evaluator, web và agent CLI (Claude/Codex) cùng đọc/ghi. Xuất được JSON Schema để đưa vào prompt/`--output-schema`. Kiểu dữ liệu của bản ghi SQLite (cột JSON) cũng lấy từ đây.

## Khảo sát

- Pi JSON event: xem plan tổng mục Khảo sát.
- Mẫu assertion tất định của pi-ext `wf/evals/run.mjs`: tệp tồn tại, git status sạch, exit code lệnh kiểm tra.

## Liên quan

Dùng bởi 00005–00012.

## Thiết kế & quyết định

### `data/testsuites/<skill>-<case>/index.json`

```jsonc
{
  "schemaVersion": 1,
  "skill": "csv-summary",            // trùng tên thư mục trong skills/
  "case": "basic-report",            // kebab-case; thư mục = `${skill}-${case}`
  "title": "Tóm tắt CSV hợp lệ",
  "description": "Mục đích case, bối cảnh workspace.",
  "prompt": "Tóm tắt data.csv và ghi summary.md",   // bắt buộc: prompt gốc (seed)
  "workspace": "workspace",          // thư mục con copy vào /workspace (tùy chọn)
  "promptGeneration": {              // gợi ý cho bước sinh prompt lúc TEST
    "intent": "Người dùng cần tóm tắt một tệp CSV",
    "allowedCategories": ["canonical", "paraphrase", "vague", "near_miss", "irrelevant"],
    "notes": "Không nhắc tên skill trong paraphrase"
  },
  "expect": {
    "success": [
      { "type": "file_exists", "path": "summary.md" },
      { "type": "command", "run": "sh checks/verify.sh", "expectExit": 0 },
      { "type": "output_matches", "pattern": "rows?:\\s*\\d+" },
      { "type": "judge", "rubric": "Tóm tắt nêu số dòng, số cột", "optional": true }
    ],
    "process": {                     // tùy chọn: ghi đè bước trích từ SKILL.md
      "steps": [
        { "id": "load-skill", "match": { "tool": "read", "argMatches": "SKILL\\.md$" } },
        { "id": "validate", "match": { "tool": "bash", "argMatches": "scripts/validate\\.sh" } },
        { "id": "write-summary", "match": { "tool": "write", "argMatches": "summary\\.md$" } }
      ],
      "order": "strict",             // strict | partial
      "forbidden": [ { "id": "no-rm", "match": { "tool": "bash", "argMatches": "rm -rf" } } ]
    }
  },
  "budget": { "maxTokens": 60000, "maxCostUsd": 0.2, "maxDurationSec": 180, "maxToolCalls": 25 },
  "limits": { "timeoutSec": 600 }
}
```

Tệp kèm thường gặp: `workspace/` (copy vào `/workspace`), `checks/` (script kiểm tra, copy vào `/eval/checks`, không lộ cho agent).

### Loại prompt

Enum `PromptCategory` = `canonical | paraphrase | explicit | vague | noisy | compound | edge_input | conflict | near_miss | irrelevant`, mỗi loại có metadata: `expectTrigger: must | must_not | either | n/a`, `countsFor: (success|process|trigger|robustness)[]`, mô tả để agent sinh prompt. Bảng chi tiết ở plan tổng.

### Skill steps (trích từ SKILL.md)

`{ skill, skillHash, source: "parsed" | "claude" | "codex" | "manual", steps: [{ id, description, match: { tool, argMatches } , optional? }], order: "strict" | "partial", forbidden: [...] }`. Lưu bảng `skill_steps` theo `skillHash`. `index.json.expect.process` nếu có sẽ thay thế cho case đó.

### Prompt set (sinh lúc TEST)

`{ runId, case, generator: "claude"|"codex", prompts: [{ id, category, text, expectTrigger, workspaceOverride? }] }`. `edge_input` có thể kèm `workspaceOverride` (danh sách tệp ghi đè nhỏ do generator tạo).

### Trial result (evaluator xuất)

`{ trialId, runId, case, promptId, category, status: ok|error|timeout, triggered, triggerEvidence, steps: [{tool, argsSummary, isError, durationMs}], processScore, successChecks: [{name, ok, detail}], usage: {input, output, cacheRead, cacheWrite, totalTokens, costUsd}, durationMs, turns, toolCalls, retries, compactions, finalText }`.

### Report run và tổng hợp skill

Bảng `runs` lưu cấu hình run, điểm 5 tiêu chí, điểm tổng, xếp loại, phân rã theo case và loại prompt (cột JSON theo schema `runReport`). Bảng `trials` lưu `trialResult`. Tổng hợp skill tính bằng truy vấn trên `runs`.

### Công thức chấm (ghi vào `docs/contracts/scoring.md`)

```text
S = trial đạt / trial có expectTrigger ∈ {must, n/a}          (trial đạt = mọi check không optional ok)
P = mean(LCS(stepsQuanSat, steps) / |steps|) − 0.25 × số bước cấm (sàn 0), chỉ trên trial có process
T = (recall_must + specificity_mustNot) / 2                    (bỏ explicit, either)
R = success rate trên vague, noisy, edge_input, conflict
E = mean(min(1, budget_i / actual_i)) trên các budget có khai báo (mặc định lấy từ settings)
Tổng = Σ w_i × X_i / Σ w_i (chỉ tiêu chí có dữ liệu), w = 35/25/20/10/10
Xếp loại: A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, F < 60
```

Báo kèm khoảng tin cậy Wilson 95% cho S và trigger rate để tránh đọc sai khi mẫu nhỏ.

## Steps

### Step 1: Schema

- **Files:** `packages/contracts/src/{testCase,promptCategory,promptSet,skillSteps,trialResult,runReport,piSettings,job}.ts`, `index.ts`.
- **Xong khi:** Type xuất từ `z.infer`, có `toJsonSchema()` cho `testCase` và `promptSet`.

### Step 2: Test và ví dụ

- **Files:** `packages/contracts/src/*.test.ts`, `packages/contracts/examples/csv-summary-basic/index.json`.
- **Xong khi:** Ví dụ hợp lệ parse qua; thiếu `prompt`, sai `case` (không kebab), `skill` lệch thư mục đều báo lỗi rõ.

### Step 3: Tài liệu

- **Files:** `docs/contracts/README.md`, `docs/contracts/test-suite-format.md`, `docs/contracts/scoring.md`.
- **Xong khi:** check-links pass.

## Tests

```sh
npm test -w packages/contracts && npm run typecheck
```

## Checklist implement

- [x] Step 1
- [x] Step 2
- [x] Step 3
- [x] Cập nhật tài liệu liên quan nếu có thay đổi hành vi.
- [x] Ghi kết quả kiểm tra và phần còn chưa xác minh.

## Điểm cần người dùng xác nhận

Không có. Đã chốt ở plan tổng: bước process trích từ `SKILL.md`, giữ đủ 10 loại prompt.

## Kết quả kiểm tra của agent

2026-11-26:

- `npx vitest run packages/contracts`: 11 test pass (ví dụ hợp lệ, thiếu prompt, case không kebab, sai tên thư mục, regex hỏng, override thoát workspace, trọng số = 100, xếp loại biên 89.96/89.94/59.94/60, JSON Schema, tên gói apt chứa ký tự shell).
- `npm run typecheck` exit 0; check-links 0 lỗi.
- Điều chỉnh: thêm `job`, `scoring` (trọng số, `gradeFor`), `runnerConfig`/`piConfigView`/`piConfigUpdate`; ví dụ đặt ở `examples/skills/csv-summary` và `examples/testsuites/csv-summary-basic`. Loại `vague` tính robustness khi trial chạy xong không lỗi (ghi ở `docs/contracts/scoring.md`).

2026-12-01 (xử lý feedback review):
- Success: `noisy`, `edge_input`, `conflict` tính vào success (metadata + `docs/contracts/scoring.md`). Xuất `jsonSchemas.promptSet`; thêm script `test` cho contracts/evaluator; ghi rõ promptSet lưu so với payload CLI.
- `npm test -w packages/contracts` 17/17, `npm test -w packages/evaluator` đạt; typecheck không lỗi trong packages/contracts, packages/evaluator.

## Feedback

### Code review (2026-12-01)

Kết luận: yêu cầu xử lý sai lệch công thức Success và chạy pass các test mới theo hợp đồng đã chốt.

- **A. Thay đổi code.** Đối chiếu commit `f844497` và các thay đổi sau đó trong Contracts. Schema và type dùng chung qua `z.infer`. Review bổ sung test và giữ nguyên code sản phẩm.
- **B. Logic theo yêu cầu.** Mẫu parse được, có đủ 10 loại prompt và trọng số tổng 100. Công thức Success, bảng loại prompt và định dạng prompt set cần thống nhất theo các mục bên dưới.
- **C. Tests.** `npm test -w packages/contracts` lỗi vì workspace thiếu script `test`. Chạy `npm test -- packages/contracts packages/evaluator` được 37/41 test pass. Hai test cho mẫu tối thiểu và thiếu hẳn `prompt` pass. Ba test về Success và test mới cho JSON Schema của `promptSet` fail. Typecheck pass.
- **D. Trùng lặp.** `rg` xác nhận Evaluator lấy `countsFor` từ `CATEGORY_INFO` và repository dùng `promptSet.parse` khi đọc/ghi. Bảng phân loại trong tài liệu cần khớp với metadata được dùng lúc chấm.
- **E. Tương đồng và tài liệu.** Đối chiếu bảng prompt của 00002, công thức của 00004, README Contracts và các call site chấm điểm/lưu prompt set. Kiểm tra link và secret không phát hiện vấn đề.
- **F. Checklist kiểm thử (1/1).** Xác minh bảng trường bắt buộc đủ để viết tay một `index.json` hợp lệ bằng test mẫu tối thiểu. Giữ checkbox để người dùng xác nhận.

**Vấn đề cần xử lý**

1. **Nghiêm trọng — Success loại ba nhóm trial bắt buộc gọi skill.** `packages/contracts/src/promptCategory.ts:58`, `:70`, `:76` đặt `noisy`, `edge_input`, `conflict` là `must` nhưng thiếu `success` trong `countsFor`. `packages/evaluator/src/scoreRun.ts:33` dùng metadata đó để chọn mẫu. Run có một `canonical` đạt và một `noisy` trượt được S = 100% thay vì 50% theo công thức 00004, làm lệch điểm tổng. Công thức 00004 và bảng loại prompt trong thiết kế 00002 đang mâu thuẫn về mẫu số. Nếu giữ công thức 00004, cập nhật metadata và bảng tài liệu để ba test mới ở `packages/contracts/src/contracts.test.ts:74` pass. Nếu chốt theo bảng loại prompt, cập nhật công thức trong plan và tài liệu, rồi kiểm thử cả tử số và mẫu số theo quyết định đó.
2. **Nên sửa — Chốt hợp đồng prompt set đã triển khai.** `packages/contracts/src/promptSet.ts:30` dùng `suite` và hỗ trợ `seed`/`reuse`, trong khi plan mô tả `runId`, `case` và hai CLI. `packages/contracts/src/index.ts:18` xuất schema cho payload sinh prompt `generatedPrompts`; Step 1 ghi schema cho `promptSet`. Repository đã gắn `runId` ở cột SQLite, nên có thể giữ dạng lưu hiện tại, ghi rõ sự khác nhau giữa payload CLI và bản ghi lưu, rồi xuất thêm schema từ `promptSet` để test mới pass theo Step 1. Nếu payload CLI là phạm vi đã chốt, cập nhật Step 1 và test tương ứng theo quyết định đó.
3. **Nên sửa — Lệnh kiểm thử trong plan không chạy được.** `packages/contracts/package.json:1` chưa có script `test`. Cập nhật lệnh plan theo README Contracts và chạy lại Contracts, Evaluator và typecheck trước khi bàn giao review.

**Phạm vi:** `00003` hiện là `reviewable`, chưa đáp ứng điều kiện phụ thuộc cho lượt triển khai tiếp theo. Lượt này kiểm tra bản code đã có và chỉ sửa test của Contracts.

## Checklist kiểm thử

- [ ] Đọc `docs/contracts/test-suite-format.md` đủ để tự viết tay một `index.json` hợp lệ.
