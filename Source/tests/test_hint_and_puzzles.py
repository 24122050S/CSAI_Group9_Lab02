"""Unit tests for HintEngine (terminal states & MUS minimality) and all built-in puzzles."""

from __future__ import annotations

from pathlib import Path
import unittest

from agent.deductive_agent import DeductiveLogicAgent
from agent.hint import HintEngine
from engine.game_engine import GameEngine
from engine.puzzle_loader import PuzzleLoader, SecretPuzzleData
from logic.cnf_encoder import CNFEncoder
from models.clue import Clue, RegionSpec
from models.enums import AgentTerminalState, ClueType, EncodingMode, Status
from solver.dpll import BranchingHeuristic, DPLLSolver
from tests.test_regions_clues import make_sample_3x3_board


class TestHintEngineCoverage(unittest.TestCase):
    def setUp(self) -> None:
        self.puzzles_dir = Path(__file__).resolve().parent.parent / "puzzles"

    def test_hint_returns_solved_stuck_and_inconsistent_states(self) -> None:
        # 1. SOLVED state
        intro = PuzzleLoader.load_file(self.puzzles_dir / "3x3" / "3x3_01_core_intro.json")
        eng_solved = GameEngine(intro)
        rep = DeductiveLogicAgent(use_witness_pruning=True).solve(eng_solved)
        self.assertEqual(rep.terminal_state, AgentTerminalState.SOLVED)

        hint_solved = HintEngine.get_hint(eng_solved.get_public_state())
        self.assertFalse(hint_solved.available)
        self.assertEqual(hint_solved.terminal_state, AgentTerminalState.SOLVED)
        self.assertIsNone(hint_solved.target_cell)

        # 2. STUCK state (ambiguous puzzle)
        amb = PuzzleLoader.load_file(self.puzzles_dir / "3x3" / "3x3_04_ambiguous_case.json")
        eng_stuck = GameEngine(amb)
        DeductiveLogicAgent(use_witness_pruning=True).solve(eng_stuck)
        hint_stuck = HintEngine.get_hint(eng_stuck.get_public_state())
        self.assertFalse(hint_stuck.available)
        self.assertEqual(hint_stuck.terminal_state, AgentTerminalState.STUCK)
        self.assertIsNone(hint_stuck.forced_status)

        # 3. INCONSISTENT state
        inc = PuzzleLoader.load_file(self.puzzles_dir / "3x3" / "3x3_05_inconsistent_case.json")
        eng_inc = GameEngine(inc)
        hint_inc = HintEngine.get_hint(eng_inc.get_public_state())
        self.assertFalse(hint_inc.available)
        self.assertEqual(hint_inc.terminal_state, AgentTerminalState.INCONSISTENT)
        self.assertEqual(hint_inc.to_dict()["terminal_state"], "INCONSISTENT")

    def test_hint_mus_prunes_irrelevant_clues_and_is_minimal(self) -> None:
        board = make_sample_3x3_board()
        truth = {
            "A1": Status.INNOCENT,
            "B1": Status.CRIMINAL,
            "C1": Status.INNOCENT,
            "A2": Status.INNOCENT,
            "B2": Status.INNOCENT,
            "C2": Status.CRIMINAL,
            "A3": Status.INNOCENT,
            "B3": Status.INNOCENT,
            "C3": Status.INNOCENT,
        }
        # Reveal A1 (directly forces B1=CRIMINAL) and A3 (irrelevant clue on row 3)
        clues = {
            "A1": Clue("c_relevant", "A1", ClueType.FACT, target="B1", status=Status.CRIMINAL),
            "A3": Clue("c_irrelevant", "A3", ClueType.AT_MOST, count=2, region=RegionSpec.row_region(3)),
        }
        puzzle = SecretPuzzleData(
            puzzle_id="mus_test",
            title="MUS Minimality Test",
            difficulty="Test",
            description="Verifies irrelevant clues are pruned from MUS.",
            board=board,
            ground_truth=truth,
            clues=clues,
            initial_revealed=("A1", "A3"),
        )
        engine = GameEngine(puzzle)
        pub = engine.get_public_state()
        hint = HintEngine.get_hint(pub, encoding_mode=EncodingMode.COMBINATORIAL)

        self.assertTrue(hint.available)
        self.assertEqual(hint.target_cell, "B1")
        self.assertEqual(hint.forced_status, Status.CRIMINAL)
        self.assertEqual(hint.relevant_clue_ids, ("c_relevant",))
        self.assertNotIn("c_irrelevant", hint.relevant_clue_ids)

        # Verify MUS minimality: dropping the single kept clue breaks entailment
        kept_clues = [c for c in pub.revealed_clues() if c.clue_id in hint.relevant_clue_ids]
        kept_verdicts = {
            cid: st
            for cid, st in pub.proved_verdicts().items()
            if cid in hint.supporting_verdict_cells
        }
        solver = DPLLSolver()
        for dropped in kept_clues:
            subset = [c for c in kept_clues if c.clue_id != dropped.clue_id]
            enc = CNFEncoder(pub.board)
            kb = enc.build_knowledge_base(subset, kept_verdicts)
            vid = kb.variables.var_for(hint.target_cell)
            opp_lit = -vid if hint.forced_status == Status.CRIMINAL else vid
            res = solver.solve(kb.clauses, num_vars=kb.variables.total_vars, assumptions=[opp_lit])
            self.assertTrue(res.is_sat, f"Dropping {dropped.clue_id} still entailed target")


class TestBuiltInPuzzleCatalog(unittest.TestCase):
    def setUp(self) -> None:
        self.source_dir = Path(__file__).resolve().parent.parent
        self.puzzles_dir = self.source_dir / "puzzles"

    def test_all_19_builtin_puzzles_load_and_reach_expected_terminal_state(self) -> None:
        puzzle_files = sorted(self.puzzles_dir.rglob("*.json"))
        self.assertEqual(len(puzzle_files), 19)

        expected_special = {
            "3x3_04_ambiguous_case": AgentTerminalState.STUCK,
            "3x3_05_inconsistent_case": AgentTerminalState.INCONSISTENT,
        }

        agent = DeductiveLogicAgent(
            encoding_mode=EncodingMode.COMBINATORIAL,
            heuristic=BranchingHeuristic.JEROSLOW_WANG,
            use_pure_literal=True,
            use_witness_pruning=True,
            timeout_sec=15.0,
        )

        for path in puzzle_files:
            with self.subTest(puzzle=path.name):
                puzzle = PuzzleLoader.load_file(path)
                engine = GameEngine(puzzle)
                report = agent.solve(engine)
                expected = expected_special.get(puzzle.puzzle_id, AgentTerminalState.SOLVED)
                self.assertEqual(
                    report.terminal_state,
                    expected,
                    f"{puzzle.puzzle_id} ended in {report.terminal_state}, expected {expected}",
                )

    def test_sample_custom_puzzle_in_docs_is_valid_and_solvable(self) -> None:
        sample_path = self.source_dir.parent / "docs" / "sample_custom_3x3.json"
        if not sample_path.parent.is_dir():
            # The submission zip ships only Source/ and Report.pdf (Section 5), without the repo-level docs/
            self.skipTest("repo-level docs/ folder is not part of the submission package")
        self.assertTrue(sample_path.exists())
        puzzle = PuzzleLoader.load_file(sample_path)
        engine = GameEngine(puzzle)
        uniq = engine.check_complete_uniqueness()
        self.assertTrue(uniq.is_consistent)
        self.assertTrue(uniq.is_unique)
        report = DeductiveLogicAgent(use_witness_pruning=True).solve(engine)
        self.assertEqual(report.terminal_state, AgentTerminalState.SOLVED)


if __name__ == "__main__":
    unittest.main()
