---
type: reference
description: "Hợp đồng dữ liệu dùng chung: test case, prompt, kết quả trial, report, cấu hình Pi."
---

# Contracts

Code: `packages/contracts/`. Zod schema là nguồn sự thật cho tệp và bản ghi mà server, runner, evaluator, web và agent CLI cùng dùng.

## Tài liệu

- [Định dạng test suite](test-suite-format.md)
- [Loại prompt và chấm điểm](scoring.md)

## Quyết định

- Schema viết bằng zod v4; `jsonSchemas.*()` xuất JSON Schema (chế độ input) để đưa cho Claude/Codex.
- Tên trường tiếng Anh, thông báo lỗi tiếng Việt.
- `promptSet` là bản ghi đã lưu (có `suite`, `generator`: claude/codex/seed/reuse, `id`, `warnings`); payload agent CLI trả về là `generatedPrompts`. Cả hai có JSON Schema (`jsonSchemas.promptSet()` / `generatedPrompts()`); `runId` nằm ở cột SQLite, không trong JSON.
- `evalRecord` là một dòng của bảng record chung (nguồn `pi` hoặc `claude-eval`, điểm 0–1, `scoreWithout`/`delta` chỉ Claude eval); `claudeEvalConfig` là cấu hình Claude eval trong `runConfig` (mặc định tắt, `maxCostUsd` là trần chi phí). `skillSummary` là phần agent phải trả khi viết summary (`jsonSchemas.skillSummary()`), `skillSummaryRecord` là bản ghi đã lưu (trạng thái, CLI, cảnh báo).
- Bản ghi SQLite lưu cột JSON theo các schema này (`runReport`, `trialResult`, `skillSteps`, `promptSet`, `job`, `evalRecord`, `skillSummaryRecord`).
- `examples/` chứa skill mẫu `csv-summary` và suite `csv-summary-basic`, dùng cho test và kiểm thử đầu-cuối.

## Kiểm thử

```sh
npm test -w packages/contracts
```
