/* ==========================================================================
   Griductive Solver — Interactive Bilingual Dossier UI Controller
   Themes, Suspect Portraits, Pencil Notes, Quick Filters & DPLL Inspector
   ========================================================================== */

let currentLang = "vi";
let currentTheme = localStorage.getItem("griductive_theme") || "light";
let catalogItems = [];
let currentPayload = null;
let activeHighlight = null; // { owner, primary: Set, secondary: Set, hintTarget, axisKey, jobKey, traceStep }
let autoSolveTimer = null;
let lastPuzzleId = null;
let previouslyRevealed = new Set();
let latestCNFData = null;
let latestCompareData = null;
let latestUniquenessData = null;
let isActionPending = false;
let isDefaultWelcomeBanner = true;

// Player scratchpad state (reset per stage/restart)
const pencilNotes = new Map(); // cell_id -> "innocent" | "criminal" | "unsure"
const dimmedClues = new Set(); // cell_id of revealed clues marked done

// Live investigation timer & accuracy tracking
let caseStartMs = Date.now();
let elapsedFrozenSec = null;
let timerTickHandle = null;
let manualCorrectMoves = 0;
let manualMistakeMoves = 0;

const el = (id) => document.getElementById(id);

const THEME_ICONS = {
  moon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M17.2 12.4A7.5 7.5 0 0 1 7.6 2.8a7.5 7.5 0 1 0 9.6 9.6Z"/></svg>',
  sun: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="10" cy="10" r="4"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M15.7 4.3l-1.4 1.4M5.7 14.3l-1.4 1.4"/></svg>',
  volOn: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="9 4.5 5 8 2.5 8 2.5 12 5 12 9 15.5 9 4.5"/><path d="M12.5 7.2a4 4 0 0 1 0 5.6"/><path d="M15.2 4.8a7.4 7.4 0 0 1 0 10.4"/></svg>',
  volLow: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="9 4.5 5 8 2.5 8 2.5 12 5 12 9 15.5 9 4.5"/><path d="M12.5 7.2a4 4 0 0 1 0 5.6"/></svg>',
  volMute: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="9 4.5 5 8 2.5 8 2.5 12 5 12 9 15.5 9 4.5"/><line x1="17" y1="7.5" x2="12.5" y2="12.5"/><line x1="12.5" y1="7.5" x2="17" y2="12.5"/></svg>',
};

function playGameSfx(kind) {
  if (window.DetectiveAudio) {
    window.DetectiveAudio.playSfx(kind);
  }
}

function renderAudioControlUI() {
  const aud = window.DetectiveAudio;
  const btn = el("btnAudioToggle");
  const iconWrap = el("audioIconWrap");
  const slider = el("volSlider");
  const pctLbl = el("lblVolPct");
  if (!aud || !btn || !iconWrap || !slider || !pctLbl) return;

  const isOn = aud.enabled && aud.volume > 0.001;
  const pct = isOn ? Math.round(aud.volume * 100) : 0;
  slider.value = String(pct);
  pctLbl.textContent = `${pct}%`;

  btn.classList.toggle("is-playing", isOn);
  btn.classList.toggle("is-muted", !isOn);
  if (!isOn) {
    iconWrap.innerHTML = THEME_ICONS.volMute;
  } else if (pct < 45) {
    iconWrap.innerHTML = THEME_ICONS.volLow;
  } else {
    iconWrap.innerHTML = THEME_ICONS.volOn;
  }
  btn.title = isVi()
    ? (isOn ? "Đang bật nhạc nền Jazz Noir — Bấm để Tắt (Phím M)" : "Đang tắt âm thanh — Bấm để Bật (Phím M)")
    : (isOn ? "Jazz Noir BGM On — Click to Mute (Key M)" : "Audio Muted — Click to Unmute (Key M)");
}

// Mini profession icons for job badges
const PROFESSION_SVGS = {
  cook: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 9.18 0A4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/></svg>',
  guard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  detective: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  astronaut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/></svg>',
  farmer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20"/><path d="M17 7c-3 0-5 2-5 5 0-3-2-5-5-5"/><path d="M17 13c-3 0-5 2-5 5 0-3-2-5-5-5"/></svg>',
  painter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.43-.18-.83-.44-1.12-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2a5.55 5.55 0 0 0 5.56-5.55C21.97 6.01 17.46 2 12 2z"/></svg>',
  clerk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
  default: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M6 20v-2a6 6 0 0 1 12 0v2"/></svg>',
};

// Illustrated suspect portrait SVGs (fallback if an image fails to load)
const PORTRAIT_SVGS = {
  cook: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 13.5a3.5 3.5 0 0 1 1.2-6.7 4.5 4.5 0 0 1 7.6 0A3.5 3.5 0 0 1 21 13.5V16H11v-2.5Z"/><circle cx="16" cy="20" r="4"/><path d="M8.5 31c1.3-4.2 4.2-6.5 7.5-6.5s6.2 2.3 7.5 6.5"/><circle cx="28" cy="11" r="3" opacity=".45"/></svg>',
  guard: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13l8-3.5L26 13l-2 2.5H12L10 13Z"/><line x1="9.5" y1="15.5" x2="26.5" y2="15.5"/><circle cx="18" cy="20" r="4"/><path d="M9.5 31c1.6-4.2 4.6-6.5 8.5-6.5s6.9 2.3 8.5 6.5"/><path d="M28 19v4c0 2.5-2.5 4-2.5 4s-2.5-1.5-2.5-4v-4l2.5-1 2.5 1Z"/></svg>',
  detective: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 14h21"/><path d="M11 14l2-5.5h10L25 14"/><circle cx="18" cy="19.5" r="4"/><path d="M9 31l3.5-6.5h11L27 31"/><circle cx="27" cy="21" r="3"/><line x1="29.2" y1="23.2" x2="32" y2="26"/></svg>',
  astronaut: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="16.5" r="7.5"/><rect x="13" y="13.5" width="10" height="5.5" rx="2.5"/><path d="M8.5 31c1.5-4.4 5-6.8 9.5-6.8s8 2.4 9.5 6.8"/><path d="M29 8l.8 1.7L31.5 10l-1.7.8L29 12.5l-.8-1.7L26.5 10l1.7-.3L29 8Z"/></svg>',
  farmer: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 14.5h23"/><path d="M11.5 14.5c.8-3.6 3.1-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="18" cy="19.5" r="4"/><path d="M9.5 31c1.5-4.2 4.5-6.5 8.5-6.5s7 2.3 8.5 6.5"/></svg>',
  painter: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 14c0-3.2 3.8-5.5 8.5-4.8 3.2.5 5.5 2.4 5 4.8H10.5Z"/><circle cx="17.5" cy="19.5" r="4"/><path d="M9 31c1.5-4.2 4.5-6.5 8.5-6.5s7 2.3 8.5 6.5"/><line x1="27" y1="26" x2="31" y2="17"/></svg>',
  clerk: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="15.5" r="5"/><circle cx="16" cy="15.5" r="1.4"/><circle cx="20" cy="15.5" r="1.4"/><path d="M9.5 31c1.5-4.8 4.6-7.5 8.5-7.5s7 2.7 8.5 7.5"/><path d="M18 23.5l-1.5 4.5 1.5 2 1.5-2-1.5-4.5Z"/></svg>',
  default: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="15" r="5"/><path d="M9 31c1.6-4.8 4.8-7.5 9-7.5s7.4 2.7 9 7.5"/></svg>',
};

const JOB_VI = {
  astronaut: "Phi hành gia",
  clerk: "Thư ký",
  cook: "Đầu bếp",
  detective: "Thám tử",
  farmer: "Nông dân",
  guard: "Bảo vệ",
  painter: "Họa sĩ",
  citizen: "Cư dân",
};

const DIFF_VI = {
  Easy: "Dễ",
  Medium: "Trung bình",
  Hard: "Khó",
  "Coupled-Hard": "Khó (Ép quay lui)",
  Stress: "Thử tải 5×5",
  "Coupled-Stress": "Thử tải nặng (Quay lui)",
  Showcase: "Đặc biệt (Hình 1 đề)",
  Diagnostic: "Chẩn đoán biên",
  Standard: "Tiêu chuẩn",
  Generated: "Ngẫu nhiên",
};

const PUZZLE_TITLE_VI = {
  "3x3_01_core_intro": "3×3 Màn 1 — Khởi đầu Ca trực (Cơ bản)",
  "3x3_02_neighbors_chain": "3×3 Màn 2 — Vòng vây Lân cận",
  "3x3_03_extensions_mix": "3×3 Màn 3 — Chẵn lẻ & Giao vùng",
  "3x3_06_compound_connected": "3×3 Màn 4 — Mệnh đề Ghép & Liên thông",
  "3x3_04_ambiguous_case": "3×3 Chẩn đoán — Thiếu dữ kiện (Dừng không đoán)",
  "3x3_05_inconsistent_case": "3×3 Chẩn đoán — Manh mối Mâu thuẫn (UNSAT)",
  "4x4_01_core_patrol": "4×4 Màn 1 — Tuần tra Đêm",
  "4x4_02_core_precinct": "4×4 Màn 2 — Hồ sơ Đồn cảnh sát",
  "4x4_03_ext_intersections": "4×4 Màn 3 — Giao điểm Nghi vấn",
  "4x4_04_ext_professions": "4×4 Màn 4 — Điều tra Nghề nghiệp (15 bước)",
  "4x4_05_ext_deep_chain": "4×4 Màn 5 — Nhân chứng Thầm lặng",
  "4x4_06_coupled_crucible": "4×4 Nâng cao 1 — Ràng buộc Giao thoa (Ép Backtrack)",
  "4x4_07_coupled_parity_matrix": "4×4 Nâng cao 2 — Ma trận Chẵn lẻ & Lực lượng",
  "5x5_01_core_metropolis": "5×5 Thử tải 1 — Đại đô thị (25 nhân vật)",
  "5x5_02_ext_grand_inquest": "5×5 Thử tải 2 — Đại thẩm vấn (Mở rộng)",
  "5x5_03_single_seed_stress": "5×5 Thử tải 3 — Mật báo Đơn độc (24 bước)",
  "5x5_04_coupled_labyrinth": "5×5 Thử tải 4 — Mê cung Ràng buộc (Backtrack cao)",
  "5x5_05_coupled_fortress": "5×5 Thử tải 5 — Pháo đài Giao thoa (645 Backtracks)",
  "5x5_06_figure1_showcase": "5×5 Đặc biệt — Tái hiện Hình 1 Đề bài",
};

const PUZZLE_DESC_VI = {
  "3x3_01_core_intro": "Màn hướng dẫn 3×3 dễ chơi sử dụng 6 mẫu manh mối cốt lõi.",
  "3x3_02_neighbors_chain": "Kết hợp đếm số tội phạm ở các ô xung quanh và theo cột.",
  "3x3_03_extensions_mix": "Giới thiệu vùng nâng cao, so sánh hai vùng và tính chẵn/lẻ.",
  "3x3_06_compound_connected": "Minh họa mệnh đề ghép (VÀ, HOẶC, NẾU-THÌ) và tính liên thông cạnh.",
  "3x3_04_ambiguous_case": "Giải được B1 & C1 rồi dừng an toàn ở trạng thái STUCK vì nhiều nghiệm (không đoán mò!).",
  "3x3_05_inconsistent_case": "Hai thẻ mở đầu mâu thuẫn nhau — phát hiện ngay trạng thái UNSAT.",
  "4x4_01_core_patrol": "Màn 4×4 tiêu chuẩn sử dụng 6 mẫu manh mối cơ bản.",
  "4x4_02_core_precinct": "Chuỗi suy luận 14 bước liên tiếp trên bàn cờ 4×4.",
  "4x4_03_ext_intersections": "Kết hợp phép giao hai vùng, chẵn lẻ và so sánh số lượng.",
  "4x4_04_ext_professions": "Xuất phát chỉ từ 1 thẻ mở đầu duy nhất, suy luận trọn vẹn 15 bước.",
  "4x4_05_ext_deep_chain": "Chuỗi suy luận nhiều đợt mở thẻ nối tiếp nhau.",
  "4x4_06_coupled_crucible": "Hệ ràng buộc giao nhau không có mệnh đề đơn sẵn, thử thách nhánh quay lui DPLL.",
  "4x4_07_coupled_parity_matrix": "Kết hợp chuỗi XOR chẵn/lẻ 6 biến với ràng buộc đếm.",
  "5x5_01_core_metropolis": "Bàn cờ lớn 5×5 (25 nhân vật) với các manh mối đếm cơ bản.",
  "5x5_02_ext_grand_inquest": "Bàn cờ 5×5 kết hợp đầy đủ các biểu thức vùng nâng cao.",
  "5x5_03_single_seed_stress": "Xuất phát từ đúng 1 người chỉ điểm, giải liên hoàn 24 bước.",
  "5x5_04_coupled_labyrinth": "Dải 7 biến tự do phía trên cụm ràng buộc giao thoa trên lưới 5×5.",
  "5x5_05_coupled_fortress": "Bài kiểm thử cực hạn ép thứ tự biến cố định phải quay lui 645 lần.",
  "5x5_06_figure1_showcase": "Mô phỏng đúng các dạng câu manh mối trong Hình 1 trang 1 của đề bài.",
};

function isVi() {
  return currentLang === "vi";
}

function getProfessionIcon(job) {
  const key = (job || "").trim().toLowerCase();
  return PROFESSION_SVGS[key] || PROFESSION_SVGS.default;
}

function getPortraitSvg(job) {
  const key = (job || "").trim().toLowerCase();
  return PORTRAIT_SVGS[key] || PORTRAIT_SVGS.default;
}

const FEMALE_SUSPECT_NAMES = new Set([
  "bea", "clara", "eliza", "hannah", "ivy", "mara",
  "priya", "quilla", "sophia", "uma", "wendy", "yara",
  "alice", "ANNA", "diana", "eva", "fiona", "grace", "iris", "julia", "kate", "lily", "nina", "olivia", "rose", "sara", "zoe",
].map((s) => s.toLowerCase()));

const SUPPORTED_PORTRAIT_JOBS = new Set([
  "cook", "guard", "detective", "clerk", "astronaut", "painter", "farmer",
]);

function isFemaleSuspect(name) {
  const clean = (name || "").trim().toLowerCase();
  if (FEMALE_SUSPECT_NAMES.has(clean)) return true;
  if (clean.endsWith("a") || clean.endsWith("y") || clean.endsWith("ie")) {
    return clean !== "roy" && clean !== "noah" && clean !== "jonas";
  }
  return false;
}

function getPortraitImageUrl(name, job) {
  const jobKey = (job || "").trim().toLowerCase();
  if (!SUPPORTED_PORTRAIT_JOBS.has(jobKey)) {
    return "/static/assets/avatars/citizen_default.webp";
  }
  const suffix = isFemaleSuspect(name) ? "f" : "m";
  return `/static/assets/avatars/${jobKey}_${suffix}.webp`;
}

function formatProfession(job) {
  const raw = (job || "Citizen").trim();
  if (!isVi()) return raw;
  return JOB_VI[raw.toLowerCase()] || raw;
}

function formatDifficulty(diff) {
  if (!isVi()) return diff;
  return DIFF_VI[diff] || diff;
}

function formatPuzzleTitle(pid, fallbackTitle) {
  if (!isVi()) return fallbackTitle;
  return PUZZLE_TITLE_VI[pid] || fallbackTitle;
}

function formatPuzzleDesc(pid, fallbackDesc) {
  if (!isVi()) return fallbackDesc || "";
  return PUZZLE_DESC_VI[pid] || fallbackDesc || "";
}

function formatStatusWord(st) {
  if (!isVi()) return st;
  if (st === "CRIMINAL") return "TỘI PHẠM";
  if (st === "INNOCENT") return "VÔ TỘI";
  return "CHƯA MỞ";
}

/* ==========================================================================
   Theme & Timer Management
   ========================================================================== */
function applyTheme(theme) {
  currentTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", currentTheme);
  localStorage.setItem("griductive_theme", currentTheme);
  if (window.DetectiveAudio) {
    window.DetectiveAudio.setThemeMood(currentTheme);
  }
  updateThemeButtonLabel();
}

function updateThemeButtonLabel() {
  const vi = isVi();
  const isDark = currentTheme === "dark";
  el("themeIconWrap").innerHTML = isDark ? THEME_ICONS.sun : THEME_ICONS.moon;
  el("txtTheme").textContent = isDark
    ? vi ? "Sáng" : "Light"
    : vi ? "Tối" : "Dark";
}

function resetCaseSessionTracker() {
  pencilNotes.clear();
  dimmedClues.clear();
  manualCorrectMoves = 0;
  manualMistakeMoves = 0;
  caseStartMs = Date.now();
  elapsedFrozenSec = null;
  updateScratchpadButton();
  renderTimerAndAccuracy();
}

function formatClock(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getElapsedSeconds() {
  if (elapsedFrozenSec !== null) return elapsedFrozenSec;
  return Math.max(0, Math.floor((Date.now() - caseStartMs) / 1000));
}

function renderTimerAndAccuracy() {
  const vi = isVi();
  const sec = getElapsedSeconds();
  el("timerPill").textContent = `⏱ ${formatClock(sec)}`;

  const totalAttempts = manualCorrectMoves + manualMistakeMoves;
  const pct = totalAttempts === 0
    ? 100
    : Math.round((manualCorrectMoves / totalAttempts) * 100);
  const accEl = el("accuracyPill");
  accEl.textContent = vi
    ? `${pct}% • ${manualMistakeMoves} lỗi`
    : `${pct}% • ${manualMistakeMoves} err`;
  accEl.className = manualMistakeMoves === 0
    ? "stat-pill stat-pill-good"
    : "stat-pill stat-pill-warn";
}

function startCaseClock() {
  if (timerTickHandle) clearInterval(timerTickHandle);
  timerTickHandle = setInterval(() => {
    if (currentPayload && currentPayload.state && currentPayload.state.is_solved) {
      if (elapsedFrozenSec === null) {
        elapsedFrozenSec = Math.max(0, Math.floor((Date.now() - caseStartMs) / 1000));
      }
    }
    renderTimerAndAccuracy();
  }, 1000);
}

/* ==========================================================================
   Scratchpad Notes & Dimmed Clues
   ========================================================================== */
function updateScratchpadButton() {
  const hasAny = pencilNotes.size > 0 || dimmedClues.size > 0;
  el("btnClearNotes").hidden = !hasAny;
}

function cyclePencilNote(cellId) {
  const cur = pencilNotes.get(cellId) || null;
  const order = [null, "innocent", "criminal", "unsure"];
  const next = order[(order.indexOf(cur) + 1) % order.length];
  if (next === null) pencilNotes.delete(cellId);
  else pencilNotes.set(cellId, next);
  updateScratchpadButton();
  if (currentPayload) renderBoard(currentPayload.state, new Set());
}

function toggleClueDimmed(cellId) {
  if (dimmedClues.has(cellId)) dimmedClues.delete(cellId);
  else dimmedClues.add(cellId);
  updateScratchpadButton();
  if (currentPayload) renderBoard(currentPayload.state, new Set());
}

function clearAllScratchpad() {
  pencilNotes.clear();
  dimmedClues.clear();
  updateScratchpadButton();
  if (currentPayload) renderBoard(currentPayload.state, new Set());
  setBanner(
    "info",
    isVi() ? "ĐÃ XÓA NHÁP" : "NOTES CLEARED",
    isVi()
      ? "Đã xóa toàn bộ ghi chú nháp và khôi phục trạng thái sáng của các lời khai."
      : "Cleared all suspect pencil notes and restored dimmed clues."
  );
}

/* ==========================================================================
   Quick-Count Row / Column / Profession Filter
   ========================================================================== */
function summarizeCellGroup(cells) {
  let inno = 0;
  let crim = 0;
  let unk = 0;
  for (const c of cells) {
    if (!c.is_revealed) unk++;
    else if (c.status === "CRIMINAL") crim++;
    else inno++;
  }
  return { inno, crim, unk, total: cells.length };
}

function toggleAxisQuickFilter(kind, indexVal) {
  if (!currentPayload) return;
  const vi = isVi();
  const axisKey = `${kind}:${indexVal}`;
  if (activeHighlight && activeHighlight.axisKey === axisKey) {
    clearHighlightState();
    return;
  }

  const colLetter = String.fromCharCode(65 + indexVal);
  const cells = currentPayload.state.cells.filter((c) =>
    kind === "row"
      ? c.row === indexVal
      : c.col_letter === colLetter || c.col === colLetter || c.cell_id.charAt(0) === colLetter
  );
  const ids = cells.map((c) => c.cell_id);
  const counts = summarizeCellGroup(cells);
  const label = kind === "row"
    ? (vi ? `Hàng ${indexVal}` : `Row ${indexVal}`)
    : (vi ? `Cột ${colLetter}` : `Column ${colLetter}`);

  activeHighlight = {
    owner: null,
    primary: new Set(ids),
    secondary: new Set(),
    hintTarget: null,
    axisKey,
    jobKey: null,
    traceStep: null,
  };
  renderBoard(currentPayload.state, new Set());
  setBanner(
    "info",
    vi ? `ĐẾM NHANH ${label.toUpperCase()}` : `${label.toUpperCase()} SUMMARY`,
    vi
      ? `${label} (${counts.total} ô): ${counts.crim} Tội phạm • ${counts.inno} Vô tội • ${counts.unk} Chưa mở.`
      : `${label} (${counts.total} cells): ${counts.crim} Criminal • ${counts.inno} Innocent • ${counts.unk} Unrevealed.`,
    true
  );
}

function toggleProfessionQuickFilter(rawJob) {
  if (!currentPayload) return;
  const vi = isVi();
  const normJob = (rawJob || "Citizen").trim().toLowerCase();
  if (activeHighlight && activeHighlight.jobKey === normJob) {
    clearHighlightState();
    return;
  }

  const cells = currentPayload.state.cells.filter(
    (c) => (c.profession || "Citizen").trim().toLowerCase() === normJob
  );
  const ids = cells.map((c) => c.cell_id);
  const counts = summarizeCellGroup(cells);
  const jobDisp = formatProfession(rawJob);

  activeHighlight = {
    owner: null,
    primary: new Set(ids),
    secondary: new Set(),
    hintTarget: null,
    axisKey: null,
    jobKey: normJob,
    traceStep: null,
  };
  renderBoard(currentPayload.state, new Set());
  setBanner(
    "info",
    vi ? `NGHỀ: ${jobDisp.toUpperCase()}` : `ROLE: ${jobDisp.toUpperCase()}`,
    vi
      ? `Nhóm ${jobDisp} (${counts.total} người — ${ids.join(", ")}): ${counts.crim} Tội phạm • ${counts.inno} Vô tội • ${counts.unk} Chưa mở.`
      : `${jobDisp} group (${counts.total} suspects — ${ids.join(", ")}): ${counts.crim} Criminal • ${counts.inno} Innocent • ${counts.unk} Unrevealed.`,
    true
  );
}

/* ==========================================================================
   Translations
   ========================================================================== */
function applyStaticTranslations() {
  const vi = isVi();
  document.documentElement.lang = vi ? "vi" : "en";
  el("langViPill").classList.toggle("active", vi);
  el("langEnPill").classList.toggle("active", !vi);
  updateThemeButtonLabel();

  el("lblSubtitle").textContent = vi
    ? "Hồ sơ Thám tử Suy luận Logic Mệnh đề — Không Đoán Mò (CNF & Custom DPLL SAT)"
    : "Detective Dossier Propositional Logic — No-Guess CNF & Custom DPLL SAT Lab";
  el("lblStage").textContent = vi ? "Hồ sơ vụ án" : "Case File";
  el("txtUploadJson").textContent = vi ? "Tải JSON" : "Load JSON";
  el("txtGeneratePuzzle").textContent = vi ? "Tạo màn mới" : "Random Stage";
  el("btnGeneratePuzzle").title = vi
    ? "Sinh màn chơi ngẫu nhiên đạt chuẩn Không Đoán Mò"
    : "Synthesize a new verified no-guess puzzle";
  el("genSizeSelect").title = vi
    ? "Kích thước bàn cờ ngẫu nhiên"
    : "Random board size";
  el("txtShortcuts").textContent = vi ? "Phím tắt" : "Shortcuts";

  el("lblPodPlay").textContent = vi ? "Điều tra" : "Investigate";
  el("lblPodSolver").textContent = vi ? "Bộ giải DPLL" : "DPLL Solver";
  el("lblPodLab").textContent = vi ? "Phân tích AI" : "AI Lab";

  el("txtRestart").textContent = vi ? "Chơi lại" : "Restart";
  el("txtHint").textContent = vi ? "Gợi ý" : "Hint";
  el("txtClearNotes").textContent = vi ? "Xóa nháp" : "Clear Notes";
  el("txtStep").textContent = vi ? "Giải 1 bước" : "Step";
  el("txtAutoSolve").textContent = autoSolveTimer === null
    ? (vi ? "Tự động giải" : "Auto Solve")
    : (vi ? "Dừng" : "Stop");
  el("txtInspectCNF").innerHTML = vi ? "Soi CNF (KB<sub>t</sub>)" : "Inspect KB<sub>t</sub> CNF";
  el("txtCompareDPLL").textContent = vi ? "So sánh DPLL" : "Compare DPLL";
  el("txtUniqueness").textContent = vi ? "Kiểm tra Duy nhất" : "Check Uniqueness";
  el("btnClearHighlight").textContent = vi ? "Bỏ đánh dấu" : "Clear Highlight";

  // Shortcut strip
  el("scStep").textContent = vi ? "Giải 1 bước" : "Single Step";
  el("scHint").textContent = vi ? "Gợi ý MUS" : "MUS Hint";
  el("scRestart").textContent = vi ? "Chơi lại" : "Restart";
  el("scCnf").textContent = vi ? "Soi CNF" : "Inspect CNF";
  el("scBench").textContent = vi ? "So sánh DPLL" : "Compare DPLL";
  if (el("scMute")) el("scMute").textContent = vi ? "Bật / Tắt nhạc" : "Mute / Unmute";
  el("scTheme").textContent = vi ? "Sáng / Tối" : "Light / Dark";
  renderAudioControlUI();
  el("scLang").textContent = vi ? "VI / EN" : "VI / EN";
  el("scNote").textContent = vi ? "Ghi chú nháp" : "Pencil Note";
  el("scEsc").textContent = vi ? "Bỏ chọn / Đóng" : "Clear / Close";

  // Speed select
  const sp = el("speedSelect").options;
  sp[0].textContent = vi ? "Vừa (0.65s)" : "Normal (0.65s)";
  sp[1].textContent = vi ? "Chậm / Demo (1.1s)" : "Demo (1.1s)";
  sp[2].textContent = vi ? "Nhanh (0.22s)" : "Fast (0.22s)";
  sp[3].textContent = vi ? "Tức thì" : "Instant";

  // Legend & footer tip
  el("legInno").innerHTML = vi ? "Vô tội (¬C<sub>i</sub>)" : "Innocent (¬C<sub>i</sub>)";
  el("legCrim").innerHTML = vi ? "Tội phạm (C<sub>i</sub>)" : "Criminal (C<sub>i</sub>)";
  el("legHl1").textContent = vi ? "Vùng manh mối / Ô mục tiêu" : "Clue Region / Target";
  el("legHl2").textContent = vi ? "Vùng đối chiếu / Thẻ hỗ trợ" : "Compared / Supporting Clue";
  el("legNote").textContent = vi ? "Ghi chú nháp" : "Pencil Note";
  el("lblBoardTip").textContent = vi
    ? "💡 Bấm chữ cái Cột, số Hàng hoặc nhãn Nghề nghiệp để đếm nhanh • Chuột phải (hoặc nút ✎) trên thẻ úp để nháp • Bấm ✓ trên lời khai để làm mờ."
    : "💡 Click Column letters, Row numbers, or Profession chips for quick counts • Right-click (or ✎) facedown cards for notes • Click ✓ to dim used clues.";

  // Solved banner
  el("solvedTitle").textContent = vi
    ? "Phá án hoàn hảo — Không một lần đoán mò!"
    : "Case Closed — Every Suspect Proved Without Guessing!";
  el("btnNextStage").textContent = vi ? "Màn tiếp theo →" : "Next Case →";

  // Right inspector
  el("hdrConfig").textContent = vi
    ? "Cấu hình Mã hóa CNF & Bộ giải DPLL"
    : "CNF Encoder & DPLL Configuration";
  el("btnQuickCompare").textContent = vi ? "⚡ So sánh A/B" : "⚡ A/B Compare";
  el("lblEncMode").textContent = vi ? "Mã hóa lực lượng CNF" : "Cardinality CNF";
  el("selEncoding").options[0].textContent = vi
    ? "Tổ hợp trực tiếp (đếm: 0 biến phụ)"
    : "Direct Combinatorial (counting: 0 aux)";
  el("selEncoding").options[1].textContent = vi
    ? "Bộ đếm tuần tự Sinz (đếm: có biến phụ)"
    : "Sinz Sequential Counter (counting: aux)";
  // Parity (Tseitin) and connectivity clues allocate aux vars under BOTH modes
  el("selEncoding").title = vi
    ? "Chỉ đổi cách mã hóa ràng buộc đếm. Clue chẵn/lẻ và liên thông luôn dùng biến phụ."
    : "Only changes how counting constraints are encoded. Parity and connectivity clues always use aux vars.";

  el("lblHeurMode").textContent = vi ? "Chiến lược chọn biến DPLL" : "DPLL Branching";
  el("selHeuristic").options[0].textContent = vi
    ? "Thứ tự biến cố định"
    : "Fixed Variable Order";
  el("selHeuristic").options[1].textContent = vi
    ? "Jeroslow-Wang tất định"
    : "Jeroslow-Wang Deterministic";

  el("lblPLE").textContent = vi ? "Khử literal thuần (PLE)" : "Pure-Literal Elimination";
  el("lblPrune").textContent = vi
    ? "Cắt tỉa theo mô hình mẫu (Witness)"
    : "Witness-Guided Pruning";

  el("hdrCompare").textContent = vi
    ? "Đối chiếu Chiến lược DPLL Trực tiếp"
    : "Live DPLL Strategy Benchmark";
  el("btnCloseCompare").textContent = vi ? "Ẩn" : "Hide";

  el("hdrStats").innerHTML = vi
    ? "Kho Tri Thức Công Khai (KB<sub>t</sub>) &amp; DPLL"
    : "Public Knowledge Base (KB<sub>t</sub>) &amp; DPLL Stats";
  el("btnQuickCNF").textContent = vi ? "Xem mệnh đề" : "View Clauses";

  el("mlPrimary").textContent = vi ? "Biến sơ cấp" : "Primary Vars";
  el("mlAux").textContent = vi ? "Biến phụ" : "Auxiliary Vars";
  el("mlClauses").textContent = vi ? "Mệnh đề CNF" : "CNF Clauses";
  el("mlSat").textContent = vi ? "Lần gọi SAT" : "SAT Calls";
  el("mlProp").textContent = vi ? "Lan truyền" : "Propagations";
  el("mlDec").textContent = vi ? "Phân nhánh" : "Decisions";
  el("mlBt").textContent = vi ? "Quay lui" : "Backtracks";
  el("mlTime").textContent = vi ? "Thời gian DPLL" : "DPLL Runtime";

  el("hdrUniq").textContent = vi
    ? "Kiểm tra Tính Duy nhất Nghiệm"
    : "Complete Clue Set Uniqueness";
  el("btnCloseUniq").textContent = vi ? "Ẩn" : "Hide";
  el("hdrTrace").textContent = vi
    ? "Lịch sử Suy diễn & Nước đi"
    : "Deduction & Move History";
  el("lblTraceSub").textContent = vi
    ? "Bấm vào một bước để tô sáng lại bằng chứng trên bàn cờ"
    : "Click any step to highlight its proof context on the board";
  el("btnExportTraceJson").title = vi
    ? "Tải toàn bộ vết suy diễn (JSON)"
    : "Download full deduction trace (JSON)";
  el("btnExportTraceMd").title = vi
    ? "Tải toàn bộ vết suy diễn (Markdown)"
    : "Download full deduction trace (Markdown)";

  el("cnfModalTitle").innerHTML = vi
    ? "Soi Trực Tiếp Công Thức CNF Của Kho Tri Thức (KB<sub>t</sub>)"
    : "Live Knowledge Base (KB<sub>t</sub>) CNF Inspector";
  el("btnDownloadCNF").textContent = vi ? "Tải file .cnf" : "Download .cnf";
  el("btnCloseCNFModal").textContent = vi ? "Đóng" : "Close";
  el("tabBtnSym").textContent = vi
    ? "Mệnh đề Ký hiệu (Theo từng thẻ)"
    : "Symbolic Clauses (Grouped by Clue)";
  el("tabBtnVar").innerHTML = vi
    ? "Bảng Ánh xạ Biến (C<sub>i</sub> &amp; Biến phụ)"
    : "Variable Mapping (C<sub>i</sub> &amp; Aux)";
  el("tabBtnDimacs").textContent = vi ? "Chuẩn DIMACS .cnf" : "Standard DIMACS .cnf";

  populateCatalogSelect();
  renderTimerAndAccuracy();
  if (latestCompareData && !el("compareBox").hidden) {
    renderCompareChart(latestCompareData);
  }
  if (latestUniquenessData && !el("uniquenessBox").hidden) {
    renderUniquenessResult(latestUniquenessData);
  }
  if (isDefaultWelcomeBanner) {
    el("statusBadge").textContent = vi ? "SẴN SÀNG" : "READY";
    el("statusText").textContent = vi
      ? 'Chọn "Vô tội" hoặc "Tội phạm" khi đã đủ cơ sở logic, bấm vào thẻ đã mở / tiêu đề Hàng-Cột-Nghề để soi vùng, hoặc chuột phải thẻ úp để ghi chú nháp.'
      : 'Call "Innocent" or "Criminal" once logically proved, click revealed cards or Row/Column/Role headers for quick counts, or right-click facedown cards for notes.';
  }
  if (currentPayload) updateUI(currentPayload, true);
}

function populateCatalogSelect() {
  const select = el("puzzleSelect");
  const curVal = currentPayload ? currentPayload.state.puzzle_id : select.value;
  select.innerHTML = "";
  for (const p of catalogItems) {
    const opt = document.createElement("option");
    opt.value = p.puzzle_id;
    const t = formatPuzzleTitle(p.puzzle_id, p.title);
    const d = formatDifficulty(p.difficulty);
    opt.textContent = `${t} [${d}]`;
    if (p.puzzle_id === curVal) opt.selected = true;
    select.appendChild(opt);
  }
}

function setBanner(kind, badge, message, showClear = false) {
  isDefaultWelcomeBanner = false;
  const banner = el("statusBanner");
  banner.className = `status-banner status-${kind}`;
  el("statusBadge").textContent = badge;
  el("statusText").textContent = message;
  el("btnClearHighlight").hidden = !showClear;
}

function clearHighlightState() {
  activeHighlight = null;
  el("btnClearHighlight").hidden = true;
  if (currentPayload) {
    renderBoard(currentPayload.state, new Set());
    renderTraces(currentPayload.telemetry.traces);
  }
}

async function apiFetch(url, method = "GET", body = null) {
  const opts = { method, headers: {} };
  if (body !== null) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const resp = await fetch(url, opts);
  const data = await resp.json();
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data;
}

/* ==========================================================================
   Board & Suspect Dossier Card Rendering
   ========================================================================== */
function renderBoard(state, newlyFlippedSet = new Set()) {
  const wrapper = el("boardWrapper");
  const n = state.grid_size;
  wrapper.className = `board-wrapper board-size-${n}`;
  wrapper.style.gridTemplateColumns = `30px repeat(${n}, minmax(134px, 1fr))`;
  wrapper.innerHTML = "";

  const corner = document.createElement("div");
  wrapper.appendChild(corner);
  for (let c = 0; c < n; c++) {
    const colHdr = document.createElement("div");
    const isAxisSel = activeHighlight && activeHighlight.axisKey === `col:${c}`;
    colHdr.className = `coord-col-header${isAxisSel ? " axis-active" : ""}`;
    colHdr.textContent = String.fromCharCode(65 + c);
    colHdr.title = isVi()
      ? `Bấm để đếm nhanh Cột ${String.fromCharCode(65 + c)}`
      : `Click to summarize Column ${String.fromCharCode(65 + c)}`;
    colHdr.addEventListener("click", () => toggleAxisQuickFilter("col", c));
    wrapper.appendChild(colHdr);
  }

  for (let r = 1; r <= n; r++) {
    const rowHdr = document.createElement("div");
    const isAxisSel = activeHighlight && activeHighlight.axisKey === `row:${r}`;
    rowHdr.className = `coord-row-header${isAxisSel ? " axis-active" : ""}`;
    rowHdr.textContent = String(r);
    rowHdr.title = isVi()
      ? `Bấm để đếm nhanh Hàng ${r}`
      : `Click to summarize Row ${r}`;
    rowHdr.addEventListener("click", () => toggleAxisQuickFilter("row", r));
    wrapper.appendChild(rowHdr);

    const rowCells = state.cells.filter((cell) => cell.row === r);
    for (const cell of rowCells) {
      wrapper.appendChild(buildCardElement(cell, newlyFlippedSet.has(cell.cell_id)));
    }
  }
}

function getClueDisplayText(clueObj) {
  if (!clueObj) return isVi() ? "(Không có manh mối thêm)" : "(No additional clue)";
  if (isVi() && clueObj.text_vi) return clueObj.text_vi;
  return clueObj.text || "";
}

function getNoteLabel(noteVal) {
  const vi = isVi();
  if (noteVal === "innocent") return vi ? "? Vô tội" : "? Inno";
  if (noteVal === "criminal") return vi ? "? Tội phạm" : "? Crim";
  if (noteVal === "unsure") return vi ? "? Phân vân" : "? Maybe";
  return "✎";
}

function buildCardElement(cell, animateFlip = false) {
  const vi = isVi();
  const card = document.createElement("div");
  card.id = `card-${cell.cell_id}`;
  const classes = ["suspect-card"];

  if (cell.is_revealed) {
    classes.push(
      cell.status === "CRIMINAL" ? "revealed-criminal" : "revealed-innocent"
    );
    if (animateFlip) classes.push("flip-reveal");
  } else {
    classes.push("facedown");
  }

  if (activeHighlight) {
    if (activeHighlight.owner === cell.cell_id) classes.push("hl-owner");
    if (activeHighlight.hintTarget === cell.cell_id) classes.push("hl-hint-target");
    else if (activeHighlight.primary && activeHighlight.primary.has(cell.cell_id)) classes.push("hl-primary");
    else if (activeHighlight.secondary && activeHighlight.secondary.has(cell.cell_id)) classes.push("hl-secondary");
  }
  card.className = classes.join(" ");

  // Top row
  const top = document.createElement("div");
  top.className = "card-top";

  const coordChip = document.createElement("span");
  coordChip.className = "coord-chip";
  coordChip.textContent = cell.cell_id;

  if (cell.is_revealed) {
    const stamp = document.createElement("span");
    const isCrim = cell.status === "CRIMINAL";
    stamp.className = `stamp-badge ${isCrim ? "stamp-criminal" : "stamp-innocent"}`;
    stamp.textContent = `${isCrim ? "✕ " : "✓ "}${formatStatusWord(cell.status)}`;
    top.append(coordChip, stamp);
  } else {
    const rightWrap = document.createElement("div");
    rightWrap.className = "card-top-right";

    const curNote = pencilNotes.get(cell.cell_id) || null;
    const noteBtn = document.createElement("button");
    noteBtn.type = "button";
    noteBtn.className = `note-btn${curNote ? ` note-${curNote}` : ""}`;
    noteBtn.textContent = getNoteLabel(curNote);
    noteBtn.title = vi
      ? "Ghi chú nháp (Bấm hoặc Chuột phải để đổi: ? Vô tội → ? Tội phạm → ? Phân vân)"
      : "Scratchpad note (Click or Right-click to cycle)";
    noteBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      cyclePencilNote(cell.cell_id);
    });

    rightWrap.appendChild(noteBtn);
    top.append(coordChip, rightWrap);

    card.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      cyclePencilNote(cell.cell_id);
    });
  }

  // Portrait Identity
  const ident = document.createElement("div");
  ident.className = "card-identity";

  const rawJob = cell.profession || "Citizen";
  const normJob = rawJob.trim().toLowerCase();

  const portrait = document.createElement("div");
  portrait.className = "portrait-avatar";
  const imgEl = document.createElement("img");
  imgEl.className = "portrait-img";
  imgEl.src = getPortraitImageUrl(cell.name, rawJob);
  imgEl.alt = `${cell.name} (${formatProfession(rawJob)})`;
  imgEl.loading = "eager";
  imgEl.addEventListener("error", () => {
    portrait.innerHTML = getPortraitSvg(rawJob);
  });
  portrait.appendChild(imgEl);

  const nameDiv = document.createElement("div");
  nameDiv.className = "char-name";
  nameDiv.textContent = cell.name;

  const jobDiv = document.createElement("button");
  jobDiv.type = "button";
  const isJobActive = activeHighlight && activeHighlight.jobKey === normJob;
  jobDiv.className = `job-badge${isJobActive ? " job-active" : ""}`;
  jobDiv.title = vi
    ? `Bấm để lọc toàn bộ ${formatProfession(rawJob)} trên bàn cờ`
    : `Click to highlight all ${rawJob}s on the board`;
  jobDiv.innerHTML = `${getProfessionIcon(rawJob)}<span>${formatProfession(rawJob)}</span>`;
  jobDiv.addEventListener("click", (ev) => {
    ev.stopPropagation();
    toggleProfessionQuickFilter(rawJob);
  });

  ident.append(portrait, nameDiv, jobDiv);
  card.append(top, ident);

  // Bottom: Clue Box (with Dim toggle) OR Verdict Call Buttons
  if (cell.is_revealed) {
    const isDimmed = dimmedClues.has(cell.cell_id);
    const clueBox = document.createElement("div");
    clueBox.className = `clue-box${isDimmed ? " clue-dimmed" : ""}`;

    const txtSpan = document.createElement("span");
    txtSpan.className = "clue-text";
    txtSpan.textContent = getClueDisplayText(cell.clue);

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "clue-done-btn";
    doneBtn.textContent = "✓";
    doneBtn.title = vi
      ? "Đánh dấu đã khai thác xong manh mối này (làm mờ / khôi phục)"
      : "Mark clue as used (dim / restore)";
    doneBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleClueDimmed(cell.cell_id);
    });

    clueBox.append(txtSpan, doneBtn);
    card.appendChild(clueBox);
    card.addEventListener("click", () => toggleClueHighlight(cell.cell_id));
  } else {
    const actions = document.createElement("div");
    actions.className = "verdict-actions";

    const btnInno = document.createElement("button");
    btnInno.className = "btn-verdict btn-call-innocent";
    btnInno.textContent = vi ? "Vô tội" : "Innocent";
    btnInno.addEventListener("click", (ev) => {
      ev.stopPropagation();
      submitVerdict(cell.cell_id, "INNOCENT");
    });

    const btnCrim = document.createElement("button");
    btnCrim.className = "btn-verdict btn-call-criminal";
    btnCrim.textContent = vi ? "Tội phạm" : "Criminal";
    btnCrim.addEventListener("click", (ev) => {
      ev.stopPropagation();
      submitVerdict(cell.cell_id, "CRIMINAL");
    });

    actions.append(btnInno, btnCrim);
    card.appendChild(actions);
  }

  return card;
}

/* ==========================================================================
   Main UI State Sync
   ========================================================================== */
function updateUI(payload, resetFlipHistory = false) {
  currentPayload = payload;
  const st = payload.state;
  const vi = isVi();

  const currentRev = new Set(
    st.cells.filter((c) => c.is_revealed).map((c) => c.cell_id)
  );
  const newlyFlipped = new Set();

  if (resetFlipHistory || lastPuzzleId !== st.puzzle_id) {
    lastPuzzleId = st.puzzle_id;
  } else {
    for (const cid of currentRev) {
      if (!previouslyRevealed.has(cid)) {
        newlyFlipped.add(cid);
        pencilNotes.delete(cid);
      }
    }
  }
  previouslyRevealed = currentRev;
  updateScratchpadButton();

  el("puzzleTitle").textContent = formatPuzzleTitle(st.puzzle_id, st.title);
  el("puzzleDesc").textContent = formatPuzzleDesc(st.puzzle_id, payload.description);

  const pct = st.total_cells > 0 ? Math.round((st.revealed_count / st.total_cells) * 100) : 0;
  el("progressLabel").textContent = vi
    ? `${st.revealed_count} / ${st.total_cells} Đã phá án`
    : `${st.revealed_count} / ${st.total_cells} Proved`;
  el("progressPct").textContent = `${pct}%`;
  el("progressFill").style.width = `${pct}%`;
  el("difficultyBadge").textContent = `${st.grid_size}×${st.grid_size} • ${formatDifficulty(payload.difficulty)}`;

  // Solved celebration card
  if (st.is_solved) {
    if (elapsedFrozenSec === null) {
      elapsedFrozenSec = Math.max(0, Math.floor((Date.now() - caseStartMs) / 1000));
    }
    el("solvedBanner").hidden = false;
    el("solvedStatsLine").textContent = vi
      ? `Thời gian: ${formatClock(elapsedFrozenSec)} • ${payload.telemetry.traces.length} bước suy diễn • ${payload.telemetry.total_sat_calls} lần gọi SAT (${payload.telemetry.stats.runtime_ms.toFixed(2)} ms).`
      : `Time: ${formatClock(elapsedFrozenSec)} • ${payload.telemetry.traces.length} deduction steps • ${payload.telemetry.total_sat_calls} SAT calls (${payload.telemetry.stats.runtime_ms.toFixed(2)} ms).`;
    el("solvedBanner").querySelector(".solved-seal").textContent = vi ? "HỒ SƠ ĐÃ KHÉP" : "CASE CLOSED";
  } else {
    el("solvedBanner").hidden = true;
  }
  renderTimerAndAccuracy();

  el("selEncoding").value = payload.solver_settings.encoding_mode;
  el("selHeuristic").value = payload.solver_settings.heuristic;
  el("chkPureLiteral").checked = payload.solver_settings.use_pure_literal;
  el("chkWitnessPruning").checked = payload.solver_settings.use_witness_pruning;

  const kb = payload.kb_metrics;
  const stats = payload.telemetry.stats;
  el("mPrimaryVars").textContent = kb.num_primary_vars;
  el("mAuxVars").textContent = kb.num_aux_vars;
  el("mClauses").textContent = kb.num_clauses;
  el("mSatCalls").textContent = payload.telemetry.total_sat_calls;
  el("mPropagations").textContent = stats.propagations;
  el("mDecisions").textContent = stats.decisions;
  el("mBacktracks").textContent = stats.backtracks;
  el("mRuntime").textContent = `${stats.runtime_ms.toFixed(2)} ms`;

  renderBoard(st, newlyFlipped);
  renderTraces(payload.telemetry.traces);
}

/* ==========================================================================
   Interactive Click-to-Replay Deduction Trace
   ========================================================================== */
function replayTraceHighlight(tr) {
  if (!currentPayload) return;
  const vi = isVi();
  if (activeHighlight && activeHighlight.traceStep === tr.step_number) {
    clearHighlightState();
    return;
  }

  // Map clue_id -> owner_cell from current public state
  const cellByClueId = {};
  for (const c of currentPayload.state.cells) {
    if (c.is_revealed && c.clue && c.clue.clue_id) {
      cellByClueId[c.clue.clue_id] = c.cell_id;
    }
  }
  const supportCells = new Set();
  for (const cidKey of tr.active_clue_ids || []) {
    if (cellByClueId[cidKey] && cellByClueId[cidKey] !== tr.chosen_cell) {
      supportCells.add(cellByClueId[cidKey]);
    } else if (cidKey.startsWith("clue_")) {
      const guessCell = cidKey.replace("clue_", "");
      if (guessCell !== tr.chosen_cell) supportCells.add(guessCell);
    }
  }

  activeHighlight = {
    owner: tr.chosen_cell || null,
    primary: tr.chosen_cell ? new Set([tr.chosen_cell]) : new Set(),
    secondary: supportCells,
    hintTarget: tr.chosen_cell || null,
    axisKey: null,
    jobKey: null,
    traceStep: tr.step_number,
  };

  renderBoard(currentPayload.state, new Set());
  renderTraces(currentPayload.telemetry.traces);

  if (tr.chosen_cell) {
    setBanner(
      "info",
      vi ? `XEM BƯỚC #${tr.step_number}` : `REPLAY STEP #${tr.step_number}`,
      vi
        ? `Bước #${tr.step_number}: Chứng minh ${tr.chosen_character.replace("[Manual]", "[Tự chọn]")} (${tr.chosen_cell}) = ${formatStatusWord(tr.verdict)} từ ${supportCells.size} thẻ manh mối đang mở (${tr.sat_queries_count} truy vấn SAT).`
        : `Step #${tr.step_number}: Proved ${tr.chosen_character} (${tr.chosen_cell}) = ${tr.verdict} from ${supportCells.size} active clue card(s) (${tr.sat_queries_count} SAT queries).`,
      true
    );
  }
}

function renderTraces(traces) {
  const list = el("traceList");
  const vi = isVi();
  el("btnExportTraceJson").disabled = !traces.length;
  el("btnExportTraceMd").disabled = !traces.length;
  el("traceCountBadge").textContent = vi
    ? `${traces.length} bước`
    : `${traces.length} step${traces.length === 1 ? "" : "s"}`;

  if (!traces.length) {
    list.innerHTML = vi
      ? '<p class="empty-trace">Chưa có bước suy diễn nào. Hãy tự kết luận một nghi phạm hoặc bấm <strong>Giải 1 bước</strong> / <strong>Tự động giải</strong> để xem truy vấn SAT.</p>'
      : '<p class="empty-trace">No proved moves recorded yet. Submit a valid verdict manually, or click <strong>Step</strong> / <strong>Auto Solve</strong> to trace SAT refutation queries.</p>';
    return;
  }

  const clueViByCell = {};
  if (currentPayload && currentPayload.state) {
    for (const c of currentPayload.state.cells) {
      if (c.is_revealed && c.clue) {
        clueViByCell[c.cell_id] = getClueDisplayText(c.clue);
      }
    }
  }

  list.innerHTML = "";
  for (let i = traces.length - 1; i >= 0; i--) {
    const tr = traces[i];
    const div = document.createElement("div");
    const isSelected = activeHighlight && activeHighlight.traceStep === tr.step_number;
    div.className = `trace-item${isSelected ? " active-trace" : ""}`;

    let verdictBadge = "";
    if (tr.chosen_cell && tr.verdict) {
      const cls = tr.verdict === "CRIMINAL" ? "pill-criminal" : "pill-innocent";
      const dispChar = vi
        ? tr.chosen_character.replace("[Manual]", "[Tự chọn]")
        : tr.chosen_character;
      verdictBadge = `<span class="status-pill ${cls}">${dispChar} (${tr.chosen_cell}) → ${formatStatusWord(tr.verdict)}</span>`;
    } else {
      verdictBadge = `<span class="status-pill pill-unknown">${tr.terminal_state}</span>`;
    }

    const rowsHtml = tr.sat_queries
      .map(
        (q) => `
      <tr>
        <td><code>${q.query_label}</code></td>
        <td class="${q.result === "UNSAT" ? "q-unsat" : "q-sat"}">${q.result}</td>
        <td>${q.stats.propagations}p / ${q.stats.decisions}d / ${q.stats.backtracks}b</td>
      </tr>`
      )
      .join("");

    const dispClue =
      tr.chosen_cell && clueViByCell[tr.chosen_cell]
        ? clueViByCell[tr.chosen_cell]
        : tr.newly_revealed_clue_text;

    div.innerHTML = `
      <div class="trace-top">
        <span>${vi ? "Bước" : "Step"} #${tr.step_number}</span>
        ${verdictBadge}
      </div>
      <div class="trace-meta">
        KB<sub>${tr.step_number}</sub>: ${tr.num_primary_vars} ${vi ? "sơ cấp" : "primary"} + ${tr.num_aux_vars} ${vi ? "biến phụ" : "aux"},
        ${tr.num_clauses} ${vi ? "mệnh đề" : "clauses"} • ${tr.sat_queries_count} ${vi ? "lần gọi SAT" : "SAT calls"}
      </div>
      ${
        dispClue
          ? `<div class="trace-new-clue"><strong>${vi ? "Manh mối mở ra" : "Revealed"} (${tr.newly_revealed_clue_id}):</strong> ${dispClue}</div>`
          : ""
      }
      <details>
        <summary>${vi ? `Xem ${tr.sat_queries_count} truy vấn phản chứng SAT` : `Inspect ${tr.sat_queries_count} SAT Refutation Queries`}</summary>
        <table class="sat-query-table">
          <thead><tr><th>${vi ? "Truy vấn" : "Query"}</th><th>${vi ? "Kết quả" : "Outcome"}</th><th>DPLL</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </details>
    `;

    div.addEventListener("click", (ev) => {
      if (ev.target.closest("details")) return;
      replayTraceHighlight(tr);
    });
    list.appendChild(div);
  }
}

/* ==========================================================================
   Live A/B Solver Comparison Widget
   ========================================================================== */
async function runCompareDPLL() {
  stopAutoSolve();
  const vi = isVi();
  const box = el("compareBox");
  const content = el("compareContent");
  box.hidden = false;
  content.innerHTML = `<p class="empty-trace">${vi ? "Đang chạy đối chiếu 3 cấu hình DPLL độc lập trên màn này..." : "Running isolated 3-way DPLL benchmark on this stage..."}</p>`;

  try {
    const data = await apiFetch("/api/compare", "POST");
    latestCompareData = data.comparison;
    renderCompareChart(latestCompareData);
    setBanner(
      "info",
      vi ? "SO SÁNH DPLL" : "DPLL BENCHMARK",
      vi
        ? `Đã hoàn tất đối chiếu Fixed Order vs. Jeroslow-Wang vs. Witness Pruning trên màn ${formatPuzzleTitle(latestCompareData.puzzle_id, latestCompareData.title)}!`
        : `Completed live DPLL comparison on ${latestCompareData.title}!`
    );
  } catch (err) {
    content.innerHTML = `<div class="uniq-warn">${err.message}</div>`;
  }
}

function renderCompareChart(cmp) {
  const vi = isVi();
  const content = el("compareContent");
  const runs = cmp.runs || [];
  if (!runs.length) return;

  const fixed = runs.find((r) => r.id === "fixed_order") || runs[0];
  const jw = runs.find((r) => r.id === "jeroslow_wang") || runs[1] || runs[0];
  const pruned = runs.find((r) => r.id === "jw_pruned") || runs[2] || runs[0];

  function pctSaved(baseVal, newVal) {
    if (baseVal <= 0 || newVal >= baseVal) return "";
    const pct = Math.round(((baseVal - newVal) / baseVal) * 100);
    return pct > 0 ? `−${pct}%` : "";
  }

  function buildMetricBlock(titleVi, titleEn, key, suffix = "", savingText = "") {
    const maxVal = Math.max(1, ...runs.map((r) => Number(r[key]) || 0));
    const rows = runs
      .map((r) => {
        const val = Number(r[key]) || 0;
        const widthPct = val === 0 ? 2 : Math.max(5, Math.round((val / maxVal) * 100));
        const fillCls =
          r.id === "fixed_order"
            ? "cmp-fill-fixed"
            : r.id === "jeroslow_wang"
            ? "cmp-fill-jw"
            : "cmp-fill-pruned";
        const lbl = vi ? r.label_vi : r.label_en;
        return `
          <div class="cmp-row">
            <span class="cmp-lbl" title="${lbl}">${lbl}</span>
            <div class="cmp-track"><div class="cmp-fill ${fillCls}" style="width:${widthPct}%"></div></div>
            <span class="cmp-val">${val}${suffix}</span>
          </div>`;
      })
      .join("");

    return `
      <div class="cmp-section-title">
        <span>${vi ? titleVi : titleEn}</span>
        ${savingText ? `<span class="cmp-saving-pill">${savingText}</span>` : ""}
      </div>
      <div class="cmp-bar-group">${rows}</div>`;
  }

  const btSave = pctSaved(fixed.backtracks, jw.backtracks);
  const satSave = pctSaved(fixed.sat_calls, pruned.sat_calls);
  const decSave = pctSaved(fixed.decisions, pruned.decisions);

  const encCmp = cmp.kb_encoding_compare;
  const encHtml = encCmp
    ? `<div class="cmp-enc-foot">
        <strong>${vi ? `So sánh mã hóa CNF tại KB_${encCmp.step_number}` : `CNF Encoding Size at KB_${encCmp.step_number}`}:</strong><br/>
        • ${vi ? "Tổ hợp trực tiếp" : "Combinatorial"}: <b>${encCmp.combinatorial.clauses}</b> ${vi ? "mệnh đề" : "clauses"}, <b>${encCmp.combinatorial.aux_vars}</b> ${vi ? "biến phụ" : "aux vars"}<br/>
        • ${vi ? "Bộ đếm tuần tự Sinz" : "Sinz Sequential"}: <b>${encCmp.sequential.clauses}</b> ${vi ? "mệnh đề" : "clauses"}, <b>${encCmp.sequential.aux_vars}</b> ${vi ? "biến phụ" : "aux vars"}
      </div>`
    : "";

  content.innerHTML =
    buildMetricBlock(
      "Số lần Quay lui DPLL (Backtracks)",
      "DPLL Backtracks",
      "backtracks",
      "",
      btSave ? (vi ? `JW giảm ${btSave}` : `JW ${btSave}`) : ""
    ) +
    buildMetricBlock(
      "Tổng lần gọi SAT (SAT Calls)",
      "Total SAT Calls",
      "sat_calls",
      "",
      satSave ? (vi ? `Witness giảm ${satSave}` : `Pruned ${satSave}`) : ""
    ) +
    buildMetricBlock(
      "Số lần Phân nhánh (Decisions)",
      "Branching Decisions",
      "decisions",
      "",
      decSave ? (vi ? `Giảm ${decSave}` : `${decSave}`) : ""
    ) +
    buildMetricBlock(
      "Thời gian giải toàn màn (ms)",
      "Full Solve Runtime (ms)",
      "runtime_ms",
      "ms",
      ""
    ) +
    encHtml;
}

/* ==========================================================================
   Live CNF Modal & Gameplay Actions
   ========================================================================== */
async function openCNFModal() {
  stopAutoSolve();
  const vi = isVi();
  try {
    const data = await apiFetch("/api/cnf");
    const cnf = data.cnf;
    latestCNFData = cnf;

    el("cnfModalSubtitle").textContent = vi
      ? `Màn: ${cnf.puzzle_id} • Bước t = ${cnf.step_number} • Chế độ: ${cnf.encoding_mode} • ${cnf.num_primary_vars} Biến sơ cấp + ${cnf.num_aux_vars} Biến phụ • ${cnf.num_clauses} Mệnh đề`
      : `Puzzle: ${cnf.puzzle_id} • Step t = ${cnf.step_number} • Mode: ${cnf.encoding_mode} • ${cnf.num_primary_vars} Primary + ${cnf.num_aux_vars} Aux Vars • ${cnf.num_clauses} Total Clauses`;

    const symPane = el("cnfTabSymbolic");
    let symHtml = "";

    if (cnf.verdict_unit_clauses.length) {
      const unitChips = cnf.verdict_unit_clauses
        .map(
          (u) =>
            `<span class="clause-chip" title="${u.name} (${u.cell_id}) = ${u.status}">${u.symbolic}</span>`
        )
        .join("");
      symHtml += `
        <div class="cnf-group-box">
          <div class="cnf-group-header">
            <strong>${vi ? `Mệnh đề đơn cho các ô đã chứng minh (${cnf.verdict_unit_clauses.length})` : `Proved Verdict Unit Clauses (${cnf.verdict_unit_clauses.length})`}</strong>
            <span class="count-pill">Unit Clauses</span>
          </div>
          <div class="clause-list">${unitChips}</div>
        </div>`;
    }

    for (const grp of cnf.clue_groups) {
      const chips = grp.symbolic_clauses.length
        ? grp.symbolic_clauses.map((c) => `<span class="clause-chip">${c}</span>`).join("")
        : `<span class="clause-chip">⊤ (${vi ? "0 mệnh đề — luôn đúng" : "0 clauses — tautological"})</span>`;
      const dispText = vi && grp.text_vi ? grp.text_vi : grp.text;
      symHtml += `
        <div class="cnf-group-box">
          <div class="cnf-group-header">
            <span><strong>${grp.owner_name} (${grp.owner_cell})</strong> — "${dispText}"</span>
            <span class="count-pill">${grp.clue_type} • ${grp.clause_count} ${vi ? "mệnh đề" : "clause(s)"}</span>
          </div>
          <div class="clause-list">${chips}</div>
        </div>`;
    }
    symPane.innerHTML = symHtml || `<p>${vi ? "Chưa có mệnh đề nào." : "Knowledge base has 0 active clauses."}</p>`;

    const varPane = el("cnfTabVariables");
    const primRows = cnf.primary_variables
      .map(
        (v) =>
          `<tr><td><code>${v.var_id}</code></td><td><code>${v.symbol}</code></td><td>${v.name} (${v.cell_id})</td><td>${formatProfession(v.profession)}</td></tr>`
      )
      .join("");
    const auxRows = cnf.auxiliary_variables.length
      ? cnf.auxiliary_variables
          .map(
            (a) =>
              `<tr><td><code>${a.var_id}</code></td><td><code>${a.symbol}</code></td><td colspan="2">${vi ? "Biến phụ mã hóa (tách riêng hoàn toàn khỏi C_i)" : "Encoding Auxiliary Variable (kept strictly separate from C_i)"}</td></tr>`
          )
          .join("")
      : `<tr><td colspan="4" style="color:#64748b">${vi ? "Không có biến phụ nào trong KB_t hiện tại." : "0 auxiliary variables allocated in current KB_t."}</td></tr>`;

    varPane.innerHTML = `
      <h4 style="margin-bottom:6px">${vi ? `Biến Mệnh đề Sơ cấp C<sub>1</sub>..C<sub>${cnf.num_primary_vars}</sub>` : `Primary Propositional Variables C<sub>1</sub>..C<sub>${cnf.num_primary_vars}</sub>`}</h4>
      <table class="var-table">
        <thead><tr><th>DIMACS ID</th><th>${vi ? "Ký hiệu" : "Symbol"}</th><th>${vi ? "Nhân vật" : "Character"}</th><th>${vi ? "Nghề nghiệp" : "Profession"}</th></tr></thead>
        <tbody>${primRows}</tbody>
      </table>
      <h4 style="margin:10px 0 6px">${vi ? `Biến Phụ Mã hóa (${cnf.num_aux_vars})` : `Auxiliary Encoding Variables (${cnf.num_aux_vars})`}</h4>
      <table class="var-table">
        <thead><tr><th>DIMACS ID</th><th>${vi ? "Ký hiệu" : "Symbol"}</th><th colspan="2">${vi ? "Vai trò" : "Role"}</th></tr></thead>
        <tbody>${auxRows}</tbody>
      </table>`;

    el("cnfDimacsPre").textContent = cnf.dimacs_text;
    el("cnfModalBackdrop").hidden = false;
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  }
}

function triggerFileDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadCurrentCNF() {
  if (!latestCNFData) return;
  triggerFileDownload(
    `${latestCNFData.puzzle_id}_step${latestCNFData.step_number}.cnf`,
    latestCNFData.dimacs_text,
    "text/plain;charset=utf-8"
  );
}

function exportTraceJson() {
  if (!currentPayload || !currentPayload.telemetry || !currentPayload.telemetry.traces.length) return;
  const st = currentPayload.state;
  const exportObj = {
    puzzle_id: st.puzzle_id,
    title: st.title,
    grid_size: st.grid_size,
    is_solved: st.is_solved,
    exported_at: new Date().toISOString(),
    solver_settings: currentPayload.solver_settings,
    kb_metrics: currentPayload.kb_metrics,
    telemetry: currentPayload.telemetry,
  };
  triggerFileDownload(
    `${st.puzzle_id}_trace.json`,
    JSON.stringify(exportObj, null, 2),
    "application/json;charset=utf-8"
  );
}

function exportTraceMarkdown() {
  if (!currentPayload || !currentPayload.telemetry || !currentPayload.telemetry.traces.length) return;
  const st = currentPayload.state;
  const cfg = currentPayload.solver_settings;
  const stats = currentPayload.telemetry.stats;
  const traces = currentPayload.telemetry.traces;

  const lines = [
    `# Deduction Trace — ${st.title} (\`${st.puzzle_id}\`)`,
    "",
    `- **Grid Size:** ${st.grid_size}×${st.grid_size}`,
    `- **Solved:** ${st.is_solved}`,
    `- **Solver Config:** encoding=\`${cfg.encoding_mode}\`, heuristic=\`${cfg.heuristic}\`, pure_literal=\`${cfg.use_pure_literal}\`, witness_pruning=\`${cfg.use_witness_pruning}\``,
    `- **Total Steps:** ${traces.length} | **Total SAT Calls:** ${currentPayload.telemetry.total_sat_calls}`,
    `- **DPLL Counters:** ${stats.decisions} decisions, ${stats.propagations} propagations, ${stats.backtracks} backtracks, ${stats.runtime_ms.toFixed(2)} ms`,
    "",
  ];

  for (const tr of traces) {
    const verdictStr = tr.chosen_cell
      ? `${tr.chosen_character} (${tr.chosen_cell}) -> **${tr.verdict}**`
      : `Terminal: **${tr.terminal_state}**`;
    lines.push(`## Step #${tr.step_number}: ${verdictStr}`);
    lines.push("");
    lines.push(
      `- **KB_${tr.step_number}:** ${tr.num_primary_vars} primary + ${tr.num_aux_vars} aux vars, ${tr.num_clauses} clauses | **SAT calls:** ${tr.sat_queries_count}`
    );
    lines.push(`- **Active Clues (${tr.active_clue_ids.length}):** ${tr.active_clue_ids.join(", ") || "None"}`);
    if (tr.newly_revealed_clue_text) {
      lines.push(`- **Newly Revealed (${tr.newly_revealed_clue_id}):** ${tr.newly_revealed_clue_text}`);
    }
    if (tr.sat_queries && tr.sat_queries.length) {
      lines.push("");
      lines.push("| Query | Outcome | Propagations | Decisions | Backtracks |");
      lines.push("| :--- | :---: | :---: | :---: | :---: |");
      for (const q of tr.sat_queries) {
        lines.push(
          `| \`${q.query_label}\` | ${q.result} | ${q.stats.propagations} | ${q.stats.decisions} | ${q.stats.backtracks} |`
        );
      }
    }
    lines.push("");
  }

  triggerFileDownload(
    `${st.puzzle_id}_trace.md`,
    lines.join("\n"),
    "text/markdown;charset=utf-8"
  );
}

async function submitVerdict(cellId, verdict) {
  if (isActionPending) return;
  stopAutoSolve();
  isActionPending = true;
  const vi = isVi();
  try {
    const data = await apiFetch("/api/verdict", "POST", { cell_id: cellId, verdict });
    const sub = data.submission;
    activeHighlight = null;

    if (sub.status_code === "ACCEPTED") {
      manualCorrectMoves++;
      playGameSfx(data.state.is_solved ? "solve" : "accept");
    } else if (sub.status_code === "NOT_PROVABLE" || sub.status_code === "CONTRADICTED") {
      manualMistakeMoves++;
      playGameSfx("reject");
    } else {
      playGameSfx("reject");
    }
    updateUI(data);

    if (sub.status_code === "ACCEPTED") {
      if (data.state.is_solved) {
        setBanner(
          "accepted",
          "SOLVED",
          vi
            ? `HOÀN THÀNH XUẤT SẮC! Đã chứng minh toàn bộ ${data.state.total_cells} nhân vật mà không cần đoán mò!`
            : `Puzzle Solved! All ${data.state.total_cells} characters proved without guessing.`
        );
      } else {
        const newClueTxt = sub.revealed_clue ? getClueDisplayText(sub.revealed_clue) : "";
        setBanner(
          "accepted",
          "ACCEPTED",
          vi
            ? `CHÍNH XÁC: ${sub.character_name} (${sub.cell_id}) được chứng minh là ${formatStatusWord(sub.accepted_status)}!` +
                (newClueTxt ? ` Manh mối mới: "${newClueTxt}"` : "")
            : sub.message
        );
      }
    } else if (sub.status_code === "NOT_PROVABLE") {
      setBanner(
        "not-provable",
        "NOT_PROVABLE",
        vi
          ? `CHƯA ĐỦ CƠ SỞ (NOT_PROVABLE): Từ các manh mối đang mở, chưa thể chứng minh chắc chắn ${sub.character_name} (${sub.cell_id}) là Vô tội hay Tội phạm. Không được đoán mò!`
          : sub.message
      );
      shakeCard(cellId);
    } else if (sub.status_code === "CONTRADICTED") {
      setBanner(
        "contradicted",
        "CONTRADICTED",
        vi
          ? `MÂU THUẪN LOGIC (CONTRADICTED): Các manh mối hiện tại chứng minh kết quả NGƯỢC LẠI cho ${sub.character_name} (${sub.cell_id})!`
          : sub.message
      );
      shakeCard(cellId);
    } else if (sub.status_code === "INCONSISTENT_KB") {
      setBanner(
        "contradicted",
        "INCONSISTENT",
        vi
          ? `MÂU THUẪN KHO TRI THỨC (UNSAT): Các manh mối đang mở trên bàn cờ tự xung đột logic với nhau nên không tồn tại nghiệm hợp lệ!`
          : sub.message
      );
      shakeCard(cellId);
    } else {
      setBanner("not-provable", sub.status_code, sub.message);
      shakeCard(cellId);
    }
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  } finally {
    isActionPending = false;
  }
}

function shakeCard(cellId) {
  const cardEl = el(`card-${cellId}`);
  if (!cardEl) return;
  cardEl.classList.remove("shake");
  void cardEl.offsetWidth;
  cardEl.classList.add("shake");
}

async function toggleClueHighlight(cellId) {
  const vi = isVi();
  if (activeHighlight && activeHighlight.owner === cellId && !activeHighlight.hintTarget && !activeHighlight.traceStep) {
    clearHighlightState();
    setBanner("info", vi ? "SẴN SÀNG" : "READY", vi ? "Đã tắt đánh dấu vùng manh mối." : "Clue highlight cleared.");
    return;
  }
  try {
    const data = await apiFetch(`/api/highlight/${cellId}`);
    const hl = data.highlight;
    activeHighlight = {
      owner: cellId,
      primary: new Set(hl.primary || []),
      secondary: new Set(hl.secondary || []),
      hintTarget: null,
      axisKey: null,
      jobKey: null,
      traceStep: null,
    };
    renderBoard(currentPayload.state, new Set());
    renderTraces(currentPayload.telemetry.traces);
    const totalHl = activeHighlight.primary.size + activeHighlight.secondary.size;
    const rawClueTxt = vi && hl.text_vi ? hl.text_vi : hl.text;
    const clueTxt = rawClueTxt || (vi ? "(Không có manh mối thêm)" : "(No additional clue)");
    setBanner(
      "info",
      vi ? `MANH MỐI ${cellId}` : `CLUE ${cellId}`,
      vi
        ? `"${clueTxt}" — Đang tô sáng ${totalHl} ô liên quan.`
        : `"${clueTxt}" — Highlighting ${totalHl} referenced cell(s).`,
      true
    );
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  }
}

async function requestHint() {
  stopAutoSolve();
  const vi = isVi();
  try {
    const data = await apiFetch("/api/hint", "POST");
    const h = data.hint;
    if (!h.available) {
      let msg = h.message;
      if (vi) {
        if (h.terminal_state === "SOLVED") msg = "Bàn cờ đã được giải hoàn tất!";
        else if (h.terminal_state === "INCONSISTENT") msg = "Kho tri thức hiện tại đang mâu thuẫn (UNSAT)!";
        else msg = "Hiện không có nghi phạm nào đủ dữ kiện để chứng minh chắc chắn từ các thẻ đang mở.";
      }
      setBanner("not-provable", h.terminal_state, msg);
      return;
    }
    activeHighlight = {
      owner: null,
      primary: new Set(h.relevant_clue_cells || []),
      secondary: new Set(h.supporting_verdict_cells || []),
      hintTarget: h.target_cell,
      axisKey: null,
      jobKey: null,
      traceStep: null,
    };
    playGameSfx("hint");
    renderBoard(currentPayload.state, new Set());

    let msg = h.message;
    if (vi) {
      const srcCells = (h.relevant_clue_cells || []).join(", ");
      msg = srcCells
        ? `Gợi ý MUS: Bạn có thể suy luận chắc chắn thân phận của ${h.target_name} (${h.target_cell}) tiếp theo dựa vào manh mối tối tiểu ở ô ${srcCells}!`
        : `Gợi ý: Ô ${h.target_name} (${h.target_cell}) đã đủ dữ kiện để chứng minh tiếp theo!`;
    }
    setBanner("hint", vi ? "GỢI Ý" : "HINT", msg, true);
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  }
}

async function runSingleStep() {
  if (isActionPending) return false;
  isActionPending = true;
  const vi = isVi();
  try {
    if (currentPayload && currentPayload.state && currentPayload.state.is_solved) {
      setBanner(
        "accepted",
        "SOLVED",
        vi
          ? "Hồ sơ vụ án này đã được giải hoàn tất!"
          : "This case file is already completely solved!"
      );
      return false;
    }
    const data = await apiFetch("/api/step", "POST");
    const tr = data.step_trace;

    if (tr.chosen_cell) {
      playGameSfx(tr.terminal_state === "SOLVED" ? "solve" : "accept");
      activeHighlight = {
        owner: tr.chosen_cell,
        primary: new Set([tr.chosen_cell]),
        secondary: new Set(),
        hintTarget: null,
        axisKey: null,
        jobKey: null,
        traceStep: null,
      };
      updateUI(data);
      if (tr.terminal_state === "SOLVED") {
        setBanner(
          "accepted",
          "SOLVED",
          vi
            ? `Bước #${tr.step_number}: Chứng minh ${tr.chosen_character} (${tr.chosen_cell}) = ${formatStatusWord(tr.verdict)}. Đã giải xong toàn bộ bàn cờ!`
            : `Step #${tr.step_number}: Proved ${tr.chosen_character} (${tr.chosen_cell}) = ${tr.verdict}. Puzzle completely solved!`
        );
        stopAutoSolve();
      } else {
        setBanner(
          "accepted",
          vi ? `BƯỚC #${tr.step_number}` : `STEP #${tr.step_number}`,
          vi
            ? `Đã chứng minh ${tr.chosen_character} (${tr.chosen_cell}) = ${formatStatusWord(tr.verdict)} (${tr.sat_queries_count} lần gọi SAT).`
            : `Proved ${tr.chosen_character} (${tr.chosen_cell}) = ${tr.verdict} (${tr.sat_queries_count} SAT calls).`,
          true
        );
      }
      return true;
    } else {
      updateUI(data);
      setBanner(
        tr.terminal_state === "INCONSISTENT" ? "contradicted" : "not-provable",
        tr.terminal_state,
        tr.terminal_state === "INCONSISTENT"
          ? vi
            ? "Kho tri thức KB_t mâu thuẫn (UNSAT — các manh mối xung đột nhau)!"
            : "Knowledge base KB_t is UNSAT (inconsistent clues)!"
          : vi
            ? "Không còn ô nào có thể chứng minh chắc chắn (STUCK). Tác tử dừng lại, tuyệt đối không đoán mò!"
            : "No unresolved character is logically forced (UNKNOWN). Agent refuses to guess."
      );
      stopAutoSolve();
      return false;
    }
  } catch (err) {
    stopAutoSolve();
    setBanner("contradicted", "ERROR", err.message);
    return false;
  } finally {
    isActionPending = false;
  }
}

function stopAutoSolve() {
  if (autoSolveTimer !== null) {
    clearTimeout(autoSolveTimer);
    autoSolveTimer = null;
  }
  const btn = el("btnAutoSolve");
  el("txtAutoSolve").textContent = isVi() ? "Tự động giải" : "Auto Solve";
  btn.className = "btn btn-accent";
}

async function toggleAutoSolve() {
  const vi = isVi();
  if (autoSolveTimer !== null) {
    stopAutoSolve();
    setBanner("info", vi ? "TẠM DỪNG" : "PAUSED", vi ? "Đã tạm dừng giải tự động." : "Auto Solve paused.");
    return;
  }

  const delayMs = parseInt(el("speedSelect").value, 10);
  if (delayMs === 0) {
    try {
      const data = await apiFetch("/api/auto_solve", "POST");
      activeHighlight = null;
      updateUI(data);
      const rep = data.report;
      if (rep.terminal_state === "SOLVED") {
        setBanner(
          "accepted",
          "SOLVED",
          vi
            ? `Đã giải xong sau ${rep.deduction_steps} bước (${rep.reveal_waves} đợt mở thẻ, ${rep.total_sat_calls} lần gọi SAT, ${rep.wall_runtime_ms.toFixed(2)} ms).`
            : `Solved in ${rep.deduction_steps} steps (${rep.reveal_waves} waves, ${rep.total_sat_calls} SAT calls, ${rep.wall_runtime_ms.toFixed(2)} ms).`
        );
      } else {
        setBanner(
          rep.terminal_state === "INCONSISTENT" ? "contradicted" : "not-provable",
          rep.terminal_state,
          vi
            ? `Tác tử dừng ở trạng thái ${rep.terminal_state} sau ${rep.deduction_steps} bước (không đoán mò).`
            : `Agent halted at ${rep.terminal_state} after ${rep.deduction_steps} step(s) without guessing.`
        );
      }
    } catch (err) {
      setBanner("contradicted", "ERROR", err.message);
    }
    return;
  }

  const btn = el("btnAutoSolve");
  el("txtAutoSolve").textContent = vi ? "Dừng" : "Stop";
  btn.className = "btn btn-danger";

  async function tick() {
    if (currentPayload && currentPayload.state.is_solved) {
      stopAutoSolve();
      return;
    }
    const progressed = await runSingleStep();
    if (progressed && autoSolveTimer !== null && !currentPayload.state.is_solved) {
      autoSolveTimer = setTimeout(tick, delayMs);
    } else {
      stopAutoSolve();
    }
  }

  autoSolveTimer = setTimeout(tick, 40);
}

function renderUniquenessResult(u) {
  const vi = isVi();
  const content = el("uniquenessContent");
  if (!u || !content) return;
  if (!u.is_consistent) {
    content.innerHTML = vi
      ? `<div class="uniq-warn"><strong>MÂU THUẪN (UNSAT):</strong> Tập toàn bộ manh mối không có nghiệm hợp lệ nào (${u.num_clauses} mệnh đề, ${u.sat_calls} lần gọi SAT).</div>`
      : `<div class="uniq-warn"><strong>INCONSISTENT (UNSAT):</strong> The complete clue set has 0 valid assignments (${u.num_clauses} clauses, ${u.sat_calls} SAT call).</div>`;
  } else if (u.is_unique) {
    content.innerHTML = vi
      ? `<div class="uniq-ok"><strong>NGHIỆM DUY NHẤT HỢP LỆ:</strong> Có duy nhất 1 cách phân bổ Tội phạm/Vô tội thỏa mãn toàn bộ ${u.num_primary_vars} nhân vật (${u.num_aux_vars} biến phụ, ${u.num_clauses} mệnh đề, ${u.sat_calls} lần gọi SAT, ${u.stats.runtime_ms.toFixed(2)} ms).</div>`
      : `<div class="uniq-ok"><strong>UNIQUE SOLUTION VERIFIED:</strong> Exactly 1 valid Criminal/Innocent assignment exists across all ${u.num_primary_vars} characters (${u.num_aux_vars} aux vars, ${u.num_clauses} clauses, ${u.sat_calls} SAT calls, ${u.stats.runtime_ms.toFixed(2)} ms).</div>`;
  } else {
    content.innerHTML = vi
      ? `<div class="uniq-warn"><strong>ĐA NGHIỆM (MƠ HỒ):</strong> Tồn tại nhiều hơn 1 nghiệm thỏa mãn toàn bộ manh mối. Các ô có thể đổi trạng thái: <code>${u.differing_cells.join(", ")}</code>.</div>`
      : `<div class="uniq-warn"><strong>AMBIGUOUS (MULTIPLE SOLUTIONS):</strong> Multiple assignments satisfy all clues. Differing cells: <code>${u.differing_cells.join(", ")}</code>.</div>`;
  }
}

async function checkUniqueness() {
  stopAutoSolve();
  try {
    const data = await apiFetch("/api/uniqueness", "POST");
    latestUniquenessData = data.uniqueness;
    el("uniquenessBox").hidden = false;
    renderUniquenessResult(latestUniquenessData);
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  }
}

async function updateSettings() {
  stopAutoSolve();
  const vi = isVi();
  try {
    const data = await apiFetch("/api/settings", "POST", {
      encoding_mode: el("selEncoding").value,
      heuristic: el("selHeuristic").value,
      use_pure_literal: el("chkPureLiteral").checked,
      use_witness_pruning: el("chkWitnessPruning").checked,
    });
    updateUI(data, true);
    setBanner(
      "info",
      vi ? "ĐÃ CẬP NHẬT" : "UPDATED",
      vi ? "Đã cập nhật cấu hình bộ mã hóa CNF và bộ giải DPLL." : "CNF Encoder and DPLL Solver configuration updated."
    );
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  }
}

async function restartStage() {
  stopAutoSolve();
  activeHighlight = null;
  el("uniquenessBox").hidden = true;
  resetCaseSessionTracker();
  const data = await apiFetch("/api/restart", "POST");
  updateUI(data, true);
  setBanner(
    "info",
    isVi() ? "CHƠI LẠI" : "RESTARTED",
    isVi() ? "Đã đặt lại bàn cờ về các thẻ mở ban đầu." : "Board reset to initial opening cards."
  );
}

async function loadStageById(pid) {
  stopAutoSolve();
  activeHighlight = null;
  el("uniquenessBox").hidden = true;
  el("compareBox").hidden = true;
  latestCompareData = null;
  resetCaseSessionTracker();
  const data = await apiFetch("/api/load", "POST", { puzzle_id: pid });
  el("puzzleSelect").value = pid;
  updateUI(data, true);
  setBanner(
    "info",
    isVi() ? "ĐÃ TẢI MÀN" : "LOADED",
    isVi()
      ? `Đã mở hồ sơ: ${formatPuzzleTitle(data.state.puzzle_id, data.state.title)}`
      : `Loaded stage: ${data.state.title}`
  );
}

async function generateRandomPuzzle() {
  if (isActionPending) return;
  stopAutoSolve();
  isActionPending = true;
  const vi = isVi();
  const btn = el("btnGeneratePuzzle");
  const txt = el("txtGeneratePuzzle");
  const gridSize = parseInt(el("genSizeSelect").value, 10) || 3;
  btn.disabled = true;
  txt.textContent = vi ? "Đang tạo..." : "Generating...";
  try {
    activeHighlight = null;
    el("uniquenessBox").hidden = true;
    el("compareBox").hidden = true;
    latestCompareData = null;
    latestUniquenessData = null;
    resetCaseSessionTracker();

    const data = await apiFetch("/api/generate", "POST", {
      grid_size: gridSize,
      include_extensions: true,
    });
    updateUI(data, true);
    const g = data.generated || { grid_size: gridSize, seed: "?" };
    setBanner(
      "accepted",
      vi ? "MÀN MỚI" : "GENERATED",
      vi
        ? `Đã sinh màn ngẫu nhiên ${g.grid_size}×${g.grid_size} (seed=${g.seed}) đạt chuẩn Không Đoán Mò và nghiệm duy nhất!`
        : `Generated verified no-guess ${g.grid_size}×${g.grid_size} puzzle (seed=${g.seed}) with a unique solution!`
    );
  } catch (err) {
    setBanner("contradicted", "ERROR", err.message);
  } finally {
    btn.disabled = false;
    txt.textContent = isVi() ? "Tạo màn mới" : "Random Stage";
    isActionPending = false;
  }
}

/* ==========================================================================
   Modal Tabs & Keyboard Shortcuts
   ========================================================================== */
function setupModalTabs() {
  const btns = document.querySelectorAll(".tab-btn");
  btns.forEach((btn) => {
    btn.addEventListener("click", () => {
      btns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-tab");
      el("cnfTabSymbolic").hidden = target !== "symbolic";
      el("cnfTabVariables").hidden = target !== "variables";
      el("cnfTabDimacs").hidden = target !== "dimacs";
    });
  });

  el("btnCloseCNFModal").addEventListener("click", () => {
    el("cnfModalBackdrop").hidden = true;
  });
  el("cnfModalBackdrop").addEventListener("click", (ev) => {
    if (ev.target === el("cnfModalBackdrop")) {
      el("cnfModalBackdrop").hidden = true;
    }
  });
  el("btnDownloadCNF").addEventListener("click", downloadCurrentCNF);
}

function setupKeyboardShortcuts() {
  window.addEventListener("keydown", (ev) => {
    const tag = (ev.target && ev.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || ev.ctrlKey || ev.metaKey || ev.altKey) {
      if (ev.key === "Escape" && !el("cnfModalBackdrop").hidden) {
        el("cnfModalBackdrop").hidden = true;
      }
      return;
    }

    if (ev.key === "Escape") {
      if (!el("cnfModalBackdrop").hidden) {
        el("cnfModalBackdrop").hidden = true;
      } else {
        clearHighlightState();
      }
      return;
    }

    if (!el("cnfModalBackdrop").hidden) return;

    const k = ev.key.toLowerCase();
    if (ev.code === "Space") {
      ev.preventDefault();
      stopAutoSolve();
      runSingleStep();
    } else if (k === "h") {
      requestHint();
    } else if (k === "r") {
      restartStage();
    } else if (k === "c") {
      openCNFModal();
    } else if (k === "b") {
      runCompareDPLL();
    } else if (k === "m") {
      if (window.DetectiveAudio) window.DetectiveAudio.toggle();
    } else if (k === "d") {
      applyTheme(currentTheme === "dark" ? "light" : "dark");
    } else if (k === "l") {
      toggleLanguage();
    }
  });
}

function setupAudioControls() {
  const aud = window.DetectiveAudio;
  if (!aud) return;
  aud.onStateChange = () => renderAudioControlUI();
  renderAudioControlUI();

  el("btnAudioToggle").addEventListener("click", () => {
    aud.toggle();
  });

  el("volSlider").addEventListener("input", (ev) => {
    const val = parseInt(ev.target.value, 10) / 100;
    aud.setVolume(val);
  });

  // Unlock browser AudioContext seamlessly on first user gesture anywhere on page
  const unlockOnce = () => {
    aud.unlockAndStartIfEnabled();
    window.removeEventListener("pointerdown", unlockOnce);
    window.removeEventListener("keydown", unlockOnce);
  };
  window.addEventListener("pointerdown", unlockOnce, { passive: true });
  window.addEventListener("keydown", unlockOnce, { passive: true });
}

function toggleLanguage() {
  currentLang = currentLang === "vi" ? "en" : "vi";
  applyStaticTranslations();
  setBanner(
    "info",
    isVi() ? "TIẾNG VIỆT" : "ENGLISH",
    isVi()
      ? "Đã chuyển giao diện và toàn bộ manh mối sang Tiếng Việt!"
      : "Switched interface and all card clues to English!"
  );
}

async function initApp() {
  applyTheme(currentTheme);
  setupAudioControls();
  setupModalTabs();
  setupKeyboardShortcuts();
  startCaseClock();

  const cat = await apiFetch("/api/puzzles");
  catalogItems = cat.puzzles || [];
  applyStaticTranslations();

  const select = el("puzzleSelect");
  for (const opt of select.options) {
    if (opt.value === cat.current_puzzle_id) opt.selected = true;
  }

  const stateData = await apiFetch("/api/state");
  resetCaseSessionTracker();
  updateUI(stateData, true);

  el("btnLangToggle").addEventListener("click", toggleLanguage);
  el("btnThemeToggle").addEventListener("click", () => {
    applyTheme(currentTheme === "dark" ? "light" : "dark");
  });
  el("btnShortcutsHelp").addEventListener("click", () => {
    el("shortcutStrip").hidden = !el("shortcutStrip").hidden;
  });

  select.addEventListener("change", () => loadStageById(select.value));

  el("btnNextStage").addEventListener("click", () => {
    const idx = select.selectedIndex;
    const nextIdx = (idx + 1) % select.options.length;
    loadStageById(select.options[nextIdx].value);
  });

  el("jsonFileInput").addEventListener("change", async (ev) => {
    stopAutoSolve();
    const file = ev.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      activeHighlight = null;
      el("uniquenessBox").hidden = true;
      el("compareBox").hidden = true;
      latestCompareData = null;
      resetCaseSessionTracker();
      const data = await apiFetch("/api/load", "POST", { puzzle_json: parsed });
      updateUI(data, true);
      setBanner(
        "accepted",
        "JSON",
        isVi() ? `Đã tải màn tùy chỉnh: ${data.state.title}` : `Loaded custom puzzle: ${data.state.title}`
      );
    } catch (err) {
      setBanner("contradicted", "INVALID JSON", err.message);
    } finally {
      ev.target.value = "";
    }
  });

  el("btnRestart").addEventListener("click", restartStage);
  el("btnGeneratePuzzle").addEventListener("click", generateRandomPuzzle);
  el("btnClearNotes").addEventListener("click", clearAllScratchpad);
  el("btnHint").addEventListener("click", requestHint);
  el("btnInspectCNF").addEventListener("click", openCNFModal);
  el("btnQuickCNF").addEventListener("click", openCNFModal);
  el("btnCompareDPLL").addEventListener("click", runCompareDPLL);
  el("btnQuickCompare").addEventListener("click", runCompareDPLL);
  el("btnCloseCompare").addEventListener("click", () => {
    el("compareBox").hidden = true;
  });

  el("btnStep").addEventListener("click", () => {
    stopAutoSolve();
    runSingleStep();
  });
  el("btnAutoSolve").addEventListener("click", toggleAutoSolve);
  el("btnUniqueness").addEventListener("click", checkUniqueness);
  el("btnExportTraceJson").addEventListener("click", exportTraceJson);
  el("btnExportTraceMd").addEventListener("click", exportTraceMarkdown);
  el("btnClearHighlight").addEventListener("click", clearHighlightState);
  el("btnCloseUniq").addEventListener("click", () => {
    el("uniquenessBox").hidden = true;
  });

  el("selEncoding").addEventListener("change", updateSettings);
  el("selHeuristic").addEventListener("change", updateSettings);
  el("chkPureLiteral").addEventListener("change", updateSettings);
  el("chkWitnessPruning").addEventListener("change", updateSettings);
}

window.addEventListener("DOMContentLoaded", initApp);
