# AGENTS.md

Đọc [mục lục tài liệu](docs/README.md) rồi [hướng dẫn Harness](.harness/README.md) trước khi làm việc. Chỉ đọc thêm README của hệ thống, quy tắc và role liên quan đến yêu cầu.

- **Luôn có plan** trong `.harness/plans/` trước khi sửa repo. Tạo plan cho yêu cầu mới, dùng plan đã được giao khi implement và cập nhật plan đang mở khi xử lý feedback. Xem [quy tắc plan](.harness/rules/plans.md) và [vòng đời](.harness/workflows/plan-lifecycle.md).
- Chỉ lên plan khi được yêu cầu lên plan. Khi người dùng giao CLI làm ngay, dùng `direct`. Khi buộc phải chờ người dùng quyết định, dùng `ask_user`. Review chỉ kiểm tra và ghi kết quả vào plan theo [role Code review](.harness/roles/code-review.md).
- Khai báo `modules` và kiểm tra [module bận](.harness/rules/modules.md) trước khi triển khai. Đọc [role được chỉ định](.harness/roles/README.md) nếu có.
- Khi sửa code, theo [Code convention](docs/conventions/README.md) và cập nhật README của hệ thống khi đổi hành vi, cấu hình hoặc quy ước. Hệ thống mới đăng ký theo [mục lục tài liệu](docs/README.md#quy-ước).
- Trước khi bàn giao thay đổi tài liệu hoặc cấu hình, chạy các [kiểm tra chung](docs/harness/README.md#kiểm-tra).
