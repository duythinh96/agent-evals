---
type: reference
description: "Mục lục tài liệu của dự án agent-evals."
---

# Tài liệu agent-evals

Mục lục tài liệu của dự án. Mỗi hệ thống có một thư mục riêng, trong đó `README.md` là trang tổng quan của hệ thống đó.

## Hệ thống

| Hệ thống | Mô tả | Code |
|---|---|---|
| [Harness](harness/README.md) | Quy trình plan, role và script kiểm tra cho agent | `.harness/`, `AGENTS.md` |
| [Contracts](contracts/README.md) | Schema dữ liệu dùng chung, loại prompt, công thức chấm | `packages/contracts/` |
| [Server](server/README.md) | API, SQLite, job nền, điều phối run | `apps/server/` |
| [Web](web/README.md) | Giao diện các trang | `apps/web/` |
| [Runner](runner/README.md) | Image Docker, chạy trial, dọn dẹp | `packages/runner/`, `runner/docker/` |
| [Evaluator](evaluator/README.md) | Phân tích event Pi và chấm điểm | `packages/evaluator/` |

## Code convention

[Code convention](conventions/README.md) áp dụng cho mọi hệ thống.

## Quy ước

- Mỗi hệ thống mới → tạo `docs/<ten-he-thong>/README.md`, thêm một dòng vào bảng **Hệ thống** ở trên và thêm module vào [bảng module](../.harness/rules/modules.md).
- Tài liệu chi tiết của hệ thống đặt trong thư mục của hệ thống đó, rồi link từ README của hệ thống.
- Chỉ ghi những gì code không tự nói lên: quyết định, quy ước, cách vận hành.
- Mỗi README hệ thống bắt đầu bằng front matter `type` và `description`, có mục **Kiểm thử** ghi lệnh kiểm tra của hệ thống.
- Code mới tuân theo [Code convention](conventions/README.md).
