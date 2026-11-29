# 03 — Kiến trúc và giải thích từng hàm

> Mục tiêu: đọc xong file này, mỗi thành viên **giải thích được bất kỳ hàm nào** khi giảng viên mở code ra hỏi. Ký hiệu: `C_i` là biến "người i là Tội phạm", `¬C_i` là "người i Vô tội", `KB_t` là kho tri thức ở bước t.

---

## 0. Bức tranh tổng thể

### 0.1. Cây thư mục `Source/`

```
Source/
├── main.py                 # Điểm vào: GUI (mặc định) | --cli | --benchmark
├── models/                 # Kiểu dữ liệu thuần: không có thuật toán
│   ├── enums.py            #   Status, VerdictStatus, ClueType, RegionType, EncodingMode, ...
│   ├── board.py            #   CellCoord, CharacterInfo, BoardMetadata
│   ├── clue.py             #   RegionSpec, Clue (+ render text EN/VI, to/from JSON)
│   └── state.py            #   PublicCellState, PublicGameState  ← "bức tường" chống lộ đáp án
├── logic/                  # Logic mệnh đề
│   ├── regions.py          #   RegionResolver: vùng → danh sách ô
│   ├── validator.py        #   ClueValidator: kiểm tra tham số clue
│   ├── variables.py        #   VariableManager: ô ↔ số biến SAT
│   ├── evaluator.py        #   SemanticEvaluator: chấm clue trực tiếp (KHÔNG qua CNF)
│   └── cnf_encoder.py      #   CNFEncoder: clue → CNF, xây KB_t
├── solver/
│   ├── dpll.py             #   DPLLSolver tự viết
│   └── stats.py            #   SolverStats, DPLLResult
├── agent/                  # "Logic Agent": chỉ thấy PublicGameState
│   ├── deductive_agent.py  #   Phân loại, vòng suy diễn
│   ├── uniqueness.py       #   Kiểm tra nghiệm duy nhất
│   ├── hint.py             #   Gợi ý + tập clue tối thiểu (MUS)
│   └── trace.py            #   Bản ghi trace từng bước
├── engine/                 # "Game Engine": giữ bí mật
│   ├── puzzle_loader.py    #   Đọc/ghi JSON, kiểm tra đề
│   ├── game_engine.py      #   GameEngine: trọng tài
│   ├── puzzle_generator.py #   Sinh đề ngẫu nhiên có kiểm chứng
│   └── build_dataset.py    #   Tạo 19 màn trong puzzles/
├── gui/                    # Flask + HTML/CSS/JS
├── experiments/            # Benchmark + vẽ biểu đồ
├── puzzles/                # 19 file JSON (3x3: 6, 4x4: 7, 5x5: 6)
└── tests/                  # 45 test
```

### 0.2. Ba "vùng" dữ liệu và luồng một nước đi

```
┌────────────── VÙNG BÍ MẬT (chỉ GameEngine) ──────────────┐
│ SecretPuzzleData: ground_truth (đáp án), clues (mọi clue) │
│ GameEngine.__ground_truth, GameEngine.__clues             │
└───────────────┬──────────────────────────────────────────┘
                │ get_public_state()  (chỉ copy thẻ ĐÃ ngửa)
                ▼
┌────────────── VÙNG CÔNG KHAI ────────────────────────────┐
│ PublicGameState (frozen, tự kiểm tra: thẻ úp => UNKNOWN,  │
│                  clue=None, nếu vi phạm => ValueError)    │
└───────────────┬──────────────────────────────────────────┘
                ▼
┌────────────── VÙNG AGENT ────────────────────────────────┐
│ CNFEncoder.build_from_public_state → KB_t (list mệnh đề)  │
│ DPLLSolver.solve(KB_t, assumptions=[±C_i]) → SAT/UNSAT    │
│ DeductiveLogicAgent → chọn ô bị ép → engine.submit_verdict│
└──────────────────────────────────────────────────────────┘
```

Một nước đi (người chơi hoặc agent):

1. `GameEngine.submit_verdict(cell, verdict)` được gọi.
2. Engine lấy `get_public_state()` rồi nhờ `DeductiveLogicAgent.classify_single_cell` kiểm tra **trên dữ liệu công khai**.
3. Kết quả: ô không bị ép thì `NOT_PROVABLE`, bị ép ngược thì `CONTRADICTED`, bị ép đúng thì `ACCEPTED`.
4. Nếu `ACCEPTED`: thêm ô vào `_revealed`. Lần gọi `get_public_state()` tiếp theo sẽ có thêm trạng thái và clue của ô đó, tức là KB_{t+1}.

---

## 1. `models/`: kiểu dữ liệu

### 1.1. `enums.py`

| Enum | Giá trị | Dùng ở đâu |
| :--- | :--- | :--- |
| `Status` | `CRIMINAL`, `INNOCENT`, `UNKNOWN` | Trạng thái một người |
| `VerdictStatus` | `ACCEPTED`, `NOT_PROVABLE`, `CONTRADICTED`, `ALREADY_REVEALED`, `INCONSISTENT_KB` | Kết quả `submit_verdict` |
| `AgentTerminalState` | `IN_PROGRESS`, `SOLVED`, `STUCK`, `INCONSISTENT` | Trạng thái agent |
| `RegionType` | 4 vùng lõi + 7 vùng mở rộng | `RegionSpec` |
| `ClueType` | 6 lõi + `NO` + `MORE_CRIMINALS`, `EQUAL_CRIMINALS`, `PARITY`, `COMPOUND`, `CONNECTED` | `Clue` |
| `CompoundOperator` | `AND`, `OR`, `IMPLIES` | Clue ghép |
| `ParityKind` | `ODD`, `EVEN` | Clue chẵn lẻ |
| `Direction` | `LEFT`, `RIGHT`, `ABOVE`, `BELOW` | Vùng `DIRECTIONAL` |
| `EncodingMode` | `COMBINATORIAL`, `SEQUENTIAL` | Cách mã hóa clue đếm |

Các enum kế thừa `str` nên dễ chuyển sang JSON (`Status.CRIMINAL.value == "CRIMINAL"`).

### 1.2. `board.py`

- `col_index_to_letter(0) == "A"`, `col_letter_to_index("C") == 2`.
- **`CellCoord(row, col_idx)`**: `frozen=True, order=True`. Vì `row` đứng trước `col_idx` nên **sắp xếp mặc định là thứ tự hàng (row-major)**: A1 < B1 < C1 < A2… Đây là gốc của mọi thứ "tất định" trong project.
  - `cell_id` trả về `"C2"`. `CellCoord.parse("C2", grid_size)` đọc chuỗi và kiểm tra có nằm trong lưới không.
- **`CharacterInfo(coord, name, profession)`**: thông tin **công khai** của một người. Không có trạng thái, không có clue.
- **`BoardMetadata(grid_size, characters)`**: lưới bất biến. `__post_init__` sắp xếp nhân vật theo hàng và kiểm tra: đủ N² ô, không thiếu hoặc trùng ô, tên không rỗng, không trùng tên.
  - `cell_ids`: tuple ô theo thứ tự hàng.
  - `get_character(ref)` / `resolve_cell_id(ref)`: nhận **tọa độ hoặc tên** (`"C2"` hoặc `"Franz"`).

### 1.3. `clue.py`

- **`RegionSpec`**: mô tả một vùng, có các hàm tạo nhanh `row_region(1)`, `col_region("C")`, `neighbors("B2")`, `cell_list([...])`, `intersection(r1, r2)`, `common_neighbors(a, b)`, `corners()`, `boundary()`, `between(a, b)`, `directional(a, dir)`, `by_profession("Cook")`. Ngoài ra có `describe()`/`describe_vi()` để tạo câu chữ và `to_dict()`/`from_dict()` để đọc/ghi JSON.
- **`Clue`** (frozen dataclass): `clue_id`, `owner_cell`, `clue_type`, và các tham số tùy loại:
  - `FACT`: `target`, `status`
  - `SAME`/`DIFFERENT`: `target1`, `target2`
  - Đếm, parity, connected: `count`, `region`, `target_status` (mặc định `CRIMINAL`, có thể đếm `INNOCENT`)
  - So sánh: `region`, `region2`
  - Parity: `parity`
  - Ghép: `operator`, `sub_clues` (đệ quy)
  - `effective_clue_type()` / `effective_count()`: **chuẩn hóa `NO` thành `EXACTLY` với k = 0** đúng như đề nói.
  - `render_text()` / `render_text_vi()`: câu tiếng Anh/Việt hiển thị trên GUI. **Chỉ để hiển thị, không ai phân tích câu chữ**; đề cũng ghi không cần NLP.

### 1.4. `state.py`: lớp chống lộ đáp án

- **`PublicCellState(character, is_revealed, status, clue)`**: `__post_init__` **ném `ValueError`** nếu thẻ úp mà có `status != UNKNOWN` hoặc có `clue`. Thẻ ngửa thì `status` phải là CRIMINAL hoặc INNOCENT.
  → Không thể **vô tình** tạo ra một state công khai chứa thông tin ẩn.
- **`PublicGameState`**: frozen. Gồm `puzzle_id`, `title`, `board`, `cells`, `step_number`.
  - `revealed_clues()`: các clue đang ngửa, theo thứ tự hàng.
  - `proved_verdicts()`: `{cell_id: status}` của các thẻ ngửa.
  - `unresolved_cell_ids()`: các thẻ úp, theo thứ tự hàng.
  - `is_solved`: mọi thẻ đã ngửa.

---

## 2. `logic/`: biểu diễn logic

### 2.1. `regions.py` → `RegionResolver`

- **`resolve(region, board)`**: trả về **tuple ô duy nhất theo thứ tự hàng**. Mỗi loại vùng xử lý như sau:
  - `ROW`/`COL`: cả hàng hoặc cả cột, kiểm tra chỉ số hợp lệ.
  - `NEIGHBORS`: `_neighbors_of_coord` duyệt `dr, dc ∈ {-1, 0, 1}` trừ (0, 0), giữ ô trong lưới. Ô giữa có 8, cạnh 5, góc 3.
  - `CELL_LIST`: ô trùng thì báo lỗi.
  - `INTERSECTION`: giao các tập. `COMMON_NEIGHBORS`: giao 2 tập hàng xóm.
  - `CORNERS`: dùng `set` nên vẫn đúng với lưới nhỏ. `BOUNDARY`: ô thuộc hàng 1, hàng N, cột A hoặc cột cuối.
  - `BETWEEN`: 2 người phải cùng hàng hoặc cùng cột, lấy các ô ở giữa (không tính 2 đầu).
  - `DIRECTIONAL`: tia từ một ô theo 4 hướng (không tính ô gốc).
  - `PROFESSION`: so nghề không phân biệt hoa thường.
- **`orthogonal_neighbors_within(cells, board)`**: danh sách kề (chỉ kề **cạnh**, khoảng cách Manhattan = 1) giữa các ô *trong vùng*, đánh chỉ số 0..m-1. Dùng cho `CONNECTED`.
- **`referenced_cells(clue, board)`**: trả về `{"primary": [...], "secondary": [...]}` để GUI tô sáng. Clue so sánh thì vùng 2 là `secondary`. Clue ghép thì sub-clue đầu là `primary`, các sub-clue sau là `secondary`.

### 2.2. `validator.py` → `ClueValidator`

- `validate_region(region, board)`: gọi `resolve` và đổi mọi lỗi thành `ClueValidationError`.
- `validate(clue, board)`: kiểm tra `owner_cell` tồn tại và `target_status` hợp lệ, rồi kiểm tra theo loại:
  - `FACT`: target tồn tại, status là CRIMINAL hoặc INNOCENT.
  - `SAME`/`DIFFERENT`: hai người **khác nhau**.
  - Clue đếm: **`0 ≤ k ≤ |R|`** (đúng yêu cầu đề).
  - So sánh: cần 2 vùng. Parity: cần `parity`. Ghép: toán tử hợp lệ, số sub-clue đúng (IMPLIES đúng 2), và validate đệ quy.
- `CNFEncoder.encode_clue` và `SemanticEvaluator.evaluate` **luôn gọi validate trước**, nên clue sai không bao giờ được mã hóa. Đây là yêu cầu "Validates clue parameters and referenced regions" (mục 4.2).

### 2.3. `variables.py` → `VariableManager`

- **Ánh xạ tất định**: nhân vật thứ i theo thứ tự hàng ↔ biến số `i` (1..N²). Ví dụ lưới 3×3: A1 = 1, B1 = 2, C1 = 3, A2 = 4, …, C3 = 9.
- **Biến phụ** cấp phát từ N²+1 trở đi bằng `new_aux_var(label)` (có nhãn như `sc_12`, `xor_15`, `or_sel_20`…), lưu riêng trong `_aux_labels`, nên **không bao giờ trùng với biến chính**.
- `reset_auxiliary_vars()`: xóa biến phụ. `build_knowledge_base` gọi hàm này mỗi lần xây lại KB_t nên số biến phụ không cộng dồn.
- `literal_for_status(cell, status)`: CRIMINAL cho `+v`, INNOCENT cho `-v`.
- `format_literal(lit)`: in đẹp `¬C_A1`, `sc_12` (dùng trong Soi CNF).
- `extract_primary_statuses(model)`: từ mô hình SAT, lấy ra `{cell: CRIMINAL/INNOCENT}`, **bỏ qua biến phụ**.

### 2.4. `evaluator.py` → `SemanticEvaluator` (yêu cầu bắt buộc của mục 4.2)

"Chấm" một clue trên **một phép gán đầy đủ** bằng Python thuần: đếm, so sánh, BFS. **Không gọi CNFEncoder.**

- `normalize_assignment`: nhận `{cell: Status}`, `{cell: bool}` hoặc `{var_id: bool}`, rồi chuẩn hóa thành `{cell: is_criminal}`. Thiếu ô thì báo lỗi.
- `evaluate(clue, assignment, board)`:
  - `FACT`, `SAME`, `DIFFERENT`: so sánh trực tiếp.
  - `EXACTLY`, `AT_LEAST`, `AT_MOST`: đếm bằng `_count_matching` rồi so với k.
  - `MORE`/`EQUAL`: đếm 2 vùng rồi so. `PARITY`: `count % 2`.
  - `COMPOUND`: đệ quy với `all`/`any`/`(not a) or b`.
  - `CONNECTED`: **BFS** từ một ô active, kiểm tra thăm được hết các ô active.
- `evaluate_all`: mọi clue đều đúng.

**Dùng để làm gì?**

1. `test_cnf_vs_semantic.py`: với **mọi 512 phép gán** của lưới 3×3, kiểm tra "CNF thỏa được khi giả định phép gán đó" ⇔ "evaluator nói clue đúng". Đây là bằng chứng encoder đúng.
2. `PuzzleLoader`: kiểm tra mọi clue **đúng** với đáp án ẩn.
3. `PuzzleGenerator`: kiểm tra đề sinh ra.

### 2.5. `cnf_encoder.py` → `CNFEncoder` ⭐ (quan trọng nhất phần 4.2)

Một mệnh đề (clause) là `tuple[int, ...]`, ví dụ `(-1, 2)` nghĩa là `¬C_1 ∨ C_2`. CNF là `list` các mệnh đề. `()` là **mệnh đề rỗng**, luôn sai, nên công thức UNSAT.

#### a) Clue nhị phân

| Clue | Công thức | CNF | Số mệnh đề |
| :--- | :--- | :--- | :--- |
| `FACT(i, CRIMINAL)` | `C_i` | `(C_i)` | 1 |
| `SAME(i, j)` | `C_i ↔ C_j` = `(C_i → C_j) ∧ (C_j → C_i)` | `(¬C_i ∨ C_j) ∧ (C_i ∨ ¬C_j)` | 2 |
| `DIFFERENT(i, j)` | `C_i ⊕ C_j` | `(C_i ∨ C_j) ∧ (¬C_i ∨ ¬C_j)` | 2 |

Cách nhớ `DIFFERENT`: "ít nhất một người là tội phạm" và "không phải cả hai đều là tội phạm".

#### b) Clue đếm: kiểu **tổ hợp trực tiếp** (`COMBINATORIAL`, mặc định, 0 biến phụ)

Với n literal `l_1..l_n` (literal là `C_i` khi đếm tội phạm, `¬C_i` khi đếm người vô tội):

- **`encode_at_most(k)`**, tức `Σ ≤ k`: **không có k+1 literal nào cùng đúng**. Với mọi tập con S có |S| = k+1, thêm mệnh đề `∨_{i∈S} ¬l_i`. Có **C(n, k+1)** mệnh đề.
- **`encode_at_least(k)`**, tức `Σ ≥ k`: tương đương tối đa n−k literal sai, nên **mọi tập con kích thước n−k+1 phải có ít nhất 1 literal đúng**: `∨_{i∈S} l_i`. Có **C(n, n−k+1)** mệnh đề.
- **`encode_exactly(k)`** = at_most(k) + at_least(k).
- Trường hợp đặc biệt (xử lý trước):

| Hàm | Trường hợp | Kết quả |
| :--- | :--- | :--- |
| at_most | k < 0 | `[()]` (UNSAT) |
| at_most | k ≥ n | `[]` (luôn đúng) |
| at_most | k = 0 | n mệnh đề đơn `¬l_i` |
| at_least | k ≤ 0 | `[]` |
| at_least | k > n | `[()]` |
| at_least | k = n | n mệnh đề đơn `l_i` |
| exactly | k ∉ [0, n] | `[()]` |
| exactly | k = 0 hoặc k = n | n mệnh đề đơn |

**Ví dụ (KB_0 của màn tutorial):** `EXACTLY(2, hàng 1)` với literal `C_1, C_2, C_3`:

- at_most 2: C(3,3) = 1 mệnh đề, `(¬C_1 ∨ ¬C_2 ∨ ¬C_3)`
- at_least 2: C(3,2) = 3 mệnh đề, `(C_1 ∨ C_2)`, `(C_1 ∨ C_3)`, `(C_2 ∨ C_3)`
- cộng mệnh đề đơn của Abel vô tội: `(¬C_1)`

Tổng cộng **5 mệnh đề**, khớp với trace. Kiểm tra B1: thêm giả định `¬C_2`. Unit propagation gán `C_1 = F`, `C_2 = F`, khi đó `(C_1 ∨ C_2)` thành rỗng, nên **UNSAT**. Vậy **B1 là Tội phạm**.

#### c) Clue đếm: kiểu **Sinz Sequential Counter** (`SEQUENTIAL`)

`_encode_at_most_sequential(k, l_1..l_n)` (chỉ dùng khi 1 ≤ k < n):

- Biến phụ `s[i][j]` (i = 0..n−2, j = 0..k−1), tổng **(n−1)·k biến phụ**. Ý nghĩa: "trong i+1 literal đầu, **có ít nhất j+1 literal đúng**". Mã hóa một chiều: literal đúng **buộc** bộ đếm tăng.
- Mệnh đề:
  - Đầu: `(¬l_0 ∨ s[0][0])`, và `(¬s[0][j])` với j ≥ 1 (một literal không thể đếm được ≥ 2).
  - Giữa, với i = 1..n−2:
    - `(¬l_i ∨ s[i][0])`: nếu l_i đúng thì đã có ≥ 1.
    - `(¬s[i−1][0] ∨ s[i][0])`: bộ đếm không giảm.
    - Với j ≥ 1: `(¬l_i ∨ ¬s[i−1][j−1] ∨ s[i][j])` (cộng 1) và `(¬s[i−1][j] ∨ s[i][j])` (giữ nguyên).
    - `(¬l_i ∨ ¬s[i−1][k−1])`: **chặn tràn**. Đã có k mà thêm một nữa là vi phạm.
  - Cuối: `(¬l_{n−1} ∨ ¬s[n−2][k−1])`.
- Số mệnh đề: **2nk + n − 3k − 1**, tức O(n·k), so với C(n, k+1) của kiểu tổ hợp.
- `encode_at_least` ở chế độ này: `Σ l ≥ k` ⇔ `Σ ¬l ≤ n−k`, nên gọi at_most trên các literal đảo dấu.
- **Ví dụ trong report:** AT_MOST(1, {C_1, C_2, C_3}) cho 2 biến phụ và 5 mệnh đề.

#### d) Mở rộng 2: so sánh vùng (`MORE_CRIMINALS`, `EQUAL_CRIMINALS`)

1. Bỏ phần giao `R1 ∩ R2` vì nó đóng góp như nhau ở hai vế. Còn lại `only1 = R1 \ R2` và `only2 = R2 \ R1`.
2. Với mỗi j ∈ only2, tạo biến phụ `a_j ↔ ¬l_j` bằng 2 mệnh đề `(¬a_j ∨ ¬l_j)`, `(a_j ∨ l_j)`.
3. Vì `Σ_{only2} l_j = |only2| − Σ a_j`:
   - **MORE**: `Σ only1 − Σ only2 ≥ 1` ⇔ `Σ only1 + Σ a_j ≥ |only2| + 1`, dùng `encode_at_least`.
   - **EQUAL**: `Σ only1 + Σ a_j = |only2|`, dùng `encode_exactly`.

> 💡 Nếu bị hỏi: biến phụ `a_j` **không thực sự cần**. Có thể đưa thẳng literal `¬l_j` vào danh sách vì các hàm đếm nhận literal bất kỳ. Biến phụ chỉ giúp CNF dễ đọc trong Soi CNF; nó thêm 2 mệnh đề cho mỗi ô.

#### e) Mở rộng 3: chẵn lẻ (`_encode_parity`) bằng chuỗi XOR Tseitin

- n = 0: ODD thì `[()]`, EVEN thì `[]`. n = 1: mệnh đề đơn. n = 2: 2 mệnh đề (giống DIFFERENT/SAME).
- n ≥ 3: `acc = l_1`. Với mỗi l_i ở giữa, tạo biến phụ `z ↔ (acc ⊕ l_i)` bằng **4 mệnh đề 3 literal** (liệt kê 4 tổ hợp sai của bảng chân trị XOR), rồi gán `acc = z`. Cuối cùng ép `acc ⊕ l_n = 1` (ODD) hoặc `= 0` (EVEN) bằng 2 mệnh đề.
- Tổng: **n−2 biến phụ, 4(n−2)+2 mệnh đề**, thay vì 2^(n−1) mệnh đề nếu mã hóa thẳng.

#### f) Mở rộng 4: clue ghép (`COMPOUND`)

- **AND**: nối CNF của các sub-clue.
- **OR**: `_encode_disjunction(branches)` dùng **biến chọn** `s_1..s_q`:
  - Thêm `(s_1 ∨ … ∨ s_q)`: ít nhất một nhánh được chọn.
  - Với mỗi mệnh đề D của nhánh b: `(¬s_b ∨ D)`. Nếu s_b đúng thì nhánh b phải thỏa.
  - Rút gọn: có nhánh rỗng `[]` (luôn đúng) thì cả OR luôn đúng. Bỏ nhánh chứa `()`. Chỉ còn một nhánh thì trả về nhánh đó.
  - Vì sao đúng **kể cả khi sub-clue có biến phụ riêng**: ∃ giao hoán được với ∨, nên `∃A.F₁ ∨ ∃B.F₂ ≡ ∃A,B,s. (...)`.
- **IMPLIES(A, B)** = `¬A ∨ B`, dùng `_encode_disjunction([neg(A), B])`.
- **`_encode_negated_clue(clue)`**: **phủ định ở mức clue, không phủ định CNF**. Lý do: phủ định một CNF có biến phụ là sai (`¬∃A.F ≠ ∃A.¬F`).

| Clue | Phủ định |
| :--- | :--- |
| `FACT` | trạng thái ngược lại |
| `SAME` | `DIFFERENT` (và ngược lại) |
| `AT_LEAST k` | `AT_MOST k−1` |
| `AT_MOST k` | `AT_LEAST k+1` |
| `EXACTLY k` | `AT_MOST k−1 ∨ AT_LEAST k+1` |
| `PARITY ODD` | `EVEN` (và ngược lại) |
| `MORE(R1, R2)` | `MORE(R2, R1) ∨ EQUAL(R1, R2)` (tam phân) |
| `EQUAL` | `MORE(R1, R2) ∨ MORE(R2, R1)` |
| `AND` | OR các phủ định (De Morgan) |
| `OR` | AND các phủ định |
| `IMPLIES(A, B)` | `A ∧ ¬B` |
| `CONNECTED` | ⚠️ **không hỗ trợ**, ném `ValueError`. Validator chặn `CONNECTED` xuất hiện **ở bất kỳ độ sâu nào** trong vế trái IMPLIES (hàm `_contains_connected` duyệt đệ quy, thêm ở commit `d063dec`), ví dụ `IMPLIES(AND(CONNECTED, …), …)` bị từ chối ngay khi đọc đề. `CONNECTED` ở vế phải vẫn dùng bình thường |

#### g) Mở rộng 5: liên thông (`_encode_connected`)

Yêu cầu: các ô "active" (đúng trạng thái mục tiêu) trong vùng tạo thành **một thành phần liên thông theo cạnh**.

- **Vùng là đường thẳng** (hàng, cột, tia, kiểm tra bằng danh sách kề): chỉ cần **cấm mẫu 1…0…1**. Với mọi a < b < c thêm `(¬l_a ∨ l_b ∨ ¬l_c)`. Có **0 biến phụ, C(m,3) mệnh đề**.
- **Vùng 2D tổng quát**:
  1. **Gốc chuẩn** `r_i ↔ (l_i ∧ ¬l_0 ∧ … ∧ ¬l_{i−1})`: gốc là ô active có chỉ số nhỏ nhất, nên luôn duy nhất.
  2. **Lan truyền BFS** qua m−1 lớp: `reach_t[i] → l_i` và `reach_t[i] → (reach_{t−1}[i] ∨ reach_{t−1}[hàng xóm của i])`.
  3. **Bắt buộc**: `l_i → reach_{m−1}[i]`, tức mọi ô active phải tới được từ gốc trong ≤ m−1 bước.
  4. Số biến phụ: m (gốc) + m(m−1) (lớp BFS).
  - Đúng (sound): reach chỉ có thể bật khi có đường đi qua ô active. Đủ (complete): đường đi ngắn nhất trong m ô có ≤ m−1 cạnh.

#### h) Xây KB_t

- `encode_clue(clue)`: validate, rồi rẽ nhánh theo loại như trên.
- `encode_verdict_unit_clause(cell, status)`: một mệnh đề đơn `(±C_i)`.
- **`build_knowledge_base(revealed_clues, proved_verdicts)`**: `reset_auxiliary_vars()`, nối CNF của từng clue, thêm mệnh đề đơn cho từng ô đã chứng minh (theo thứ tự hàng). Trả về `EncodedKnowledgeBase` gồm `clauses`, `num_primary_vars`, `num_aux_vars`, `num_clauses`, `active_clue_ids`, `proved_verdict_cells`. Các số đếm này là yêu cầu "report variable and clause counts".
- **`build_from_public_state(state)`**: gọi hàm trên với `state.revealed_clues()` và `state.proved_verdicts()`. **Chỉ nhận PublicGameState**, nên không thể đưa clue ẩn vào.

---

## 3. `solver/`: DPLL tự viết (mục 4.3)

### 3.1. `stats.py`

- `SolverStats`: `decisions`, `propagations`, `backtracks`, `pure_eliminations`, `runtime_sec`. Có `merge()` để cộng dồn nhiều lần gọi.
- `DPLLResult(is_sat, assignment, stats)`.

### 3.2. `dpll.py` → `DPLLSolver(heuristic, use_pure_literal, timeout_sec)`

| Hàm | Làm gì | Yêu cầu đề |
| :--- | :--- | :--- |
| `_lit_value(lit, asg)` | Giá trị của literal: True, False, hoặc None (chưa gán) | |
| `_normalize_initial_clauses` | Bỏ literal trùng, **bỏ mệnh đề hiển nhiên đúng** (`x ∨ ¬x`), gặp `()` thì trả `[()]` ngay, literal 0 thì báo lỗi | |
| `_simplify_clauses(clauses, asg)` | Xóa mệnh đề đã đúng, gạch literal sai. Nếu một mệnh đề bị gạch hết thì trả **conflict = True** | ② Phát hiện xung đột |
| `_unit_propagate` | Lặp: tìm mệnh đề 1 literal, gán cho nó đúng (`propagations += 1`), rút gọn, đến khi hết mệnh đề đơn hoặc xung đột | ① Lan truyền đơn vị |
| `_pure_literal_eliminate` | (tùy chọn) Biến chỉ xuất hiện một dấu thì gán theo dấu đó | Không bắt buộc |
| `_select_branch_variable` | `FIXED_ORDER`: **biến nhỏ nhất** còn trong mệnh đề, thử True trước. `JEROSLOW_WANG`: điểm `Σ 2^(−|C|)` cho mỗi dấu, chọn biến có tổng lớn nhất (hòa thì lấy số nhỏ), thử dấu có điểm cao hơn trước | ③ Chọn biến tất định |
| `solve(clauses, num_vars, assumptions)` | Thêm `assumptions` thành mệnh đề đơn tạm (**không sửa** công thức gốc), chuẩn hóa, chạy đệ quy | |
| `_dpll_recursive` (hàm lồng) | Xem bên dưới | ④ Đệ quy và quay lui |
| `is_formula_satisfied` | Kiểm tra một phép gán đầy đủ có thỏa mọi mệnh đề không (dùng trong test) | |

**`_dpll_recursive(clauses, assign)`:**

```
1. Quá timeout → ném SolverTimeoutError
2. unit_propagate → xung đột? → return None (UNSAT ở nhánh này)
3. (nếu bật) pure literal elimination
4. Không còn mệnh đề nào → gán False cho mọi biến chưa gán → return phép gán ĐẦY ĐỦ   ⑤
5. Chọn biến v và dấu ưu tiên
6. decisions += 1 ; thử nhánh v = dấu ưu tiên → có nghiệm thì return
7. backtracks += 1 ; thử nhánh v = dấu ngược lại → return kết quả
```

- Mỗi nhánh làm việc trên **bản sao** của `assign` (`dict(...)`) nên quay lui không cần hoàn tác.
- Thống kê (⑥): `decisions` tăng **1 lần mỗi điểm rẽ nhánh**, `backtracks` tăng khi nhánh đầu thất bại, `propagations` tăng mỗi biến được gán do mệnh đề đơn, `runtime_sec` đo bằng `time.perf_counter()`.
- Kết quả: `DPLLResult(True, {1: bool, …, total_vars: bool})` hoặc `DPLLResult(False, None)`.

---

## 4. `agent/`: Logic Agent (mục 4.4)

### 4.1. `deductive_agent.py` → `DeductiveLogicAgent`

Tham số: `encoding_mode`, `heuristic`, `use_pure_literal`, `use_witness_pruning`, `timeout_sec`.

Agent **chỉ** nói chuyện với engine qua `PublicEngineProtocol`, gồm 2 hàm: `get_public_state()` và `submit_verdict()`. Agent không import gì từ phần bí mật.

#### `classify_single_cell(state, cell)`: phân loại 1 ô, **luôn 2 truy vấn**

```
Q1 = DPLL(KB_t ∧ ¬C_i)      Q2 = DPLL(KB_t ∧ C_i)
Q1 UNSAT & Q2 UNSAT → INCONSISTENT  (KB_t tự mâu thuẫn)
Q1 UNSAT            → CRIMINAL      (KB_t ⊨ C_i)
Q2 UNSAT            → INNOCENT      (KB_t ⊨ ¬C_i)
cả hai SAT          → UNKNOWN
```

`GameEngine.submit_verdict` dùng hàm này để làm trọng tài.

#### `classify_all_unresolved(state)`: phân loại **mọi** ô úp

1. Truy vấn 0: `DPLL(KB_t)`. UNSAT thì trả **INCONSISTENT**. Không còn ô úp thì trả **SOLVED**.
2. **Chế độ thường**, với từng ô úp theo thứ tự hàng:
   - Hỏi `KB_t ∧ ¬C_i`. UNSAT thì **CRIMINAL** và **bỏ qua** truy vấn thứ hai.
   - Ngược lại hỏi `KB_t ∧ C_i`. UNSAT thì **INNOCENT**, SAT thì **UNKNOWN**.
   - Mỗi ô tốn 1–2 truy vấn.
3. **Chế độ witness pruning** (`use_witness_pruning=True`):
   - Mỗi mô hình SAT tìm được là một *bằng chứng* (witness). Nếu mô hình M có `C_j = True` thì `KB_t ∧ C_j` chắc chắn SAT, không cần hỏi nữa.
   - Lưu `seen_true` và `seen_false` từ mô hình của truy vấn 0 và mọi truy vấn SAT sau đó.
   - Ô đã có trong **cả hai** tập thì **UNKNOWN, 0 truy vấn**.
   - Ô chỉ có trong `seen_true` thì chỉ hỏi `KB_t ∧ ¬C_j`. Ô chỉ có trong `seen_false` thì chỉ hỏi `KB_t ∧ C_j`.
   - Kết quả **giống hệt** chế độ thường nhưng ít truy vấn hơn.
4. Không có ô nào bị ép thì **STUCK**, ngược lại **IN_PROGRESS**.

#### `step(engine)`: một bước suy diễn

1. Lấy public state, gọi `classify_all_unresolved`.
2. Trạng thái kết thúc thì trả trace, không đi nước nào.
3. **Chọn ô bị ép đầu tiên theo thứ tự hàng** (tất định, đúng mục 2.2 của đề) và `engine.submit_verdict(...)`.
4. Engine từ chối (chỉ xảy ra khi đề lỗi) thì trả INCONSISTENT. Chấp nhận thì trả `DeductionStepTrace` có clue mới lộ ra.

#### `solve(engine)`: vòng lặp đến khi kết thúc

- Gọi `step` liên tục cho đến SOLVED, STUCK, INCONSISTENT hoặc timeout. **Timeout được ghi lại là STUCK + `timed_out=True`**, không bị giấu (đúng yêu cầu "report failures and timeouts").
- Cộng dồn: số truy vấn SAT, thống kê DPLL, **đỉnh** số biến phụ và số mệnh đề.
- **Đếm đợt (reveal waves)**: giữ `current_wave_frontier` là tập ô bị ép ở đầu đợt. Ô được chọn **không** thuộc tập đó thì mở đợt mới.
- Trả `AgentSolveReport`.

**Lưu ý thiết kế:** mỗi bước **xây lại KB_t và phân loại lại toàn bộ** từ đầu, không dùng lại kết quả bước trước. Cách này tốn hơn nhưng đơn giản và chắc chắn đúng, vì clue mới có thể làm thêm ô bị ép.

### 4.2. `trace.py`

- `SATQueryRecord`: nhãn truy vấn (`KB_t ∧ ¬C_B1`), ô, literal giả định, SAT/UNSAT, thống kê.
- `DeductionStepTrace`: số bước, **id các clue đang hoạt động**, số biến/mệnh đề, **các truy vấn SAT**, phân loại, ô được chọn, **kết luận**, **clue mới lộ**, thống kê, trạng thái. Đủ các trường đề yêu cầu ở mục 4.4.
- `AgentSolveReport`: tổng hợp cả lần giải (số bước, số đợt, tổng truy vấn, đỉnh biến/mệnh đề, thời gian, timeout).

### 4.3. `uniqueness.py` → `UniquenessChecker.check(...)`

1. Mã hóa **toàn bộ clue** (kể cả clue chưa lộ) cộng trạng thái các thẻ mở đầu.
2. Giải lần 1. UNSAT thì `is_consistent=False`.
3. Thêm **mệnh đề chặn chỉ trên biến chính**: `∨_i (C_i nếu M₁(C_i)=False, ngược lại ¬C_i)`, nghĩa là "phải khác M₁ ở ít nhất một người".
4. Giải lần 2. UNSAT thì **duy nhất**. SAT thì **nhiều nghiệm**, trả về các ô khác nhau.

Chỉ chặn trên biến chính vì biến phụ có thể đổi giá trị mà phương án Tội phạm/Vô tội vẫn giữ nguyên. Nếu chặn cả biến phụ sẽ báo nhầm là có nghiệm thứ hai.

Kiểm tra này là "**separate** uniqueness check for the complete clue set": nó dùng clue ẩn, nên **chỉ engine được gọi**. Kết quả gửi lên GUI qua `to_public_dict()`, **không kèm nghiệm** (xem file 04, mục 7).

### 4.4. `hint.py` → `HintEngine.get_hint(state)`

1. Đã giải xong thì báo xong. Chạy `classify_all_unresolved` (có witness pruning). INCONSISTENT hoặc STUCK thì báo tương ứng.
2. Ô gợi ý là **ô bị ép đầu tiên theo thứ tự hàng**, giống hệt ô agent sẽ chọn.
3. **Tìm tập clue tối thiểu bằng phép xóa (deletion-based MUS)**:
   - Với từng clue đang ngửa: thử bỏ nó đi. Nếu `KB' ∧ (trạng thái ngược)` vẫn UNSAT thì clue đó không cần, bỏ hẳn. Ngược lại thì giữ.
   - Làm tương tự với các trạng thái đã chứng minh.
   - Kết quả là một tập mà **bỏ thêm bất kỳ phần tử nào cũng mất khả năng chứng minh**. Đây là tối thiểu theo nghĩa *minimal*, không phải *minimum* (nhỏ nhất tuyệt đối).
4. Trả `HintResult` gồm ô, trạng thái bị ép, id và ô của các clue liên quan, ô của các trạng thái hỗ trợ, và thông điệp.

**Không đọc đáp án**: đầu vào chỉ là `PublicGameState`.

---

## 5. `engine/`: Game Engine (giữ bí mật)

### 5.1. `puzzle_loader.py`

- `SecretPuzzleData`: toàn bộ đề gồm `board`, **`ground_truth`**, **`clues`** (mọi thẻ), `initial_revealed`, `allow_inconsistent`.
- `PuzzleLoader.from_dict(data)` kiểm tra:
  1. Tọa độ hợp lệ, trạng thái ẩn là CRIMINAL hoặc INNOCENT.
  2. `BoardMetadata` đủ N² ô, không trùng.
  3. **Tên theo thứ tự ABC theo hàng** (có thể tắt bằng `enforce_alphabetical_names: false`).
  4. Mọi clue qua `ClueValidator`.
  5. Có ít nhất 1 thẻ mở đầu.
  6. **Mọi clue phải ĐÚNG với đáp án ẩn** (dùng `SemanticEvaluator`), trừ khi `allow_inconsistent: true` (chỉ màn `3x3_05`).
- `load_file`, `save_file`: đọc/ghi JSON UTF-8.

### 5.2. `game_engine.py` → `GameEngine`

- `__init__`: lưu `__puzzle`, **`__ground_truth`**, **`__clues`** bằng **name mangling** của Python (thuộc tính `__x` thành `_GameEngine__x`, nên truy cập `engine.__clues` từ ngoài sẽ lỗi). `_revealed` là tập các ô đã ngửa.
- `restart()`: quay về `initial_revealed`.
- **`get_public_state()`**: thẻ ngửa thì kèm trạng thái và clue. Thẻ úp thì `UNKNOWN` và `None`. Đây là **cửa duy nhất** dữ liệu đi ra ngoài.
- **`submit_verdict(cell, verdict)`**:

```
verdict không phải CRIMINAL/INNOCENT → ValueError
ô đã ngửa                           → ALREADY_REVEALED
classify_single_cell(public_state)  :
    INCONSISTENT                    → INCONSISTENT_KB
    UNKNOWN                         → NOT_PROVABLE   (không lật, không lộ clue)
    bị ép ngược verdict             → CONTRADICTED
    bị ép đúng verdict nhưng ≠ đáp án ẩn → INCONSISTENT_KB ("Puzzle authoring error")
    còn lại                         → ACCEPTED: thêm vào _revealed, trả clue mới
```

  **Vì sao "bị ép mà sai đáp án" không bao giờ xảy ra với đề hợp lệ?** Loader đã đảm bảo đáp án ẩn thỏa mọi clue, nên đáp án ẩn là **một mô hình** của KB_t. Nếu KB_t ⊨ C_i thì C_i đúng trong mọi mô hình, kể cả đáp án. Dòng kiểm tra đó chỉ là lưới an toàn.

- `get_revealed_clue_highlights(cell)`: ô úp thì ném `PermissionError` (không cho xem clue chưa lộ). Ô ngửa thì trả nhóm ô `primary`/`secondary` để tô sáng.
- `check_complete_uniqueness()`: gọi `UniquenessChecker` với **toàn bộ clue** cộng trạng thái mở đầu.

> Câu hỏi hay gặp: "Engine gọi Agent để kiểm tra verdict, như vậy có vi phạm tách vai trò không?" → **Không**. Chiều phụ thuộc là engine dùng hàm phân loại **trên dữ liệu công khai**; agent không bao giờ nhận dữ liệu bí mật. Engine giữ bí mật **và** làm trọng tài; agent chỉ là người chơi.

### 5.3. `puzzle_generator.py` → `PuzzleGenerator.generate(...)`

Sinh đề "không cần đoán". Phía tác giả đề **được** dùng đáp án, chỉ agent là không được.

1. Tạo bàn với tên theo thứ tự ABC và nghề ngẫu nhiên. Đáp án ngẫu nhiên với 35–65% tội phạm. Chọn vài thẻ mở đầu.
2. Lặp:
   - Nếu có ô bị ép từ các clue hiện có thì lật ô đầu tiên (giống agent).
   - Nếu không có, gắn clue cho một thẻ đã lật chưa có clue: chọn trong `candidate_clues_for_owner` (chỉ sinh **clue đúng**), ưu tiên clue không phải FACT làm ép thêm 1–2 ô mới (để có chuỗi suy luận sâu).
3. Kiểm chứng 3 lớp: mọi clue đúng (SemanticEvaluator), **nghiệm duy nhất** (UniquenessChecker), **agent giải hết** (SOLVED). Thử tối đa 40 lần.

### 5.4. `build_dataset.py`

`build_all_puzzles` tạo 19 màn: màn tutorial viết tay, 10 màn sinh bằng generator (seed cố định nên tái tạo được), các màn "coupled" và màn showcase mở rộng viết tay, cùng 2 màn chẩn đoán (mơ hồ, mâu thuẫn). Sau đó **tự chạy agent kiểm tra lại** từng màn (`assert` SOLVED/STUCK/INCONSISTENT).

---

## 6. `gui/`: giao diện (mục 4.1)

### 6.1. `app.py` (Flask)

- `GUISessionState`: trạng thái phía server gồm danh mục màn, `engine` hiện tại, cấu hình solver, `traces` và thống kê cộng dồn. Có `lock = threading.RLock()`; mọi endpoint thay đổi trạng thái đều chạy trong `with session.lock`, để hai request đến cùng lúc (ví dụ đang auto-solve mà bấm Chơi lại) không làm hỏng state.
  - `make_agent()`: agent theo cấu hình, timeout 30 giây.
  - `build_payload()`: JSON gửi cho trình duyệt gồm **public state** (`PublicGameState.to_dict()`), số liệu KB_t, cấu hình và telemetry.
  - `build_cnf_inspection()`: mệnh đề theo từng clue (dạng ký hiệu và DIMACS), mệnh đề đơn cho trạng thái, bảng biến chính/phụ, file `.cnf` đầy đủ.

| Endpoint | Làm gì |
| :--- | :--- |
| `GET /` | Trang HTML |
| `GET /api/puzzles` | Danh sách màn |
| `GET /api/state` | Trạng thái hiện tại |
| `GET /api/cnf` | Dữ liệu cho cửa sổ Soi CNF |
| `POST /api/load` | Nạp màn theo id hoặc JSON tự tạo |
| `POST /api/generate` | Sinh màn ngẫu nhiên 3×3/4×4 đạt chuẩn không đoán mò (`grid_size`, `seed`, `include_extensions`), rồi nạp luôn. Chỉ trả public state |
| `POST /api/restart` | Chơi lại |
| `POST /api/settings` | Đổi mã hóa, heuristic, PLE, pruning |
| `POST /api/verdict` | Người chơi kết luận. Nếu ACCEPTED thì ghi trace `[Manual]` |
| `GET /api/highlight/<cell>` | Ô cần tô sáng cho clue đã ngửa |
| `POST /api/hint` | Gợi ý |
| `POST /api/step` | Agent đi 1 bước |
| `POST /api/auto_solve` | Agent giải hết |
| `POST /api/uniqueness` | Kiểm tra nghiệm duy nhất (**không trả nghiệm**) |
| `POST /api/compare` | So sánh A/B: chạy 3 cấu hình (Fixed Order, Jeroslow-Wang, JW + PLE + Witness) trên **engine sandbox riêng** (`GameEngine` mới cho mỗi lần chạy), nên bàn đang chơi không bị thay đổi. Trả về SAT calls, decisions, propagations, backtracks, thời gian, kèm số mệnh đề và số biến phụ của KB_t hiện tại theo cả 2 kiểu mã hóa |

- `launch_gui()`: chọn cổng 5050 hoặc cổng trống, mở trình duyệt sau 0,8 giây, chạy Flask.

### 6.2. `static/app.js`, `templates/index.html`, `static/styles.css`

- `initApp()`: gắn sự kiện, tải danh mục và state.
- `renderBoard()`/`buildCardElement()`: vẽ thẻ. Thẻ úp có 2 nút; thẻ ngửa bấm được để tô sáng.
- `submitVerdict()`: gọi `/api/verdict`, hiện banner ACCEPTED/NOT_PROVABLE/CONTRADICTED, rung thẻ khi bị từ chối.
- `toggleClueHighlight()`, `requestHint()`, `runSingleStep()`, `toggleAutoSolve()` (có hẹn giờ theo tốc độ; "Tức thì" gọi `/api/auto_solve`), `checkUniqueness()`, `openCNFModal()`, `downloadCurrentCNF()`, `updateSettings()`.
- `runCompareDPLL()` và `renderCompareChart()`: gọi `/api/compare` và vẽ bảng/biểu đồ so sánh.
- `replayTraceHighlight()`: bấm một bước trong lịch sử thì tô sáng lại bằng chứng của bước đó.
- `cyclePencilNote()`, `toggleClueDimmed()`, `clearAllScratchpad()`: ghi chú nháp và làm mờ clue đã dùng. Chỉ chạy ở trình duyệt, **không gửi lên server và không vào KB_t**.
- `toggleAxisQuickFilter()`, `toggleProfessionQuickFilter()`: bấm tiêu đề hàng/cột/nghề để tô sáng nhóm ô.
- `setupKeyboardShortcuts()`: phím `Space` (bước), `H`, `R`, `C`, `B`, `M`, `D`, `L` và `Esc`. `applyTheme()`: Sáng/Tối. `setupAudioControls()` và `static/audio.js`: nhạc nền/hiệu ứng bằng Web Audio, không cần file âm thanh.
- `renderTimerAndAccuracy()`: đồng hồ và độ chính xác của người chơi.
- `applyStaticTranslations()` và các hàm `format*`: song ngữ Việt/Anh.

**Trình duyệt không bao giờ chứa đáp án**: mọi kiểm tra logic chạy ở server, trình duyệt chỉ nhận public state.

---

## 7. `experiments/`: thực nghiệm (mục 4.5)

- `run_benchmarks.py`: 4 cấu hình chạy trên **cùng 19 màn**, timeout 25 giây.

| Cấu hình | Mã hóa | Heuristic | PLE | Pruning |
| :--- | :--- | :--- | :---: | :---: |
| `1_Comb_Fixed` | Tổ hợp | Cố định | ✗ | ✗ |
| `2_Seq_Fixed` | Sinz | Cố định | ✗ | ✗ |
| `3_Comb_JW` | Tổ hợp | Jeroslow-Wang | ✗ | ✗ |
| `4_Comb_JW_Pruned` | Tổ hợp | Jeroslow-Wang | ✓ | ✓ |

  Các cột ghi lại: biến chính/phụ (đỉnh), số mệnh đề (đỉnh), số truy vấn SAT, decisions, propagations, backtracks, số bước, số đợt, thời gian. **Đủ 6 chỉ số đề yêu cầu.** Màn STUCK và INCONSISTENT được **giữ lại** trong bảng.

- `plot_results.py`: 4 biểu đồ gồm thời gian theo kích thước lưới, truy vấn SAT và decisions, backtracks trên màn coupled, số mệnh đề tổ hợp so với Sinz.

---

## 8. `main.py`

`argparse`: không có cờ thì mở GUI; `--cli <file>` chạy `run_cli_solve` (kiểm tra uniqueness trước, rồi in trace); `--benchmark` chạy thực nghiệm và vẽ biểu đồ. Các cờ phụ: `--encoding`, `--heuristic`, `--prune`, `--port`, `--no-browser`.

---

## 9. Bảng đối chiếu yêu cầu đề ↔ code

| Yêu cầu | Ở đâu |
| :--- | :--- |
| 4.1 Hiển thị lưới, tọa độ, tên, nghề, trạng thái, clue, thẻ úp | `app.js: buildCardElement` |
| 4.1 Gọi CRIMINAL/INNOCENT, lật thẻ, phân biệt NOT_PROVABLE/CONTRADICTED | `GameEngine.submit_verdict`, `/api/verdict` |
| 4.1 Chọn clue để tô sáng ô | `RegionResolver.referenced_cells`, `/api/highlight` |
| 4.1 Load, Restart, Hint, Auto Solve | Toolbar, `/api/load`, `/api/restart`, `/api/hint`, `/api/auto_solve` |
| 4.1 Tách Engine/Agent | `GameEngine` (name mangling) ↔ `PublicGameState` ↔ `DeductiveLogicAgent` |
| 4.2 Ánh xạ biến tất định, biến phụ tách riêng | `VariableManager` |
| 4.2 Validate | `ClueValidator` |
| 4.2 Clue sang CNF, verdict thành mệnh đề đơn, KB_t | `CNFEncoder.encode_clue`, `build_knowledge_base` |
| 4.2 Đếm biến, mệnh đề | `EncodedKnowledgeBase`, bảng KB_t trên GUI |
| 4.2 Evaluator ngữ nghĩa | `SemanticEvaluator` |
| 4.3 DPLL (6 ý) | `DPLLSolver` (bảng mục 3.2) |
| 4.4 Phân loại, không đoán, xin clue, cập nhật KB, trace | `DeductiveLogicAgent.classify_all_unresolved` / `step` / `solve`, `trace.py` |
| 4.4 Kiểm tra duy nhất riêng | `UniquenessChecker` |
| 4.4 Hint không đọc đáp án | `HintEngine` |
| 4.5 Thực nghiệm | `experiments/` |
| 3.2 Mở rộng ≥ 2 | 5 họ mở rộng (mục 2.5 d–g, vùng ở 2.1) |
| 3.3 Không viết CNF bằng tay cho từng đề | Mọi CNF sinh tự động từ JSON có cấu trúc |
