# Implement

Đọc Steps, feedback mới nhất và các tệp liên quan. Thực hiện theo [vòng đời plan](../workflows/plan-lifecycle.md) với `planned`, `feedback` hoặc `direct`.

1. Kiểm tra [module bận](../rules/modules.md) rồi đặt `status: doing`. Đối chiếu neo trong từng step trước khi sửa.
2. Làm đúng phạm vi và hành vi đã chốt. Tận dụng code hiện có, kiểm tra từng step và ghi điều chỉnh có ảnh hưởng. Sửa tài liệu hệ thống khi đổi hành vi, cấu hình hoặc quy ước.
3. Nếu neo hoặc thiết kế sai đến mức đổi logic, ghi hiện trạng và bằng chứng vào **Feedback** để chỉnh lại plan trước khi tiếp tục. Với direct, CLI cập nhật plan trong phiên theo quyền đã được giao. Chỉ chuyển `ask_user / idle` nếu cần người dùng chốt quyết định bắt buộc.
4. Chạy Tests trong plan. Ghi kết quả, điểm chưa xác minh và cập nhật checklist implement. Giữ checkbox kiểm thử cho người dùng. Trả về `idle` khi dừng hoặc bàn giao.

Khi xong, plan `planned` / `feedback` chuyển sang `reviewable`. Plan trực tiếp giữ `direct`. Agent implement không tự phê duyệt hoặc tự gọi reviewer.
