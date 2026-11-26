---
type: reference
description: "Code convention chung cho toàn bộ agent-evals và mục lục các convention theo vùng."
---

# Code convention

Áp dụng cho code mới và đoạn code đang sửa trong mọi hệ thống. Không đổi code cũ chỉ để hợp convention khi plan không liên quan; cần đồng bộ code cũ thì tạo plan riêng. Khi convention mâu thuẫn với tài liệu của một hệ thống, tài liệu hệ thống thắng và phải sửa một trong hai trong cùng plan.

Convention theo vùng (server, frontend, test, …) đặt tại `docs/conventions/<vùng>.md` khi stack được chốt, rồi thêm một dòng vào bảng dưới.

| Tài liệu | Phạm vi |
|---|---|
| [TypeScript](typescript.md) | Server, web, packages |

Quy ước tài liệu nằm ở mục [Quy ước](../README.md#quy-ước) của mục lục tài liệu.

## Chung

- Hàm nhỏ có tên rõ nghĩa. Không để code chết, log debug hay TODO không có plan.
- Thêm phụ thuộc mới phải ghi lý do trong plan và ưu tiên thư viện chuẩn có sẵn.
- Logic mới và nhánh lỗi mới cần test. Test không phụ thuộc mạng hay dữ liệu thật; test gọi dịch vụ thật đặt tên `*.live.test.*` và không nằm trong lệnh mặc định.

## Ngôn ngữ

- Định danh, tên tệp, tên test: tiếng Anh.
- Comment, tài liệu và nội dung plan: tiếng Việt có dấu. Comment chỉ giải thích lý do hoặc ràng buộc không hiển nhiên.

## Lỗi

- Không nuốt lỗi im lặng: hoặc xử lý có chủ đích (kèm comment lý do), hoặc ghi log, hoặc ném tiếp.
- Message lỗi không chứa secret hay dữ liệu cá nhân.

## Cấu hình và bí mật

- Cấu hình đọc từ biến môi trường. Biến mới phải thêm vào `.env.example` với giá trị giả và mô tả ở README hệ thống.
- Không commit secret, token hay dữ liệu runtime. Chạy [check-secrets](../harness/README.md#kiểm-tra) trước khi commit thay đổi cấu hình.
