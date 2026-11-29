"""Ablation of configuration 4 (Section 4.5): separate pure-literal elimination from witness pruning.

Configuration `4_Comb_JW_Pruned` changes two things at once compared with `3_Comb_JW`.
This script runs the two single-change variants as well, on the same 19 puzzles, and
reports only deterministic counters (SAT calls, decisions, propagations, backtracks),
which do not depend on the machine.

Run from `Source/`:  python -m experiments.run_ablation
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

from agent.deductive_agent import DeductiveLogicAgent
from engine.game_engine import GameEngine
from engine.puzzle_loader import PuzzleLoader
from models.enums import EncodingMode
from solver.dpll import BranchingHeuristic


@dataclass(frozen=True)
class AblationSpec:
    name: str
    use_pure_literal: bool
    use_witness_pruning: bool


ABLATION_CONFIGS: tuple[AblationSpec, ...] = (
    AblationSpec("3_Comb_JW", use_pure_literal=False, use_witness_pruning=False),
    AblationSpec("3a_Comb_JW_PLE", use_pure_literal=True, use_witness_pruning=False),
    AblationSpec("3b_Comb_JW_Prune", use_pure_literal=False, use_witness_pruning=True),
    AblationSpec("4_Comb_JW_Pruned", use_pure_literal=True, use_witness_pruning=True),
)

COUNTERS = ("sat_calls", "decisions", "propagations", "backtracks")


def run_ablation(
    puzzles_dir: Path | None = None,
    results_dir: Path | None = None,
    timeout_sec: float = 25.0,
) -> list[dict]:
    src_root = Path(__file__).resolve().parent.parent
    p_dir = puzzles_dir or (src_root / "puzzles")
    out_dir = results_dir or (Path(__file__).resolve().parent / "results")
    out_dir.mkdir(parents=True, exist_ok=True)

    puzzle_files = sorted(p_dir.rglob("*.json"))
    if not puzzle_files:
        raise FileNotFoundError(f"No puzzle JSON files found in {p_dir}")

    rows: list[dict] = []
    for cfg in ABLATION_CONFIGS:
        for pf in puzzle_files:
            puzzle = PuzzleLoader.load_file(pf)
            engine = GameEngine(puzzle, encoding_mode=EncodingMode.COMBINATORIAL)
            agent = DeductiveLogicAgent(
                encoding_mode=EncodingMode.COMBINATORIAL,
                heuristic=BranchingHeuristic.JEROSLOW_WANG,
                use_pure_literal=cfg.use_pure_literal,
                use_witness_pruning=cfg.use_witness_pruning,
                timeout_sec=timeout_sec,
            )
            rep = agent.solve(engine)
            rows.append(
                {
                    "config": cfg.name,
                    "puzzle_id": puzzle.puzzle_id,
                    "terminal_state": rep.terminal_state.value,
                    "timed_out": rep.timed_out,
                    "deduction_steps": rep.deduction_steps,
                    "reveal_waves": rep.reveal_waves,
                    "sat_calls": rep.total_sat_calls,
                    "decisions": rep.total_stats.decisions,
                    "propagations": rep.total_stats.propagations,
                    "backtracks": rep.total_stats.backtracks,
                }
            )

    csv_path = out_dir / "ablation_results.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    _print_summary(rows)
    print(f"\nSaved ablation results to: {csv_path}")
    return rows


def _print_summary(rows: list[dict]) -> None:
    # Outcomes must be identical across configurations: the ablation only changes cost.
    outcome = {}
    for r in rows:
        key = (r["terminal_state"], r["deduction_steps"], r["reveal_waves"])
        outcome.setdefault(r["puzzle_id"], set()).add(key)
    same = all(len(v) == 1 for v in outcome.values())
    print(f"Same terminal state / steps / waves on every puzzle: {same}")

    print(f"\n{'Configuration':20s} " + " ".join(f"{c:>13s}" for c in COUNTERS) + "  (SOLVED puzzles only)")
    for cfg in ABLATION_CONFIGS:
        solved = [r for r in rows if r["config"] == cfg.name and r["terminal_state"] == "SOLVED"]
        totals = [sum(int(r[c]) for r in solved) for c in COUNTERS]
        print(f"{cfg.name:20s} " + " ".join(f"{t:13d}" for t in totals) + f"  ({len(solved)} puzzles)")


if __name__ == "__main__":
    run_ablation()
