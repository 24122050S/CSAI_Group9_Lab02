# Tài liệu nội bộ — Nhóm 9, Project 2 (Griductive Solver)

Thư mục `docs/` dùng để **chạy thử, hiểu luật chơi và ôn vấn đáp**. Thư mục này **không** đưa vào file nộp (file zip chỉ gồm `Report.pdf` và `Source/`).

| File | Nội dung | Đọc khi nào |
| :--- | :--- | :--- |
| [01_huong_dan_chay.md](01_huong_dan_chay.md) | Cài đặt, chạy GUI / CLI / test / benchmark, tham quan giao diện, xử lý lỗi | Lần đầu mở project |
| [02_luat_choi.md](02_luat_choi.md) | Luật Griductive, các loại clue, cách suy luận, giải tay màn tutorial | Trước khi chơi thử |
| [03_kien_truc_va_ham.md](03_kien_truc_va_ham.md) | Giải thích **từng module, từng class, từng hàm quan trọng** và luồng dữ liệu | Ôn vấn đáp (đọc kỹ) |
| [04_on_tap_van_dap.md](04_on_tap_van_dap.md) | Câu hỏi vấn đáp khó, điểm yếu/giới hạn nên tự nói trước, kịch bản demo, lỗi đã sửa, checklist nộp bài | Tuần trước buổi vấn đáp |
| [custom_puzzle_format.md](custom_puzzle_format.md) + [sample_custom_3x3.json](sample_custom_3x3.json) | Định dạng file màn chơi JSON tự tạo (dùng với nút Tải JSON) và một file mẫu 3×3 | Khi muốn tự viết màn chơi |

Các bản nháp cũ trong `Report/` (viva guide, kịch bản video, report draft) đã bị xóa khỏi repo. Nội dung ôn tập nay nằm hết trong file 04.

> Ghi chú thay đổi (23/11/2026): đã sửa lỗi `/api/uniqueness` gửi **toàn bộ đáp án ẩn** về trình duyệt (nhánh `fix/kien/uniqueness-leak`). Chi tiết ở mục 7 của file 04. Docs đã được cập nhật theo giao diện "Hồ sơ thám tử" mới (So sánh DPLL, phím tắt, Sáng/Tối, ghi chú nháp).
