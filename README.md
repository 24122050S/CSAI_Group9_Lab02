# CSAI_Group9_Lab02 — No-Guess Griductive Solver (CSC14003)

**CSC14003: Introduction to Artificial Intelligence — Project 2 (FIT, VNU-HCM)**

Triển khai bài toán **No-Guess Griductive** bằng **Logic Mệnh đề (Propositional Logic)**, biên dịch tự động sang **CNF** và giải bằng bộ **DPLL SAT Solver** viết thuần Python (không dùng thư viện SAT bên ngoài).

---

## Cấu trúc thư mục

* [`Source/`](Source/) — Mã nguồn chính (Domain Models, Regions, Automatic CNF Encoder cho 6 Core + 5 Extensions, Direct Semantic Evaluator, Custom Pure-Python DPLL Solver, `GameEngine` cách ly dữ liệu ẩn, `DeductiveLogicAgent`, `UniquenessChecker`, `HintEngine` theo MUS, Giao diện Web song ngữ Việt/Anh + Inspect $KB_t$ CNF + Random Stage Generator + Export Deduction Trace JSON/Markdown, 19 màn chơi & suite benchmark + 37 unit/integration tests). Xem chi tiết tại [`Source/README.md`](Source/README.md).
* [`docs/`](docs/) — Tài liệu hướng dẫn chạy, luật chơi, kiến trúc mã nguồn, ôn tập vấn đáp (xem mục lục tại [`docs/README.md`](docs/README.md)) cùng hướng dẫn định dạng JSON màn chơi tùy chỉnh ([`docs/custom_puzzle_format.md`](docs/custom_puzzle_format.md)) và màn mẫu [`docs/sample_custom_3x3.json`](docs/sample_custom_3x3.json) để nạp thử qua nút **Tải JSON**.
* [`Report/`](Report/) — Báo cáo LaTeX tiếng Việt chính thức ([`Report/report.tex`](Report/report.tex), biên dịch bằng `xelatex report.tex`), bản dự phòng/script sinh PDF ([`Report/main.tex`](Report/main.tex), [`Report/build_report_pdf.py`](Report/build_report_pdf.py)), biểu đồ thực nghiệm và ảnh chụp giao diện.

---

## Chạy nhanh (Quick Start)

Yêu cầu **Python 3.10+**:

```bash
cd Source
pip install -r requirements.txt

# 1. Mở giao diện Web chơi game (mặc định Tiếng Việt, có nút đổi Tiếng Anh)
python main.py

# 2. Chạy toàn bộ 37 bài kiểm thử (gồm kiểm chứng vét cạn 2^9 = 512 trạng thái)
python -m pytest tests -v

# 3. Chạy thực nghiệm 19 màn x 4 cấu hình và sinh biểu đồ
python main.py --benchmark
```
