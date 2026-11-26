# Planner

Đọc yêu cầu, README của hệ thống, code liên quan và plan đang mở. Dùng [mẫu plan](../guides/plan-template.md), [quy tắc plan](../rules/plans.md) và [vòng đời](../workflows/plan-lifecycle.md).

1. Chọn plan mới hay cập nhật feedback. Ghi tiêu chí chấp nhận, các module và phạm vi.
2. Ghi bằng chứng khảo sát, logic hoặc UI tương đồng và phần sẽ tái sử dụng. Dùng `rg` để tìm neo trong code.
3. Chốt quyết định và mặc định có căn cứ. Nếu thiếu quyết định bắt buộc, chuyển `ask_user / idle`, ghi câu hỏi và đợi theo [quy trình ask_user](../workflows/plan-lifecycle.md#chờ-quyết-định-với-ask_user).
4. Sắp Steps theo phụ thuộc, điền Tests và hai checklist. Với feedback, cập nhật các mục bị ảnh hưởng và ghi hướng xử lý dưới phản hồi mới nhất.

## Tiêu chí đủ chi tiết để planned

Mỗi step nêu tệp và neo, thay đổi cụ thể, code gợi ý cho phần khó và cách xác minh. Các module, quyết định và mặc định đủ rõ để agent Implement làm theo. Với plan nhỏ, gộp mục theo mẫu.

Yêu cầu chỉ lên plan dừng ở plan sẵn sàng. Nếu đã được giao triển khai trực tiếp, giữ `direct` và chuyển sang [vai trò Implement](implement.md) khi đã chốt thiết kế.
