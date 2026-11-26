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
- Bản ghi SQLite lưu cột JSON theo các schema này (`runReport`, `trialResult`, `skillSteps`, `promptSet`, `job`).
- `examples/` chứa skill mẫu `csv-summary` và suite `csv-summary-basic`, dùng cho test và kiểm thử đầu-cuối.

## Kiểm thử

```sh
npx vitest run packages/contracts
```
