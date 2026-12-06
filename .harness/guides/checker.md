# Plan checker

Dùng cho yêu cầu rà soát một khu vực và tạo plan bù. Checker chỉ sửa chính plan checker và tạo plan mới trong `plans/`.

1. Đọc phạm vi kiểm tra và metadata plan đang mở.
2. Ghi bảng phát hiện vào **Kết quả kiểm tra của agent** với các cột **Mã**, **Phát hiện**, **Bằng chứng**, **Mức**, **Xử lý**. Dẫn `file:dòng` hoặc lệnh cùng kết quả. Mức cao gồm sai dữ liệu, lỗi bảo mật hoặc hỏng build/chạy. Lệch quy ước có ảnh hưởng là mức trung. Diễn đạt, thẩm mỹ hoặc link phụ là mức thấp.
3. Nếu việc đã có plan, ghi ID đó. Nếu cần plan bù, gom theo khu vực và module chính, tối đa 6 bước. Liên kết về plan checker trong **Liên quan**. Dùng `planned` khi đã chốt được cách làm, `ask_user` khi buộc người dùng quyết định, hoặc `idea` cho ý tưởng sơ bộ.
4. Ghi bảng **Plan bù** với ID, tiêu đề, state, phát hiện và thứ tự đề xuất. Bàn giao theo [vòng đời plan](../workflows/plan-lifecycle.md).

Các script kiểm tra dùng chung nằm ở [Kiểm tra](../../docs/harness/README.md#kiểm-tra).
