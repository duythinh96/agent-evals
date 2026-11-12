# Brief và giới hạn công việc

## Yêu cầu từ người dùng

Tạo `research/`, README tổng hợp, các bước điều tra ở cùng cấp, nội dung con phân tầng; nghiên cứu app đánh giá private agent skills phổ biến trong Claude/Codex/Pi; lưu bằng chứng, phương án phát triển và quyết định; app sau này có thể gắn nhiều API key provider để chạy test. Người dùng giao quyền tự tổ chức và chốt đề xuất.

Repo hiện có README ngắn, chưa có code hay framework cần kế thừa. Research lần này không có private skill mẫu, dataset nội bộ hoặc API key được cung cấp. Chỉ đọc nguồn công khai; không tải private skills lên dịch vụ ngoài.

## Câu hỏi nghiên cứu

1. Skill là artifact gì, phần nào portable và phần nào gắn với host?
2. Đánh giá chất lượng tài liệu khác đánh giá hành vi agent thế nào?
3. Tool nào đã chạy local/self-host được? Có đáng reuse không?
4. Làm sao chứng minh giá trị skill thay vì đo sức mạnh model?
5. Bằng chứng activation và outcome thu từ đâu? Khi nào phải unknown?
6. Bộ case, tiêu chí, grader và mức lặp nào đủ cho các kết luận khác nhau?
7. Cần thành phần gì để chạy API key provider mà vẫn giữ privacy và budget?
8. MVP nào có thể bàn giao, và những thử nghiệm nào cần làm trước?

## Giả định do research tự chọn

- Người dùng đầu tiên là cá nhân/nhóm kỹ thuật quản lý skill nội bộ, chạy app trên laptop hoặc server riêng.
- Docker sẵn có là điều kiện live tests; static inspection vẫn dùng được khi chưa có Docker/key.
- MVP nhận local directory; không bắt buộc GitHub, marketplace hoặc tài khoản SaaS.
- Suite do người dùng kiểm soát; AI có thể đề xuất case nhưng không tự tạo rồi tự phê duyệt evidence.
- Mỗi trial là một process/session/workspace mới. Hỗ trợ Linux worker và Docker Desktop trên macOS; Windows native là vòng sau.
- “Có vài key” nghĩa là lưu được nhiều credential profiles và chọn từng role; không gửi cùng một nội dung tới tất cả provider mặc định.

## Ngoài phạm vi phiên research này

Không build UI/backend, cài evaluator/CLI, gọi model trả phí, đánh giá private skill cụ thể, chứng nhận bảo mật hay đo độ phổ biến theo thị phần. Claude/Codex/Pi là ba host do người dùng nêu, không phải kết quả xếp hạng cộng đồng.

## Tiêu chí hoàn thành research

- Có nguồn gốc cho mỗi phát hiện dùng để chốt quyết định.
- Có bảng tools, tiêu chí chấm, baseline và quy tắc kết luận.
- Có kiến trúc thành phần, data/adapter contracts, privacy model, provider matrix.
- Có quyết định cùng alternatives, tradeoffs, điều kiện xem lại.
- Có suite mẫu kèm fixture và expected output để builder hiểu chính xác sản phẩm cần làm.
- Có roadmap kiểm chứng rủi ro, acceptance criteria và danh sách chưa xác minh; các ví dụ không giả làm benchmark đã chạy.
