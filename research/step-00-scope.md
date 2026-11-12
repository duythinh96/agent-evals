# Step 00 — Định nghĩa đúng đối tượng

Đầu vào: yêu cầu người dùng và README repo. Kết quả: [brief](00-brief/README.md).

Chọn unit đánh giá là **skill snapshot × case × host version × model config × environment × trial**. Skill không có một hiệu năng độc lập khỏi các thành phần này.

Chốt phạm vi research và thiết kế, không tự mở rộng thành implementation. Phân biệt private với offline ngay từ đầu; không giả định API provider được phép nhận toàn bộ dữ liệu nội bộ.
