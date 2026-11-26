# Vòng đời của plan

| `state` | Khi dùng | Bước tiếp theo |
| --- | --- | --- |
| `idea` | Ý tưởng còn sơ bộ | Xác định đầu bài rồi chuyển `raw` |
| `raw` | Đã có đầu bài, đang lập plan | Chọn `planned`, `direct` hoặc `ask_user` theo yêu cầu |
| `ask_user` | Có quyết định thiết yếu phải do người dùng chốt | Đợi trả lời rồi quay lại luồng ban đầu |
| `direct` | Người dùng giao CLI trong phiên hiện tại triển khai hoặc xử lý feedback | Kiểm tra, bàn giao trực tiếp và đợi xác nhận |
| `planned` | Plan đã chốt, có thể đang chờ plan tiên quyết | Khi đủ điều kiện thì implement, làm xong chuyển `reviewable` |
| `reviewable` | Đã triển khai, chờ review | Xác nhận `done` hoặc nhận `feedback` |
| `feedback` | Plan đã review có phản hồi cần xử lý | Sửa xong chuyển `reviewable` |
| `done` | Đã xác nhận hoàn thành | Đặt `status: idle`, chuyển vào `timeline/` và giữ tên tệp |

## Phụ thuộc giữa các plan

Trước mỗi lượt triển khai, agent tra từng ID trong `depends_on` ở `plans/` và `timeline/`, rồi đọc `state` của plan được tham chiếu. Chỉ bắt đầu khi mỗi ID xác định được một plan và tất cả đều có `state: done`. Nếu còn plan chưa `done`, có ID không tìm thấy hoặc ID bị trùng, giữ nguyên `state` hiện tại, giữ `status: idle` và báo rõ ID đang chặn. Khi đủ điều kiện về phụ thuộc, kiểm tra [module bận](../rules/modules.md) trước khi đặt `status: doing`.

Áp dụng cho cả `direct`, `planned` và `feedback`. Nếu phải chờ kết quả khảo sát mới viết được plan, ghi điều kiện đó trong **Yêu cầu** của `idea`.

## Chờ quyết định với ask_user

Dùng `ask_user / idle` khi thiếu thông tin hoặc quyết định có thể làm đổi đáng kể kết quả và agent chưa có mặc định đủ căn cứ. Quyết định nhỏ có thể đảo ngược thì ghi mặc định có căn cứ và tiếp tục.

Trong **Điểm cần người dùng xác nhận**, ghi một câu hỏi cụ thể, ảnh hưởng nếu chọn sai, phương án khả thi và luồng tiếp tục dự kiến. Sau khi người dùng trả lời, ghi quyết định vào plan và cập nhật Steps. Nếu chỉ được giao lên plan, chốt thành `planned / idle`. Nếu đã được giao triển khai trực tiếp, chuyển lại `direct` rồi kiểm tra module trước khi làm. Với feedback, quay lại `feedback` sau khi chốt cách xử lý.

Ví dụ, với yêu cầu “lên plan và làm luôn” có quyết định bắt buộc, luồng là `direct / idle → ask_user / idle → direct / idle → direct / doing`. Nếu đang triển khai lúc phát hiện thiếu quyết định, ghi phần đã làm và điều kiện còn thiếu trước khi nhả module.

## Làm trực tiếp với direct

Khi người dùng nói “lên plan và làm luôn”, “sửa luôn feedback này” hoặc giao một thay đổi trực tiếp cho CLI, đặt plan mới hoặc plan đang mở là `direct / idle` ngay từ đầu.

1. Viết hoặc cập nhật plan và khai báo đủ module. Kiểm tra [phụ thuộc](#phụ-thuộc-giữa-các-plan) và [module bận](../rules/modules.md) trước khi đặt `direct / doing`.
2. Trong lúc triển khai, chỉ đổi sang `ask_user / idle` khi thực sự cần một quyết định bắt buộc. Nếu dừng hoặc bàn giao kết quả, đặt `direct / idle` để nhả module.
3. Khi triển khai xong, ghi kiểm tra và bàn giao trong phiên CLI. Feedback tiếp theo ghi vào chính plan và giữ `direct`. Khi người dùng xác nhận hoàn thành, đặt `done / idle` rồi chuyển tệp vào `timeline/`.
4. Chỉ chuyển sang `planned`, `feedback` hoặc `reviewable` khi người dùng yêu cầu bàn giao cho agent hoặc phiên khác.

## Xác nhận hoàn thành

- `status: doing` giữ module ở mọi state. Sau khi dừng, chờ quyết định hoặc bàn giao, trả về `idle`.
- Điều kiện Done là `approve: true` hoặc checklist kiểm thử được người dùng xác nhận đủ. Feedback mới vô hiệu hóa approve và mở lại mục checklist bị ảnh hưởng.
- Agent implement không tự phê duyệt. Review do [role Code review](../roles/code-review.md) độc lập thực hiện hoặc người dùng xác nhận.
