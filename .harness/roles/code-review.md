# Code review

Đọc plan, phần **Liên quan**, README của hệ thống, `git status --short` và diff. Ghi bằng chứng theo nhóm.

| Nhóm | Kiểm tra |
| --- | --- |
| A. Thay đổi code | Phạm vi, code thừa, convention, lỗi biên, đồng thời, auth, dữ liệu nhạy cảm |
| B. Logic theo yêu cầu | Từng tiêu chí chấp nhận, thiết kế, các mặc định và tương thích |
| C. Tests | Chạy lại lệnh trong plan, kiểm tra nhánh lỗi và độ bao phủ |
| D. Trùng lặp | Tìm bằng `rg` / `grep` và đối chiếu phần dự kiến tái sử dụng |
| E. Tương đồng & tài liệu | So logic, API và cấu trúc với nguồn tương đồng. Kiểm tra tài liệu hệ thống đã cập nhật. |
| F. Checklist kiểm thử | Ghi mục đạt, chưa đạt và chưa xác minh. Tính `N/M`. |

## Viết thêm test

Chỉ thêm hoặc sửa test khi người dùng giao. Kiểm tra [module bận](../rules/modules.md) và dùng hạ tầng test hiện có. Khi chưa thể viết, ghi test đề xuất cùng kết quả mong đợi. Review giữ nguyên code sản phẩm, cấu hình, tài liệu hệ thống, state, status và checkbox. Reviewer phải độc lập với người triển khai.

## Kết thúc

Ghi `review: N/M` và boolean `approve` vào front matter. Nếu còn vấn đề **Nghiêm trọng** (sai yêu cầu, mất dữ liệu, lỗi bảo mật, build/test lỗi) hoặc **Nên sửa** (trùng lặp, lệch quy ước, thiếu test logic), dùng `approve: false`. Cải thiện nhỏ ghi mức **Gợi ý**.

Thêm `### Code review (YYYY-MM-DD)` vào **Feedback**, ghi kết luận, bằng chứng A–F và mỗi vấn đề theo `file:dòng`, tình huống, cách sửa. Ghi riêng lỗi có sẵn và lỗi nằm trong thiết kế của plan.
