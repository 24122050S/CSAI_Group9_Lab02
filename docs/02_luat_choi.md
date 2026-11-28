# 02 — Luật chơi Griductive (bản của đồ án)

## 1. Ý tưởng một câu

Mỗi ô trên lưới N×N là một người, **bí mật** là *Tội phạm* (Criminal) hoặc *Vô tội* (Innocent). Bạn phải xác định tất cả mọi người, **từng người một**, và **chỉ được kết luận khi chứng minh được bằng logic** từ những gì đang công khai. **Không được đoán.**

## 2. Bàn chơi

- Lưới N×N với N ∈ {3, 4, 5}.
- **Hàng** đánh số 1..N từ trên xuống, **cột** đánh chữ A, B, C… từ trái sang phải. Ô `C2` là cột C, hàng 2.
- Tên nhân vật xếp theo **thứ tự ABC** khi đọc theo hàng (A1 = Abel, B1 = Bea, C1 = Clara, A2 = Derek…). Bộ nạp màn chơi bắt buộc điều này.
- Mỗi thẻ có: tên, nghề, trạng thái ẩn và **một clue** (manh mối).
- Đầu ván, một vài thẻ đã **ngửa**: ta biết trạng thái của họ và đọc được clue của họ. Các thẻ còn lại **úp**.
- **Mọi clue đã lộ đều ĐÚNG**, bất kể người nói là tội phạm hay vô tội. Đây **không phải** câu đố "kẻ nói thật / kẻ nói dối".
- Tên và nghề **không mang ý nghĩa logic**, trừ khi clue nhắc trực tiếp (ví dụ "tất cả Cook").

## 3. Vòng chơi

Ở bước t, **kho tri thức KB_t** chỉ gồm: các clue đang ngửa và trạng thái của các thẻ đã ngửa.

1. Chọn một người chưa biết, bấm **Vô tội** hoặc **Tội phạm**.
2. Hệ thống kiểm tra xem kết luận đó có **bắt buộc đúng** từ KB_t không:
   - Nếu đúng là bắt buộc thì **ACCEPTED**: thẻ lật, trạng thái được đánh dấu, clue của người đó lộ ra và KB_t có thêm thông tin, thành KB_{t+1}.
   - Nếu cả hai khả năng đều còn có thể xảy ra thì **NOT_PROVABLE**: bị từ chối, bàn giữ nguyên. **Đoán trúng cũng bị từ chối.**
   - Nếu KB_t chứng minh điều **ngược lại** thì **CONTRADICTED**: bị từ chối, bàn giữ nguyên.
3. Lặp lại cho đến khi lật hết bàn (**SOLVED**).

Một màn hợp lệ có **đúng một** cách gán Tội phạm/Vô tội cho cả bàn thỏa mọi clue.

### "Bắt buộc đúng" nghĩa là gì?

Hình dung mọi cách gán Tội phạm/Vô tội cho các thẻ úp mà **không mâu thuẫn** với KB_t (mỗi cách như vậy gọi là một *mô hình*, hay "thế giới có thể").

- Nếu **trong mọi mô hình** X đều là tội phạm thì X **chứng minh được** là Tội phạm.
- Nếu có mô hình X là tội phạm **và** có mô hình X vô tội thì X **chưa xác định** (UNKNOWN).

Máy kiểm tra bằng **phản chứng**: muốn chứng minh "X là Tội phạm", nó giả sử X Vô tội rồi hỏi SAT solver có mô hình nào không. Nếu **không có (UNSAT)** thì giả sử sai, X bắt buộc là Tội phạm.

## 4. Các loại clue

### 4.1. Vùng (region): clue đếm trên tập ô nào

| Vùng | Ý nghĩa | Ví dụ hiển thị |
| :--- | :--- | :--- |
| `ROW` | Cả hàng | "row 1" |
| `COL` | Cả cột | "column C" |
| `NEIGHBORS` | Các ô **chạm** vào ô X (ngang, dọc, **chéo**), không tính X. Ô giữa có 8, ô cạnh 5, ô góc 3 | "the neighbors of Eliza (B2)" |
| `CELL_LIST` | Danh sách ô cụ thể, không trùng | "{Hannah (B3), Ivy (C3)}" |
| *Mở rộng:* `INTERSECTION` | Giao của 2 vùng | "the neighbors of Abel (A1) ∩ column B" |
| *Mở rộng:* `COMMON_NEIGHBORS` | Hàng xóm chung của 2 người | "common neighbors of Grant (A3) and Abel (A1)" |
| *Mở rộng:* `CORNERS` | 4 góc bàn | "the four corners" |
| *Mở rộng:* `BOUNDARY` | Toàn bộ viền ngoài | "the board boundary" |
| *Mở rộng:* `BETWEEN` | Các ô nằm **giữa** 2 người cùng hàng/cột | (chỉ có trong test, chưa dùng ở màn nào) |
| *Mở rộng:* `DIRECTIONAL` | Các ô bên trái/phải/trên/dưới một người | "cells below Abel (A1)" |
| *Mở rộng:* `PROFESSION` | Mọi người có cùng nghề | "all Cooks" |

### 4.2. Sáu mẫu clue bắt buộc (core)

| Loại | Ý nghĩa | Ví dụ thật trong game | Logic |
| :--- | :--- | :--- | :--- |
| `FACT` | Một người cụ thể có trạng thái cho trước | "Clara is a Criminal." (chỉ xuất hiện bên trong clue ghép của màn `3x3_06`) | `C_i` hoặc `¬C_i` |
| `SAME` | Hai người cùng trạng thái | "Eliza and Grant have the same status." | `C_i ↔ C_j` |
| `DIFFERENT` | Hai người khác trạng thái | "Bea and Derek have different statuses." | `C_i ⊕ C_j` |
| `EXACTLY` | Đúng k người trong vùng là tội phạm | "Exactly 2 people in row 1 are criminals." | `ΣC_i = k` |
| `AT_LEAST` | Ít nhất k | "At least 3 people in the neighbors of Eliza (B2) are criminals." | `ΣC_i ≥ k` |
| `AT_MOST` | Nhiều nhất k | "At most 1 people in row 3 are criminals." | `ΣC_i ≤ k` |
| `NO` | Không ai trong vùng là tội phạm (= `EXACTLY 0`) | "There are no criminals in {Hannah (B3), Ivy (C3)}." | `ΣC_i = 0` |

Một số clue đếm **người Vô tội** thay vì Tội phạm (trường `target_status`), ví dụ "Exactly 8 people in the board boundary are innocents."

### 4.3. Năm họ mở rộng (đề chỉ yêu cầu ≥ 2)

| # | Loại | Ví dụ thật | Ý nghĩa |
| :--- | :--- | :--- | :--- |
| 1 | Vùng nâng cao | (bảng 4.1) | Giao, hàng xóm chung, góc, viền, giữa, theo hướng, theo nghề |
| 2 | `MORE_CRIMINALS` / `EQUAL_CRIMINALS` | "There are more criminals in row 2 than in row 4." / "Row 1 and row 5 have the same number of criminals." | So sánh số tội phạm giữa 2 vùng |
| 3 | `PARITY` | "There is an odd number of criminals in row 2." | Số tội phạm trong vùng là lẻ/chẵn |
| 4 | `COMPOUND` (`AND`/`OR`/`IMPLIES`) | "If Clara is a Criminal, then neither Derek nor Franz is a Criminal." | Ghép nhiều clue bằng VÀ / HOẶC / NẾU…THÌ |
| 5 | `CONNECTED` | "All criminals in the neighbors of Franz (C2) are orthogonally connected." | Các tội phạm trong vùng tạo thành **một khối liền** theo cạnh (không tính chéo). Từ 0 đến 1 tội phạm thì luôn đúng |

## 5. Giải tay màn tutorial (`3x3_01_core_intro`)

Bàn (đáp án được che, lời giải ở dưới):

| | A | B | C |
| :---: | :---: | :---: | :---: |
| **1** | Abel (Cook) | Bea (Guard) | Clara (Cook) |
| **2** | Derek (Clerk) | Eliza (Detective) | Franz (Guard) |
| **3** | Grant (Farmer) | Hannah (Cook) | Ivy (Detective) |

Ban đầu chỉ có **A1 Abel = Vô tội** ngửa, với clue *"Exactly 2 people in row 1 are criminals."*

| Bước | Suy luận (chỉ dùng thông tin đang ngửa) | Kết luận | Clue mới lộ ra |
| :---: | :--- | :--- | :--- |
Cột "Ô bị ép" là những ô agent thấy **chứng minh được** ở đầu bước đó (lấy từ trace thật). Agent luôn chọn ô **đầu tiên theo thứ tự hàng** (A1, B1, C1, A2…).

| Bước | Ô bị ép | Suy luận (chỉ dùng thông tin đang ngửa) | Kết luận | Clue mới lộ ra |
| :---: | :--- | :--- | :--- | :--- |
| 1 | B1, C1 | Hàng 1 có đúng 2 tội phạm, Abel vô tội nên **Bea và Clara đều là tội phạm** | **B1 Bea = Tội phạm** | "Bea and Derek have different statuses." |
| 2 | C1, A2 | C1 vẫn từ clue A1. Mới: Bea ≠ Derek, Bea tội phạm nên Derek vô tội. C1 đứng trước A2 theo thứ tự hàng | **C1 Clara = Tội phạm** | "Exactly 1 person in column C is a Criminal." |
| 3 | A2, C2, C3 | Mới: cột C có đúng 1 tội phạm và đó là Clara, nên **Franz (C2) và Ivy (C3) vô tội** | **A2 Derek = Vô tội** | "Exactly 1 person in row 2 is a Criminal." |
| 4 | B2, C2, C3 | Mới: hàng 2 có đúng 1 tội phạm mà Derek, Franz vô tội nên **Eliza là tội phạm** | **B2 Eliza = Tội phạm** | "At least 3 people in the neighbors of Eliza (B2) are criminals." |
| 5 | C2, C3 | (từ cột C) | **C2 Franz = Vô tội** | "Eliza and Grant have the same status." |
| 6 | A3, C3 | Mới: Eliza = Grant, Eliza tội phạm nên Grant tội phạm | **A3 Grant = Tội phạm** | "At most 1 people in row 3 are criminals." |
| 7 | B3, C3 | Mới: hàng 3 có tối đa 1 tội phạm, đã có Grant, nên Hannah vô tội | **B3 Hannah = Vô tội** | "There are no criminals in {Hannah (B3), Ivy (C3)}." |
| 8 | C3 | (từ cột C) | **C3 Ivy = Vô tội** | "Grant and Ivy have different statuses." |

Kết quả: 8 bước, **5 đợt (waves)**, khớp với `8 steps (5 waves)` mà CLI in ra. Code (`DeductiveLogicAgent.solve`) mở **đợt mới** mỗi khi ô được chọn **không** nằm trong nhóm ô bị ép của đợt trước, tức là ô đó chỉ chứng minh được nhờ clue vừa lộ. Năm đợt là: {B1, C1}, {A2}, {B2, C2}, {A3}, {B3, C3}.

Số mệnh đề CNF của KB_t tăng dần theo từng bước: 5 → 8 → 13 → 18 → 47 → 50 → 54 → 57. Bước 5 tăng vọt vì clue "At least 3 trong 8 hàng xóm" sinh ra C(8,6) = 28 mệnh đề.

**Thử sai cố ý ở bước 0:**
- Bấm "Tội phạm" cho **B2 Eliza**: **NOT_PROVABLE**. Eliza đúng là tội phạm, nhưng lúc này chỉ biết về hàng 1 nên chưa chứng minh được.
- Bấm "Vô tội" cho **B1 Bea**: **CONTRADICTED**, vì KB_0 đã chứng minh Bea là tội phạm.

## 6. Các trạng thái kết thúc của agent

| Trạng thái | Khi nào | Màn ví dụ |
| :--- | :--- | :--- |
| `SOLVED` | Đã lật hết | Hầu hết các màn |
| `STUCK` | Còn thẻ úp nhưng **không ô nào bị ép** (nhiều mô hình còn mở). Agent **dừng, không đoán** | `3x3_04_ambiguous_case`: giải B1, C1 rồi dừng |
| `INCONSISTENT` | KB_t tự mâu thuẫn (UNSAT), không còn mô hình nào | `3x3_05_inconsistent_case`: "đúng 2 tội phạm ở hàng 1" và "không có tội phạm ở hàng 1" cùng lúc |

## 7. Mẹo chơi tay

- Bắt đầu từ clue có `EXACTLY`, `NO` hoặc `AT_MOST 0`: chúng ép nhiều ô nhất.
- Khi một vùng đã có đủ k tội phạm cho `EXACTLY k`/`AT_MOST k`, các ô còn lại trong vùng là vô tội. Khi số ô chưa biết vừa bằng số tội phạm còn thiếu thì tất cả là tội phạm.
- Bấm vào thẻ ngửa để xem clue tô những ô nào. Bị kẹt thì bấm **Gợi ý**: nó chỉ ô kế tiếp chứng minh được và **tập clue tối thiểu** cần dùng.
