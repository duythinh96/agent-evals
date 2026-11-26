# Hướng dẫn làm việc cho agent

1. Dùng [mục lục tài liệu](../docs/README.md) để tìm README của hệ thống liên quan. Kiểm tra `git status --short` và diff trong phạm vi yêu cầu.
2. **Luôn có plan** trong `.harness/plans/` trước khi sửa repo. Tạo plan cho yêu cầu mới, dùng plan đã được giao khi implement và cập nhật plan đang mở khi xử lý feedback. Xem [mẫu plan](guides/plan-template.md), [quy tắc plan](rules/plans.md#luôn-tạo-plan-khi-thực-hiện-yêu-cầu) và [vòng đời plan](workflows/plan-lifecycle.md).
3. Khi triển khai, kiểm tra [plan tiên quyết](workflows/plan-lifecycle.md#phụ-thuộc-giữa-các-plan) rồi kiểm tra [module bận](rules/modules.md). Chỉ đọc [role](roles/README.md) của công việc đang làm và [quy ước code](../docs/conventions/README.md) của phần sẽ sửa.
4. Chạy kiểm tra theo plan, ghi kết quả và cập nhật `state` / `status`.

## Tra cứu khi cần

| Công việc | Đọc |
| --- | --- |
| Rà soát rộng và tạo plan bù | [Hướng dẫn checker](guides/checker.md) |
| Kiểm tra link, secret | [Kiểm tra chung](../docs/harness/README.md#kiểm-tra) |
| Tìm plan | [Đang mở](plans/README.md) · [Đã hoàn thành](timeline/README.md) |

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `rules/` | Quy tắc bắt buộc: plan, module |
| `workflows/` | Vòng đời plan |
| `roles/` | Planner, Implement, Code review |
| `guides/` | Mẫu plan, hướng dẫn checker |
| `checks/` | Script kiểm tra dùng chung |
| `plans/` | Plan đang mở |
| `timeline/` | Plan đã `done` |
