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

## Code convention

[Code convention](conventions/README.md) áp dụng cho mọi hệ thống.

## Quy ước

- Mỗi hệ thống mới → tạo `docs/<ten-he-thong>/README.md`, thêm một dòng vào bảng **Hệ thống** ở trên và thêm module vào [bảng module](../.harness/rules/modules.md).
- Tài liệu chi tiết của hệ thống đặt trong thư mục của hệ thống đó, rồi link từ README của hệ thống.
- Chỉ ghi những gì code không tự nói lên: quyết định, quy ước, cách vận hành.
- Mỗi README hệ thống bắt đầu bằng front matter `type` và `description`, có mục **Kiểm thử** ghi lệnh kiểm tra của hệ thống.
- Code mới tuân theo [Code convention](conventions/README.md).
