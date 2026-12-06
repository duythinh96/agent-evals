# Quy tắc cho plan

## Luôn tạo plan khi thực hiện yêu cầu

Mọi thay đổi repo phải có plan trong `plans/` **trước khi sửa**. Câu hỏi hoặc kiểm tra chỉ đọc có thể làm ngay.

- Yêu cầu mới → tạo plan mới trong `plans/` theo [mẫu plan](../guides/plan-template.md).
- Được giao implement một plan → dùng plan đã chỉ định theo mục [**Phạm vi theo loại yêu cầu**](#phạm-vi-theo-loại-yêu-cầu).
- Yêu cầu là feedback / tiếp nối của một plan chưa `done` → cập nhật plan đó (ghi vào `## Feedback`, chuyển `state: feedback` theo [vòng đời của plan](../workflows/plan-lifecycle.md), giữ `direct` nếu đang xử lý theo luồng trực tiếp). Plan `done` đã vào `timeline/` thì tạo plan mới có liên kết tới plan cũ.

## Phạm vi theo loại yêu cầu

- **Lên plan** chỉ tạo hoặc cập nhật plan.
- **Implement** triển khai theo plan đã chốt. Việc người dùng giao CLI làm ngay dùng `direct`.
- **Review** chỉ kiểm tra và ghi kết quả trong plan theo [role Code review](../roles/code-review.md).

Chọn state, xử lý feedback và bàn giao theo [vòng đời của plan](../workflows/plan-lifecycle.md).

## Cấu trúc nội dung

Dùng [mẫu plan](../guides/plan-template.md) và viết theo độ lớn thay đổi. Giữ chính xác heading `## Feedback` và `## Checklist kiểm thử` để công cụ đọc được.

## Tên tệp

Dùng `xxxxx-ten-plan.md` với ID năm chữ số, lớn hơn ID lớn nhất trong cả `plans/` và `timeline/`, bắt đầu từ `00001`. Tên viết thường, không dấu, phân cách bằng dấu gạch ngang. Khi chuyển vào `timeline/`, giữ nguyên tên.

## Metadata

Front matter YAML mở và đóng bằng `---`.

| Trường | Giá trị |
| --- | --- |
| `title`, `description` | Tên và mục tiêu ngắn |
| `state` | `idea`, `raw`, `ask_user`, `direct`, `planned`, `reviewable`, `feedback`, `done` |
| `status` | `doing` giữ module lúc làm, `idle` khi chờ hoặc bàn giao |
| `modules` | Danh sách YAML một dòng theo [bảng module](modules.md), ví dụ `[harness]`. Có thể dùng `[]` khi chưa rõ phạm vi. Điền đủ trước khi bàn giao hoặc triển khai. |
| `depends_on` | Tùy chọn. Danh sách YAML một dòng gồm ID plan năm chữ số dưới dạng chuỗi, ví dụ `["00201", "00202"]`. Thiếu trường hoặc `[]` nghĩa là không có phụ thuộc. Chỉ triển khai khi tất cả plan được liệt kê đã `done`. |
| `review` | Chuỗi `N/M`. N là số mục xác minh đạt, M là tổng mục checklist kiểm thử. |
| `approve` | Boolean YAML. `true` là reviewer được giao đã phê duyệt. |

Chỉ reviewer được giao ghi điểm và phê duyệt. Feedback mới đặt `approve: false` khi trường này có sẵn, đồng thời giữ `review` gần nhất.

Khai báo `depends_on` khi kết quả của một plan khác là điều kiện để bắt đầu triển khai. Ghi các plan chỉ dùng để tham khảo trong **Liên quan**. Xem [cách kiểm tra phụ thuộc](../workflows/plan-lifecycle.md#phụ-thuộc-giữa-các-plan).

## Duyệt hoàn thành (Done)

Xem [điều kiện Done](../workflows/plan-lifecycle.md#xác-nhận-hoàn-thành). Khi chuyển tệp, giữ nguyên checkbox.

## Checklist kiểm thử

Viết thao tác và kết quả mong đợi dưới `## Checklist kiểm thử`, dùng `- [ ]`. Đánh dấu `- [x]` khi người dùng xác nhận mục đạt. Khi feedback ảnh hưởng kết quả, mở lại mục liên quan. Agent ghi kiểm tra mình đã chạy và tick riêng **Checklist implement**.
