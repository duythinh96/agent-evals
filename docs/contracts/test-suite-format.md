---
type: reference
description: "Định dạng thư mục test suite và index.json."
---

# Định dạng test suite

Mỗi case là một thư mục `data/testsuites/<skill>-<case>/`. Test suite là **môi trường**: prompt gốc trong `index.json` là hạt giống, còn mỗi lần TEST app sinh bộ prompt mới theo loại (xem [Loại prompt](scoring.md#loại-prompt)).

```text
data/testsuites/csv-summary-basic/
  index.json        bắt buộc
  workspace/        copy vào /workspace (thư mục làm việc của pi)
  checks/           copy vào /eval/checks, agent không được nhắc tới
```

Ví dụ đầy đủ: `packages/contracts/examples/testsuites/csv-summary-basic/`. Schema: `packages/contracts/src/testCase.ts`.

Có thể viết tay, hoặc để Claude Code/Codex tạo trên trang **Test suites**: agent đọc skill, `GUIDE.md` (`apps/server/src/prompts/suite-guide.md`), `SCHEMA.json` và suite mẫu, rồi ghi case vào thư mục tạm; app validate trước khi đưa vào `data/testsuites/`.

## index.json

| Trường | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `schemaVersion` | có | Luôn `1` |
| `skill`, `case` | có | kebab-case; tên thư mục phải là `<skill>-<case>` |
| `prompt` | có | Prompt gốc (hạt giống) |
| `title`, `description` | | Mô tả case |
| `workspace` | | Thư mục con copy vào `/workspace`, mặc định `workspace` |
| `promptGeneration` | | `intent`, `allowedCategories`, `notes` gợi ý cho agent sinh prompt |
| `expect.success` | | Danh sách check (xem dưới). Trial đạt khi mọi check không `optional` đạt |
| `expect.process` | | Ghi đè bước trích từ `SKILL.md` cho riêng case này |
| `budget` | | `maxTokens`, `maxCostUsd`, `maxDurationSec`, `maxToolCalls` cho tiêu chí hiệu quả |
| `limits.timeoutSec` | | Timeout mỗi trial, mặc định 600 |

### Check thành công

| `type` | Trường | Đạt khi |
| --- | --- | --- |
| `file_exists` | `path` (tương đối `/workspace`) | Tệp tồn tại sau khi agent chạy |
| `file_contains` | `path`, `pattern` (regex) | Nội dung tệp khớp regex |
| `command` | `run`, `expectExit` (mặc định 0) | Lệnh shell chạy trong `/workspace` của container trả đúng exit code |
| `output_matches` | `pattern`, `negate` | Câu trả lời cuối của agent khớp (hoặc không khớp) regex; chạy với cờ `m` (`^`/`$` theo dòng) và `s` (`.` khớp cả xuống dòng) |
| `judge` | `rubric` | Chưa chấm ở bản đầu (N/A); dự kiến cho LLM judge |

Mọi check có thêm `name` và `optional`.

### Bước process

```json
{ "steps": [{ "id": "validate", "match": { "tool": "bash", "argMatches": "validate\\.sh" } }], "order": "strict", "forbidden": [] }
```

`tool` là tên tool của Pi (`read`, `bash`, `edit`, `write`, … hoặc `*`), `argMatches` là regex trên JSON args của tool call.
