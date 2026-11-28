# 04 — Ôn tập vấn đáp

> Đề (mục 6): *"Lab instructors have the right to conduct additional oral interviews with random groups."* Giảng viên thường hỏi **từng người** và có thể chỉ vào bất kỳ đoạn code nào. Đọc file này sau khi đã đọc [03_kien_truc_va_ham.md](03_kien_truc_va_ham.md).

---

## 1. Chiến lược chuẩn bị

1. **Ai cũng phải nắm "xương sống"** (chiếm khoảng 80% câu hỏi):
   - Mô hình khác hệ quả logic như thế nào. Kiểm tra bằng phản chứng: `KB ∧ ¬C_i` UNSAT thì `KB ⊨ C_i`.
   - Một nước đi chạy qua những hàm nào: `submit_verdict` → `classify_single_cell` → `build_from_public_state` → `DPLLSolver.solve`.
   - CNF của `SAME`, `DIFFERENT`, `EXACTLY` (tự viết được trên giấy).
   - 6 ý của DPLL và chúng nằm ở dòng nào trong `dpll.py`.
   - Engine và Agent tách nhau thế nào.
2. **Mỗi người nắm sâu phần mình được ghi trong bảng phân công** của report, vì giảng viên sẽ hỏi theo bảng đó. Nếu bảng ghi bạn làm DPLL mà bạn không giải thích được `_unit_propagate`, đó là vấn đề lớn.
3. **Tự chạy tay** màn tutorial ([02_luat_choi.md](02_luat_choi.md#5-giải-tay-màn-tutorial-3x3_01_core_intro)) và **tự tính KB_0** (5 mệnh đề) mà không nhìn tài liệu.
4. Mở GUI, bấm **Soi CNF** ở vài bước, đối chiếu với công thức trong [03_kien_truc_va_ham.md](03_kien_truc_va_ham.md).

---

## 2. Câu hỏi về lý thuyết và thuật toán

### Q1. Vì sao lại kiểm tra `KB_t` có thỏa được không (truy vấn 0) trước khi phân loại?
Nếu KB_t UNSAT thì **mọi** truy vấn `KB_t ∧ x` đều UNSAT, và agent sẽ kết luận mọi ô vừa CRIMINAL vừa INNOCENT. Truy vấn 0 phát hiện tình huống này ngay và trả `INCONSISTENT`, đúng yêu cầu "return INCONSISTENT if KB_t itself is unsatisfiable" của mục 3.4. Ở chế độ witness, mô hình của truy vấn 0 còn được dùng làm bằng chứng ban đầu.

### Q2. Chứng minh agent **không bao giờ đoán** (soundness)
Agent chỉ kết luận ô i là CRIMINAL khi DPLL trả UNSAT cho `KB_t ∧ ¬C_i`. DPLL là thuật toán **đúng**: nó chỉ trả UNSAT khi mọi nhánh đều xung đột. Vậy không tồn tại mô hình nào có `¬C_i`, tức `KB_t ⊨ C_i`. Trường hợp INNOCENT tương tự.

### Q3. Chứng minh agent **không bỏ sót** ô bị ép (completeness)
DPLL là thuật toán **đầy đủ**: nó duyệt hết không gian bằng quay lui, nên nếu có mô hình thì sẽ tìm ra. Vì vậy nếu `KB_t ⊨ C_i` thì `KB_t ∧ ¬C_i` thật sự UNSAT và DPLL sẽ trả UNSAT. Agent kiểm tra **mọi** ô úp ở mỗi bước nên không bỏ sót ô nào.
*Lưu ý:* agent có thể dừng ở STUCK chỉ khi thực sự không ô nào bị ép, nghĩa là đề không giải được nếu không đoán.

### Q4. Vì sao khi ACCEPTED không cần so với đáp án ẩn?
Loader đảm bảo **đáp án ẩn thỏa mọi clue**, nên đáp án là một mô hình của KB_t. Nếu KB_t ⊨ C_i thì C_i đúng trong mọi mô hình, kể cả đáp án. Vậy kết luận được chứng minh **tự động** trùng với đáp án. Dòng kiểm tra `verdict != true_hidden` trong `submit_verdict` chỉ là lưới an toàn cho đề viết sai (trả `INCONSISTENT_KB`).

### Q5. Độ phức tạp của vòng suy diễn?
- Mỗi bước có tối đa **1 + 2·|U|** truy vấn SAT, với |U| là số ô úp.
- Cả ván có tối đa `Σ_{u=1}^{N²} (2u+1) = O(N⁴)` truy vấn. Với 5×5 là tối đa 675; thực tế màn `5x5_01` dùng 446.
- Mỗi truy vấn DPLL trong trường hợp xấu nhất tốn **O(2^V)** (V là số biến), nhưng ở đây V ≤ 25 biến chính cộng vài chục biến phụ, và unit propagation giải gần hết.
- Mỗi lần lan truyền trong code quét lại toàn bộ mệnh đề, tức O(m·L) với m mệnh đề và L độ dài. Đây là cách cài **đơn giản**, không dùng watched literals như các SAT solver công nghiệp.

### Q6. Tại sao màn `3x3_02` có **0 decisions** mà vẫn giải được?
Mọi truy vấn đều được giải **chỉ bằng unit propagation**: các mệnh đề đơn (trạng thái đã biết cộng giả định) lan truyền ra xung đột hoặc làm thỏa hết mệnh đề mà không cần rẽ nhánh. Các màn "coupled" (`4x4_06`, `5x5_05`…) cố ý **không có mệnh đề đơn ban đầu**, có nhiều ràng buộc đếm chồng nhau, nên DPLL buộc phải đoán và quay lui (645 lần ở `5x5_05`).

### Q7. Vì sao số truy vấn SAT **giống hệt nhau** (4,370) ở cấu hình 1, 2, 3?
Số truy vấn chỉ phụ thuộc **kết quả phân loại** (ô nào bị ép, thứ tự đi), mà kết quả này là duy nhất về mặt logic, không phụ thuộc cách mã hóa hay heuristic. Mã hóa và heuristic chỉ đổi **chi phí bên trong** mỗi truy vấn (decisions, propagations, backtracks). Chỉ witness pruning (cấu hình 4) đổi được **số truy vấn**.

### Q8. Jeroslow-Wang giảm backtracks 78% nhưng decisions lại **tăng** 5% (6,679 → 7,010). Vì sao?
JW ưu tiên biến xuất hiện trong nhiều mệnh đề **ngắn**, tức biến "nóng" ở lõi xung đột. Chọn đúng biến và đúng dấu ngay từ đầu nên ít phải quay lui. Tuy vậy JW chọn khác thứ tự cố định nên ở các màn dễ đôi khi phải rẽ nhánh thêm vài lần. Tổng thời gian gần như bằng nhau (10.11s so với 10.15s) vì việc tính điểm JW cũng tốn thời gian.

### Q9. Vì sao Sinz **chậm hơn** dù lý thuyết tốt hơn?
Sinz có O(n·k) mệnh đề so với C(n, k+1), chỉ thắng khi n lớn. Ở đây vùng có tối đa 8 ô, và C(8,4) = 70 vẫn nhỏ. Đổi lại Sinz thêm (n−1)·k biến phụ cho **mỗi** clue: trung bình 165 biến phụ so với 9.7. Kết quả là số lần lan truyền tăng khoảng 5.3 lần và thời gian khoảng 5.2 lần. Ví dụ `AT_MOST(3)` trên 8 ô: tổ hợp có 70 mệnh đề và 0 biến phụ, Sinz có 46 mệnh đề và 21 biến phụ.

### Q10. Pure literal elimination có làm sai kết quả SAT/UNSAT không? Có làm hỏng witness không?
Không. Gán literal thuần làm thỏa mọi mệnh đề chứa nó và không làm sai mệnh đề nào, nên **giữ nguyên khả năng thỏa**. Mô hình cuối cùng vẫn thỏa **mọi** mệnh đề gốc, nên vẫn là witness hợp lệ. Giả định (`assumptions`) được thêm thành mệnh đề đơn và lan truyền **trước**, nên không bị PLE ghi đè.

### Q11. Witness pruning có thể cho kết quả **khác** chế độ thường không?
Không. Nó chỉ bỏ qua truy vấn **mà kết quả đã biết chắc là SAT** (có mô hình làm bằng chứng). Truy vấn nào có thể UNSAT thì vẫn được chạy. Test `test_full_solve_both_modes_and_hint_mus` chạy cả 4 tổ hợp (tổ hợp/Sinz × có/không pruning) và kiểm tra cùng ra SOLVED với đúng 8 bước. Test chưa so **từng phân loại** ở mỗi bước, nên nếu bị hỏi sâu thì dựa vào lập luận ở trên.

### Q12. Vì sao phủ định clue ở **mức clue** mà không phủ định CNF?
CNF có biến phụ là `∃A. F(C, A)`. Phủ định của nó là `∀A. ¬F`, **không phải** `∃A. ¬F`, nên lật CNF trực tiếp sẽ sai. Vì vậy `_encode_negated_clue` biến đổi **ngữ nghĩa** trước: `¬AT_LEAST(k)` thành `AT_MOST(k−1)`, `¬AND` thành `OR(¬…)` (De Morgan), `¬MORE(R1, R2)` thành `MORE(R2, R1) ∨ EQUAL`, rồi mới mã hóa.

### Q13. Tại sao biến chọn `s_b` trong OR lại đúng?
`(s_1 ∨ … ∨ s_q) ∧ ∧_b ∧_{D∈F_b} (¬s_b ∨ D)`.
- Nếu có mô hình thì có ít nhất một `s_b` đúng, khi đó mọi D của F_b đúng, nên F_b thỏa, nên OR thỏa.
- Ngược lại, nếu F_b thỏa thì đặt `s_b = True` và các selector khác False là thỏa toàn bộ.
Vậy công thức **tương đương về khả năng thỏa** (equisatisfiable), và giữ nguyên trên biến chính.

### Q14. Mã hóa liên thông 2D đúng như thế nào?
Xem [03 mục 2.5g](03_kien_truc_va_ham.md#g-mở-rộng-5-liên-thông-_encode_connected). Ý chính:
- Gốc là ô active **nhỏ nhất**, nên duy nhất.
- `reach_t[i]` chỉ đúng được nếu i active **và** (đã tới ở bước t−1, hoặc kề một ô đã tới).
- Mọi ô active phải có `reach_{m−1}` đúng.
- Đường đi ngắn nhất trong m ô có ≤ m−1 cạnh, nên m−1 lớp là đủ.
- Có tối đa 0 hoặc 1 ô active thì luôn đúng (khớp với evaluator).

---

## 3. Câu hỏi về thiết kế và code

### Q15. "Name mangling `__ground_truth` có phải là bảo mật thật không?"
**Trả lời thật:** không. Python vẫn cho truy cập `engine._GameEngine__ground_truth`. Bảo đảm thật sự đến từ **kiến trúc**:
1. Agent chỉ nhận `PublicGameState`, khai báo qua `PublicEngineProtocol` (chỉ có `get_public_state` và `submit_verdict`).
2. `PublicCellState.__post_init__` **ném lỗi** nếu thẻ úp mang trạng thái hoặc clue.
3. `CNFEncoder.build_from_public_state` chỉ đọc `revealed_clues()` và `proved_verdicts()`.
4. Agent không import gì từ `engine/`.
5. Có test kiểm tra (`test_strict_public_state_isolation_and_verdict_rejection`).

Name mangling chỉ là lớp **quy ước** để tránh vô tình truy cập.

### Q16. Mỗi bước đều xây lại KB_t từ đầu, có lãng phí không?
Có, đây là đánh đổi có chủ ý: **đơn giản và chắc chắn đúng** hơn là tối ưu. Có thể cải tiến bằng cách thêm mệnh đề tăng dần, hoặc chỉ phân loại lại những ô bị ảnh hưởng bởi clue mới. Với kích thước ≤ 5×5, thời gian vẫn dưới 5 giây cho màn nặng nhất.

### Q17. Đệ quy DPLL có bị tràn stack không?
Độ sâu đệ quy tối đa bằng số lần rẽ nhánh, không vượt quá số biến (vài trăm trong trường hợp Sinz). Con số này nhỏ hơn giới hạn mặc định 1000 của Python. Với bài lớn hơn nên chuyển sang vòng lặp có stack riêng.

### Q18. "Tất định" thể hiện ở đâu?
- Biến số theo thứ tự hàng.
- Clue được duyệt theo thứ tự hàng.
- Mệnh đề đơn của trạng thái được thêm theo thứ tự hàng.
- Heuristic hòa điểm thì chọn biến có số nhỏ nhất.
- Biến tự do được gán False.
- Agent và Hint chọn ô bị ép **đầu tiên theo hàng**.
- Bộ sinh đề dùng seed cố định.

Hệ quả: chạy lại cho **cùng trace và cùng số liệu** (trừ thời gian).

### Q19. Hint có thể chỉ ra clue "sai" (không liên quan) không?
Không. Thuật toán MUS chỉ giữ clue mà **bỏ đi sẽ mất khả năng chứng minh**. Tập kết quả là tối thiểu theo nghĩa *minimal* (bỏ bất kỳ phần tử nào cũng hỏng), nhưng có thể không phải tập **nhỏ nhất tuyệt đối**, vì kết quả phụ thuộc thứ tự thử xóa.

### Q20. Benchmark cấu hình 4 bật cả PLE **và** pruning. Làm sao biết công lao của từng cái?
**Trả lời thật:** bảng hiện tại không tách riêng được. Muốn tách thì thêm cấu hình `Comb_JW + PLE` và `Comb_JW + Pruning`. Lý thuyết thì chỉ pruning làm giảm **số truy vấn** (4,370 → 2,380); PLE chỉ ảnh hưởng chi phí bên trong mỗi truy vấn.

### Q21. "Reveal waves" được định nghĩa thế nào?
Một đợt là một nhóm ô bị ép từ cùng một tập thông tin. Code mở đợt mới khi ô được chọn **không nằm trong** nhóm ô bị ép ở đầu đợt trước, tức là ô đó chỉ chứng minh được nhờ clue vừa lộ. Màn tutorial có 8 bước và 5 đợt. Đây là định nghĩa của nhóm; đề chỉ nói "deduction steps or reveal waves".

### Q22. Vì sao biến phụ `cmp_neg` trong clue so sánh là cần thiết?
**Trả lời thật:** không bắt buộc. Các hàm đếm nhận literal bất kỳ, nên có thể đưa thẳng `¬C_j` vào. Biến phụ chỉ làm CNF dễ đọc hơn khi Soi CNF, với giá thêm 2 mệnh đề mỗi ô. Kết quả logic không đổi.

### Q23. Kiểm tra nghiệm duy nhất dùng clue ẩn. Có vi phạm "agent không xem clue ẩn" không?
Không. Đề yêu cầu "**separate** uniqueness check for the **complete clue set**", tức là công cụ của **người ra đề**, không phải của người chơi. Nó được gọi qua `engine.check_complete_uniqueness()`, và (sau khi sửa) **chỉ trả kết luận** về GUI, không trả nghiệm.

---

## 4. Điểm yếu và giới hạn: nên **chủ động** nói

Giảng viên đánh giá cao nhóm biết giới hạn của mình. Mục "Experiments: … failure cases, and limitations" của report cũng yêu cầu.

| Giới hạn | Giải thích ngắn |
| :--- | :--- |
| DPLL đơn giản | Không có watched literals, CDCL, học mệnh đề hay restart. Mỗi nhánh copy `dict`. Đủ cho ≤ 5×5 nhưng không mở rộng tốt |
| Xây lại KB mỗi bước | Không dùng lại kết quả hay mệnh đề của bước trước |
| `CONNECTED` không phủ định được | Không dùng được bên trong vế trái IMPLIES hay trong AND/OR bị phủ định. Validator chỉ chặn trường hợp trực tiếp; **lồng sâu thì qua validator rồi lỗi lúc mã hóa** (đã thử: `IMPLIES(AND(CONNECTED, FACT), FACT)` báo `ValueError`). Không màn có sẵn nào dính |
| Cấu hình benchmark 4 gộp 2 kỹ thuật | Không tách được đóng góp của PLE và pruning |
| `cmp_neg` thừa | Thêm biến và mệnh đề không cần thiết |
| `FACT` và `BETWEEN` | Có cài và có test nhưng **không xuất hiện** ở màn nào (FACT chỉ nằm trong clue ghép) |
| Thời gian đo bằng Python | Phụ thuộc máy, có dao động; số đếm (decisions…) mới là chỉ số ổn định |
| Timeout | Agent ghi nhận timeout là `STUCK` + `timed_out=True`; hiện chưa màn nào bị timeout |

---

## 5. Kịch bản demo trong buổi vấn đáp (khoảng 5 phút)

Chuẩn bị trước: mở terminal ở `Source/`, chạy `python main.py`, mở sẵn VS Code ở `dpll.py` và `cnf_encoder.py`.

1. **Màn tutorial, chơi tay** (1 phút): bấm sai B2 (NOT_PROVABLE), bấm sai B1 (CONTRADICTED), bấm đúng B1 (ACCEPTED, lật thẻ). Bấm thẻ A1 để tô sáng hàng 1.
2. **Soi CNF** (1 phút): chỉ ra 5 mệnh đề của KB_0, bảng biến A1 = 1…C3 = 9, file DIMACS.
3. **Gợi ý** (30 giây): chỉ ra ô và clue tối thiểu.
4. **Lịch sử suy diễn** (30 giây): mở một bước, chỉ truy vấn `KB_t ∧ ¬C_B1 → UNSAT`.
5. **Tự động giải** ở tốc độ Demo (30 giây).
6. **Màn ambiguous, rồi màn inconsistent** (1 phút): STUCK và INCONSISTENT.
7. **Màn 5x5 Figure 1 showcase** (30 giây): clue ghép và clue liên thông, bấm Kiểm tra Duy nhất.
8. **So sánh DPLL** trên màn `4x4_06_coupled_crucible` (30 giây): Jeroslow-Wang quay lui ít hơn Fixed Order, witness pruning gọi SAT ít hơn. Nhấn mạnh rằng đây là sandbox, bàn đang chơi không đổi.
9. (Nếu được hỏi) chạy `python -m pytest tests -q` để có 23 passed.

---

## 6. Câu hỏi kiểu "mở code ra giải thích"

Mỗi người nên tự luyện **giải thích to thành tiếng** trong 1 phút cho từng mục:

- [ ] `DPLLSolver._unit_propagate` và `_simplify_clauses`: xung đột được phát hiện ở dòng nào?
- [ ] `DPLLSolver.solve` → `_dpll_recursive`: decisions và backtracks được đếm ở đâu?
- [ ] `CNFEncoder._encode_at_most_combinatorial` và `encode_at_least`: viết CNF cho `AT_LEAST(2, {A, B, C, D})` lên giấy (C(4,3) = 4 mệnh đề, mỗi mệnh đề 3 literal dương).
- [ ] `CNFEncoder._encode_at_most_sequential`: ý nghĩa `s[i][j]`, mệnh đề chặn tràn.
- [ ] `CNFEncoder._encode_disjunction` và `_encode_negated_clue`.
- [ ] `DeductiveLogicAgent.classify_all_unresolved`: hai chế độ.
- [ ] `DeductiveLogicAgent.step` và `solve`: chọn ô và đếm đợt.
- [ ] `GameEngine.submit_verdict` và `get_public_state`.
- [ ] `PublicCellState.__post_init__`.
- [ ] `UniquenessChecker.check`: blocking clause.
- [ ] `HintEngine.get_hint`: vòng lặp MUS.
- [ ] `SemanticEvaluator.evaluate` cho `CONNECTED` (BFS).
- [ ] `test_cnf_vs_semantic.py`: vì sao 512 phép gán chứng minh encoder đúng trên 3×3?

---

## 7. Lỗi đã sửa: `/api/uniqueness` làm lộ đáp án (23/11/2026)

**Vấn đề:** `UniquenessChecker` giải trên **toàn bộ clue**, nên mô hình nó tìm được **chính là đáp án ẩn**. Endpoint `/api/uniqueness` trả `uniq.to_dict()`, trong đó có `primary_solution` (và `alternate_solution` nếu có). GUI không hiển thị các trường này, nhưng mở DevTools → Network là thấy **toàn bộ đáp án** chỉ sau một cú bấm "Kiểm tra Duy nhất". Như vậy là vi phạm tinh thần mục 4.1: chỉ engine được giữ đáp án.

**Cách sửa:**
- `Source/agent/uniqueness.py`: thêm `UniquenessReport.to_public_dict()`, bỏ `primary_solution` và `alternate_solution`. Vẫn giữ `is_consistent`, `is_unique`, `differing_cells` và các số liệu. `to_dict()` đầy đủ vẫn còn cho CLI và test nội bộ.
- `Source/gui/app.py`: endpoint dùng `to_public_dict()`.
- `Source/tests/test_gui_api.py`: thêm `test_uniqueness_endpoint_never_leaks_hidden_solution`, kiểm tra response không có hai trường đó và **không chứa chữ `CRIMINAL`/`INNOCENT` nào**.

**Nếu bị hỏi**, có thể kể đây là lỗi nhóm tự phát hiện khi rà soát. Nó cho thấy nhóm hiểu ranh giới bí mật/công khai. `differing_cells` (danh sách ô có thể đổi trạng thái khi đề nhiều nghiệm) vẫn được giữ, vì nó chỉ nói **ô nào** mơ hồ chứ không nói giá trị.

---

## 8. Checklist trước khi nộp

- [ ] Điền `TEAM_MEMBERS` (MSSV, họ tên, nhiệm vụ, **% hoàn thành thật**) và `DEMO_VIDEO_DRIVE_URL` trong `Report/build_report_pdf.py`, cùng bảng tương ứng trong `Report/main.tex` nếu vẫn giữ file `.tex`.
- [ ] `pip install reportlab`, sau đó `python Report/build_report_pdf.py` để tạo `Report.pdf`. Nén `Report.pdf` + `Source/` thành `MSSV1_MSSV2_….zip` (repo không còn `package_submission.py`, và zip không được commit).
- [ ] Video 5–10 phút, có thuyết minh hoặc phụ đề, **Google Drive** (không dùng YouTube), mở thử bằng **cửa sổ ẩn danh** để chắc quyền "Anyone with the link".
- [ ] Zip lớn hơn 20MB thì upload Drive và nộp link.
- [ ] Mở lại `Report.pdf`: link video đúng, không còn chữ `REPLACE_WITH`, `StudentID_`, `Member 1`.
- [ ] Phụ lục GenAI: ghi trung thực, **mỗi người phải giải thích được phần code mình đứng tên**.
- [ ] Chạy `python -m pytest tests -q` lần cuối (kỳ vọng 23 passed).
