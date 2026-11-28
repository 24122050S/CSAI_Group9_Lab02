# Hướng Dẫn Định Dạng JSON Màn Chơi Tùy Chỉnh (Custom Puzzle Schema)

Tài liệu này mô tả cấu trúc file `.json` để bạn tự tạo màn chơi **Griductive** và nạp trực tiếp vào Web GUI (nút **Tải JSON** / **Load JSON**) hoặc chạy qua CLI:

```bash
cd Source
python main.py --cli ../docs/sample_custom_3x3.json
```

File ví dụ hoàn chỉnh sẵn sàng nạp thử: [`docs/sample_custom_3x3.json`](sample_custom_3x3.json).

---

## 1. Cấu trúc tổng thể (Top-Level Fields)

| Trường | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `puzzle_id` | `string` | Khuyến nghị | Mã định danh duy nhất của màn chơi (mặc định `"custom_puzzle"`). |
| `title` | `string` | Khuyến nghị | Tên hiển thị của màn chơi trên giao diện. |
| `difficulty` | `string` | Tùy chọn | Nhãn độ khó (`"Easy"`, `"Medium"`, `"Hard"`, `"Stress"`, ...). |
| `grid_size` | `int` | **Có** | Kích thước lưới $N \times N$ ($N \ge 2$, chuẩn đề bài là `3`, `4`, hoặc `5`). |
| `description` | `string` | Tùy chọn | Mô tả ngắn về màn chơi. |
| `initial_revealed` | `list[str]` | **Có** | Danh sách tối thiểu 1 mã ô mở sẵn ban đầu (không trùng lặp), vd `["A1"]`. |
| `allow_inconsistent` | `bool` | Tùy chọn | Mặc định `false`. Nếu `false`, mọi manh mối bắt buộc phải đúng với `status` thật. |
| `enforce_alphabetical_names` | `bool` | Tùy chọn | Mặc định `true`: kiểm tra tên nhân vật theo thứ tự alphabet từ `A1` đến hết lưới. |
| `cards` | `list[object]` | **Có** | Đúng $N^2$ phần tử tương ứng đủ các ô từ hàng `1..N`, cột `A..`. |

---

## 2. Cấu trúc mỗi thẻ nhân vật (`cards[]`)

| Trường | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `cell_id` | `string` | **Có** | Tọa độ ô dạng `<Cột><Hàng>`, vd `"A1"`, `"C2"`. |
| `name` | `string` | **Có** | Tên nhân vật (duy nhất trên bàn cờ). |
| `profession` | `string` | Tùy chọn | Nghề nghiệp (`"Cook"`, `"Guard"`, `"Detective"`, `"Clerk"`, `"Farmer"`, `"Painter"`, `"Astronaut"`, ...). |
| `status` | `string` | **Có** | Thân phận ẩn thật sự: `"CRIMINAL"` hoặc `"INNOCENT"`. |
| `clue` | `object \| null` | Tùy chọn | Manh mối gắn trên thẻ (khi thẻ được lật). |

---

## 3. Các loại Vùng (`region`) được hỗ trợ

### 4 Vùng Cốt Lõi (Bắt buộc)
1. **Hàng (`ROW`):** `{"type": "ROW", "row": 1}` (đánh số từ `1` đến $N$).
2. **Cột (`COL`):** `{"type": "COL", "col": "B"}` (chữ cái từ `A` trở đi).
3. **Hàng xóm 8 hướng (`NEIGHBORS`):** `{"type": "NEIGHBORS", "target": "B2"}` (`target` có thể là `cell_id` hoặc tên nhân vật; không tính chính ô đó).
4. **Danh sách ô tường minh (`CELL_LIST`):** `{"type": "CELL_LIST", "cells": ["A1", "B2", "C3"]}` (không được trùng ô).

### 7 Vùng Mở Rộng (Extension 1)
5. **Giao nhiều vùng (`INTERSECTION`):** `{"type": "INTERSECTION", "sub_regions": [<region1>, <region2>]}`
6. **Hàng xóm chung (`COMMON_NEIGHBORS`):** `{"type": "COMMON_NEIGHBORS", "target": "A1", "target2": "C1"}`
7. **4 góc (`CORNERS`):** `{"type": "CORNERS"}`
8. **Đường viền (`BOUNDARY`):** `{"type": "BOUNDARY"}`
9. **Các ô nằm giữa (`BETWEEN`):** `{"type": "BETWEEN", "target": "A1", "target2": "C1"}` (phải cùng hàng hoặc cùng cột)
10. **Theo hướng (`DIRECTIONAL`):** `{"type": "DIRECTIONAL", "target": "A2", "direction": "RIGHT"}` (`LEFT` \| `RIGHT` \| `ABOVE` \| `BELOW`)
11. **Theo nghề (`PROFESSION`):** `{"type": "PROFESSION", "profession": "Cook"}`

---

## 4. Các mẫu Manh Mối (`clue`) được hỗ trợ

Mỗi `clue` có `clue_id` (duy nhất trong toàn bộ puzzle), `owner_cell`, `type`, và `text` (tùy chọn; nếu bỏ trống hệ thống tự sinh câu hiển thị song ngữ). Ngoài ra, các manh mối đếm/so sánh/chẵn lẻ/liên thông hỗ trợ thêm `"target_status": "CRIMINAL" | "INNOCENT"` (mặc định `"CRIMINAL"`).

### 6 Mẫu Cốt Lõi
- **`FACT`:** `{"type": "FACT", "target": "B1", "status": "CRIMINAL"}`
- **`SAME`:** `{"type": "SAME", "target1": "A1", "target2": "C2"}`
- **`DIFFERENT`:** `{"type": "DIFFERENT", "target1": "B1", "target2": "A2"}`
- **`EXACTLY`:** `{"type": "EXACTLY", "count": 2, "region": <region>}`
- **`NO`** *(tương đương `EXACTLY` với `count = 0`)*: `{"type": "NO", "region": <region>}`
- **`AT_LEAST`:** `{"type": "AT_LEAST", "count": 1, "region": <region>}`
- **`AT_MOST`:** `{"type": "AT_MOST", "count": 2, "region": <region>}`

### 4 Nhóm Mẫu Mở Rộng (Extensions 2–5)
- **So sánh 2 vùng (`MORE_CRIMINALS`, `EQUAL_CRIMINALS`):**
  `{"type": "MORE_CRIMINALS", "region": <region1>, "region2": <region2>}`
- **Chẵn lẻ (`PARITY`):**
  `{"type": "PARITY", "parity": "ODD", "region": <region>}` (`"ODD"` hoặc `"EVEN"`)
- **Liên thông cạnh 4 hướng (`CONNECTED`):**
  `{"type": "CONNECTED", "region": <region>, "target_status": "CRIMINAL"}`
- **Manh mối ghép (`COMPOUND`):**
  `{"type": "COMPOUND", "operator": "AND", "sub_clues": [<clue1>, <clue2>]}` (`operator` là `"AND"`, `"OR"`, hoặc `"IMPLIES"`; lưu ý không đặt `CONNECTED` trong vế điều kiện `sub_clues[0]` của `IMPLIES`).

---

## 5. Quy tắc kiểm tra khi nạp file (`PuzzleLoader`)

1. Đủ $N^2$ thẻ hợp lệ, không trùng `cell_id` hoặc `clue_id`.
2. Tham số manh mối hợp lệ ($0 \le k \le |R|$, `target1 != target2`, danh sách `CELL_LIST` không trùng).
3. Nếu `allow_inconsistent` là `false`, mọi manh mối phải đánh giá ra `True` trên `status` của `cards`.
4. Để chơi mượt không cần đoán mò, bạn có thể bấm **Kiểm tra Duy nhất** và **Tự động giải** ngay sau khi tải file lên GUI.
