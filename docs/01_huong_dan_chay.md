# 01 — Hướng dẫn chạy project

## 1. Yêu cầu

- **Python 3.10 trở lên** (máy đang dùng Python 3.12.6).
- Thư viện trong `Source/requirements.txt`: `Flask` (web GUI), `matplotlib` (vẽ biểu đồ benchmark), `pytest` (chạy test).
  Không có thư viện SAT nào: DPLL là tự viết.

Cài một lần (nếu máy khác chưa có):

```powershell
cd "D:\study_file\Cơ sở AI\Lab2\CSAI_Group9_Lab02\Source"
pip install -r requirements.txt
```

> **Mọi lệnh bên dưới đều chạy từ thư mục `Source/`.** `main.py` tự thêm `Source/` vào `sys.path`, nhưng `pytest` và đường dẫn puzzle (`puzzles/...`) thì tính theo thư mục hiện tại.

---

## 2. Chạy game có giao diện (GUI)

```powershell
cd "D:\study_file\Cơ sở AI\Lab2\CSAI_Group9_Lab02\Source"
python main.py
```

- Terminal in ra `Griductive Solver GUI running at: http://127.0.0.1:5050`, sau khoảng 1 giây trình duyệt tự mở trang đó.
- Nếu cổng 5050 đang bận, chương trình tự chọn cổng trống khác. **Hãy đọc URL in ra trong terminal.**
- Dừng server: bấm `Ctrl + C` trong terminal.

Tùy chọn:

| Lệnh | Tác dụng |
| :--- | :--- |
| `python main.py --port 8000` | Chạy ở cổng 8000 |
| `python main.py --no-browser` | Không tự mở trình duyệt (tự mở URL bằng tay) |

### 2.1. Tham quan giao diện

Giao diện kiểu "Hồ sơ thám tử", mặc định là **tiếng Việt**.

**Hàng trên cùng (tiện ích)**

| Nút | Chức năng |
| :--- | :--- |
| **Hồ sơ vụ án** (dropdown) | Chọn 1 trong 19 màn có sẵn (3×3, 4×4, 5×5), tương ứng Load trong đề |
| **Tải JSON** | Nạp một file màn chơi `.json` tự tạo, tương ứng Load trong đề. Định dạng file xem ở [custom_puzzle_format.md](custom_puzzle_format.md), có file mẫu [sample_custom_3x3.json](sample_custom_3x3.json) |
| **3×3/4×4** + **Tạo màn mới** | Sinh một màn ngẫu nhiên đạt chuẩn "không đoán mò" (gọi `POST /api/generate`) |
| Loa + thanh âm lượng | Bật/tắt nhạc nền Jazz-Noir và chỉnh âm lượng (phím `M`) |
| **Phím tắt** | Hiện dải phím tắt |
| **Sáng / Tối** | Đổi giao diện "Hồ sơ giấy" / "Phòng thám tử" (phím `D`) |
| **VI / EN** | Đổi ngôn ngữ (phím `L`) |

**Thanh công cụ**, chia làm 3 nhóm:

| Nhóm | Nút | Chức năng | Yêu cầu đề (mục 4.1) |
| :--- | :--- | :--- | :--- |
| Điều tra | **Chơi lại** (`R`) | Đưa bàn về trạng thái mở đầu, xóa lịch sử | Restart |
| Điều tra | **Gợi ý** (`H`) | Tô ô có thể chứng minh tiếp theo và các clue cần dùng để chứng minh nó (MUS) | Hint |
| Điều tra | **Xóa nháp** | Xóa ghi chú nháp (chỉ hiện khi đã có ghi chú) | (thêm) |
| Bộ giải DPLL | **Giải 1 bước** (`Space`) | Agent tự đi đúng 1 nước | (thêm) |
| Bộ giải DPLL | **Tự động giải** + chọn tốc độ | Agent đi liên tục, bấm lần nữa để tạm dừng. Tốc độ "Tức thì" giải hết trong 1 lần gọi | Auto Solve |
| Phân tích AI | **Soi CNF (KB_t)** (`C`) | Xem toàn bộ mệnh đề CNF hiện tại: theo từng thẻ, bảng ánh xạ biến, định dạng DIMACS (có nút tải `.cnf`) | (thêm, rất hữu ích khi vấn đáp) |
| Phân tích AI | **So sánh DPLL** (`B`) | Chạy thử 3 cấu hình (Fixed Order / Jeroslow-Wang / JW + PLE + Witness) trên màn hiện tại, **không làm thay đổi bàn đang chơi**. Hiển thị SAT calls, decisions, backtracks, thời gian, kèm số mệnh đề của 2 kiểu mã hóa | (thêm, khớp mục thực nghiệm 4.5) |
| Phân tích AI | **Kiểm tra Duy nhất** | Kiểm tra toàn bộ bộ clue có đúng 1 nghiệm không | Uniqueness check (mục 4.4) |

Phía trên bàn cờ có đồng hồ, độ chính xác của người chơi (số lần kết luận sai), độ khó và thanh tiến độ. Khi giải xong sẽ hiện banner "Phá án hoàn hảo" kèm nút **Màn tiếp theo →**.

**Bàn cờ (giữa)**

- Mỗi thẻ có: tọa độ (`A1`, `B2`…), chân dung minh họa theo nghề, tên, nghề nghiệp.
- **Thẻ úp** (chưa biết): có 2 nút **Vô tội** / **Tội phạm** để bạn kết luận.
- **Thẻ ngửa** (đã chứng minh): có màu xanh (Vô tội) hoặc đỏ (Tội phạm) và hiện clue của người đó.
- **Bấm vào một thẻ ngửa** để tô sáng các ô mà clue đó nhắc tới hoặc đếm. Với clue so sánh hai vùng thì vùng thứ hai được tô màu khác. Bấm `Esc` để bỏ chọn.
- Bấm vào **tiêu đề hàng/cột** để tô sáng cả hàng/cột đó.
- **Chuột phải thẻ úp** để ghi chú nháp (chỉ là ghi chú của người chơi, không ảnh hưởng tới KB_t).

**Thanh trạng thái** (dưới toolbar) báo kết quả mỗi nước:

| Mã | Ý nghĩa |
| :--- | :--- |
| `ACCEPTED` | Kết luận đúng và **đã được chứng minh**, thẻ lật ra, clue mới hiện ra |
| `NOT_PROVABLE` | Chưa đủ cơ sở: cả 2 khả năng đều còn mở. **Kể cả khi bạn đoán trúng cũng bị từ chối** |
| `CONTRADICTED` | Các clue hiện tại chứng minh điều **ngược lại** |
| `INCONSISTENT_KB` | Bản thân các clue đang ngửa đã mâu thuẫn nhau (màn `3x3_05_inconsistent_case`) |
| `SOLVED` | Đã chứng minh toàn bộ bàn |

**Bảng bên phải**

- *Cấu hình*: chọn kiểu mã hóa đếm (Tổ hợp trực tiếp / Sinz), chiến lược chọn biến DPLL (cố định / Jeroslow-Wang), bật tắt khử literal thuần (PLE) và cắt tỉa theo mô hình mẫu (witness).
- *Kho tri thức KB_t*: số biến chính, biến phụ, số mệnh đề, số lần gọi SAT, số lần lan truyền, phân nhánh, quay lui, thời gian. Số liệu cộng dồn theo phiên chơi.
- Nút *⚡ So sánh A/B*: giống nút So sánh DPLL, kết quả hiện ngay trong bảng.
- *Lịch sử suy diễn*: mỗi bước có ô được chọn, kết luận, các truy vấn SAT (`KB_t ∧ ¬C_x` → SAT/UNSAT) và clue mới lộ ra. Nước bạn tự đi được ghi kèm nhãn `[Manual]`. **Bấm vào một bước** để tô sáng lại bằng chứng của bước đó trên bàn cờ. Hai nút **JSON** / **MD** tải toàn bộ vết suy diễn về máy.

### 2.2. Kịch bản chơi thử 5 phút

1. Chọn màn **"3x3 Stage 1 — Tutorial Watch"** (màn mặc định khi mở).
2. Chỉ có thẻ `A1` (Abel) đang ngửa: *"Exactly 2 people in row 1 are criminals."*, Abel là Vô tội.
3. Thử bấm **Tội phạm** cho `B2` (Eliza): bị **NOT_PROVABLE**. Thật ra Eliza đúng là tội phạm, nhưng lúc này chưa chứng minh được.
4. Thử bấm **Vô tội** cho `B1` (Bea): bị **CONTRADICTED**, vì hàng 1 phải có 2 tội phạm mà Abel vô tội, nên Bea và Clara bắt buộc là tội phạm.
5. Bấm **Tội phạm** cho `B1`: **ACCEPTED**, thẻ lật và hiện clue mới.
6. Bấm vào thẻ `A1` để xem clue tô sáng hàng 1.
7. Bấm **Gợi ý**, rồi **Soi CNF** để xem KB_t đang có những mệnh đề gì.
8. Chọn tốc độ "Chậm / Demo" và bấm **Tự động giải** để xem agent giải hết.
9. Chọn màn `4x4_06_coupled_crucible` rồi bấm **So sánh DPLL**: Jeroslow-Wang quay lui ít hơn Fixed Order, và witness pruning gọi SAT ít hơn.
10. Thử thêm màn `3x3_04_ambiguous_case` (agent dừng ở **STUCK**) và `3x3_05_inconsistent_case` (báo **INCONSISTENT**).

Lời giải đầy đủ của màn tutorial có trong [02_luat_choi.md](02_luat_choi.md#5-giải-tay-màn-tutorial-3x3_01_core_intro).

---

## 3. Chạy solver trên dòng lệnh (CLI)

In ra từng bước suy diễn của agent cho một màn:

```powershell
python main.py --cli puzzles/3x3/3x3_01_core_intro.json
python main.py --cli puzzles/5x5/5x5_03_single_seed_stress.json --encoding SEQUENTIAL --heuristic JEROSLOW_WANG --prune
```

| Cờ | Giá trị | Mặc định |
| :--- | :--- | :--- |
| `--encoding` | `COMBINATORIAL` hoặc `SEQUENTIAL` | `COMBINATORIAL` |
| `--heuristic` | `FIXED_ORDER` hoặc `JEROSLOW_WANG` | `FIXED_ORDER` |
| `--prune` | Bật witness pruning | tắt |

Kết quả mẫu (màn tutorial):

```
Complete Clue Set Uniqueness: consistent=True, unique=True (9 primary + 0 aux vars, 52 clauses)
  Step # 1: Bea      (B1) -> CRIMINAL | SAT calls=15 | New clue: Bea and Derek have different statuses.
  ...
  Step # 8: Ivy      (C3) -> INNOCENT | SAT calls= 3 | New clue: Grant and Ivy have different statuses.
Terminal State : SOLVED
Steps / Waves  : 8 steps (5 waves)
Total SAT Calls: 75
DPLL Counters  : 3 decisions, 449 propagations, 0 backtracks
```

---

## 4. Chạy test

```powershell
python -m pytest tests -v
```

Hiện có **45 test, tất cả pass** (khoảng 20–35 giây). Các file test:

| File | Kiểm tra gì |
| :--- | :--- |
| `test_dpll.py` | Ví dụ trang 4 của đề, pigeonhole PHP(4,3) UNSAT có quay lui, gán đủ biến tự do, `SolverTimeoutError`, khử literal thuần |
| `test_puzzle_loader.py` | Loader bắt lỗi file JSON (trùng `clue_id`, clue sai với đáp án, thiếu thẻ mở đầu…) |
| `test_cnf_vs_semantic.py` | **So CNF với bộ đánh giá ngữ nghĩa trên cả 2⁹ = 512 phép gán** cho mọi loại clue |
| `test_regions_clues.py` | Hàng, cột, hàng xóm (góc/cạnh/giữa), danh sách ô, vùng mở rộng, validator bắt lỗi tham số |
| `test_agent_engine.py` | Tách engine/agent, NOT_PROVABLE/CONTRADICTED, giải đủ cả 2 kiểu mã hóa, hint MUS, STUCK/INCONSISTENT, bộ sinh đề |
| `test_coupled_backtracking.py` | Các màn "coupled" buộc DPLL phải quay lui, Jeroslow-Wang giảm số lần quay lui |
| `test_gui_api.py` | Các API của web (load, verdict, hint, highlight, step, auto-solve, uniqueness, **không lộ đáp án**). So sánh A/B không làm đổi bàn chơi. Bấm step sau khi SOLVED/STUCK không sinh trace trùng. INCONSISTENT_KB. Viết hoa tên trong clue ghép. `/api/generate`, load JSON tự tạo, restart, settings. JSON sai định dạng trả lỗi 400, gọi kết luận cho ô đã lật |
| `test_cli.py` | Chế độ `--cli`: giải màn hợp lệ, báo lỗi rõ ràng khi file không tồn tại hoặc JSON sai |
| `test_hint_and_puzzles.py` | Gợi ý ở SOLVED/STUCK/INCONSISTENT, tính tối thiểu của tập clue MUS, kiểm tra cả 19 màn có sẵn |

---

## 5. Chạy thực nghiệm (benchmark)

```powershell
python main.py --benchmark
```

- Chạy 19 màn × 4 cấu hình (`1_Comb_Fixed`, `2_Seq_Fixed`, `3_Comb_JW`, `4_Comb_JW_Pruned`), timeout 25 giây mỗi màn.
- **Mất vài phút** (riêng cấu hình Sinz đã khoảng 50 giây).
- Kết quả ghi vào `Source/experiments/results/`: `benchmark_results.csv`, `benchmark_summary.md` và 4 biểu đồ `chart_*.png`.
- Thời gian chạy (ms) sẽ hơi khác lần trước tùy máy. Các con số khác (SAT calls, decisions…) là tất định nên giữ nguyên.

---

## 6. Các script khác

| Lệnh (chạy từ thư mục gốc `CSAI_Group9_Lab02/`) | Tác dụng |
| :--- | :--- |
| `python Source/engine/build_dataset.py` | **Sinh lại** 19 file màn chơi trong `Source/puzzles/`. Sẽ ghi đè file cũ, chỉ chạy khi cần |
| `python Report/build_report_pdf.py` | Tạo `Report.pdf` ở thư mục gốc bằng reportlab (không dùng `main.tex`) |

> `Report.pdf`, file `.zip` nộp bài và `package_submission.py` đã được **xóa khỏi repo** (`.gitignore` bỏ qua `*.zip`/`*.rar`). Chỉ tạo PDF và nén zip ở máy, ngay trước khi nộp.
>
> ⚠️ Máy hiện **chưa có** `reportlab`, cần `pip install reportlab` trước khi chạy lệnh tạo PDF. Mã số sinh viên, họ tên và link video lấy từ biến `TEAM_MEMBERS` và `DEMO_VIDEO_DRIVE_URL` (dòng 36–38) trong `Report/build_report_pdf.py`, nên **phải sửa file đó**, sửa `main.tex` không có tác dụng.

---

## 7. Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
| :--- | :--- |
| `ModuleNotFoundError: flask` | `pip install -r requirements.txt` |
| `python` mở Microsoft Store | Dùng `py main.py`, hoặc gọi thẳng `C:\Users\LENOVO\AppData\Local\Programs\Python\Python312\python.exe` |
| Trình duyệt không tự mở | Mở thủ công URL in trong terminal |
| Terminal hiện ký tự lạ khi chạy script khác (không qua `main.py`) | `main.py` đã tự chuyển stdout sang UTF-8. Với script khác, chạy `$env:PYTHONIOENCODING="utf-8"` trước lệnh |
| `pytest` báo không tìm thấy module | Phải đứng trong `Source/` khi chạy |
| Tải JSON bị báo lỗi | Loader kiểm tra rất chặt: tên phải theo thứ tự ABC theo hàng, mọi clue phải **đúng** với đáp án ẩn, phải có ít nhất 1 thẻ mở đầu. Đọc thông báo lỗi để biết sai ở đâu |
