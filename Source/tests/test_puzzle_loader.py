"""Unit tests for PuzzleLoader JSON schema validation and recursive ClueValidator rules."""

from __future__ import annotations

import copy
import json
from pathlib import Path
import tempfile
import unittest

from engine.puzzle_loader import PuzzleLoader
from logic.validator import ClueValidationError, ClueValidator
from models.clue import Clue, RegionSpec
from models.enums import ClueType, CompoundOperator, Status
from tests.test_regions_clues import make_sample_3x3_board


class TestPuzzleLoaderValidation(unittest.TestCase):
    def setUp(self) -> None:
        puzzles_dir = Path(__file__).resolve().parent.parent / "puzzles"
        with (puzzles_dir / "3x3" / "3x3_01_core_intro.json").open("r", encoding="utf-8") as fh:
            self.valid_raw = json.load(fh)

    def test_valid_round_trip_dict_and_file(self) -> None:
        puzzle = PuzzleLoader.from_dict(self.valid_raw)
        self.assertEqual(puzzle.puzzle_id, "3x3_01_core_intro")
        self.assertEqual(puzzle.board.grid_size, 3)

        round_tripped = PuzzleLoader.from_dict(puzzle.to_dict())
        self.assertEqual(round_tripped.ground_truth, puzzle.ground_truth)
        self.assertEqual(round_tripped.initial_revealed, puzzle.initial_revealed)

        with tempfile.TemporaryDirectory() as tmpdir:
            out_path = Path(tmpdir) / "saved_puzzle.json"
            PuzzleLoader.save_file(puzzle, out_path)
            loaded = PuzzleLoader.load_file(out_path)
            self.assertEqual(loaded.puzzle_id, puzzle.puzzle_id)
            self.assertEqual(len(loaded.clues), len(puzzle.clues))

    def test_rejects_missing_required_fields_and_bad_grid_size(self) -> None:
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(["not", "a", "dict"])  # type: ignore[arg-type]

        for missing_key in ("grid_size", "cards"):
            bad = copy.deepcopy(self.valid_raw)
            del bad[missing_key]
            with self.assertRaises(ValueError):
                PuzzleLoader.from_dict(bad)

        bad_bool_grid = copy.deepcopy(self.valid_raw)
        bad_bool_grid["grid_size"] = True
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(bad_bool_grid)

        bad_missing_card_field = copy.deepcopy(self.valid_raw)
        del bad_missing_card_field["cards"][0]["name"]
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(bad_missing_card_field)

        bad_card_count = copy.deepcopy(self.valid_raw)
        bad_card_count["cards"].pop()
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(bad_card_count)

    def test_rejects_out_of_bounds_and_duplicate_cells(self) -> None:
        bad_coord = copy.deepcopy(self.valid_raw)
        bad_coord["cards"][0]["cell_id"] = "D1"
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(bad_coord)

        dup_cell = copy.deepcopy(self.valid_raw)
        dup_cell["cards"][1]["cell_id"] = "A1"
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(dup_cell)

    def test_rejects_duplicate_clue_ids(self) -> None:
        dup_clue = copy.deepcopy(self.valid_raw)
        dup_clue["cards"][1]["clue"]["clue_id"] = dup_clue["cards"][0]["clue"]["clue_id"]
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(dup_clue)

    def test_alphabetical_name_ordering_enforcement(self) -> None:
        unsorted_names = copy.deepcopy(self.valid_raw)
        unsorted_names["cards"][0]["name"], unsorted_names["cards"][1]["name"] = (
            unsorted_names["cards"][1]["name"],
            unsorted_names["cards"][0]["name"],
        )
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(unsorted_names)

        unsorted_names["enforce_alphabetical_names"] = False
        relaxed = PuzzleLoader.from_dict(unsorted_names)
        self.assertEqual(relaxed.board.get_character("A1").name, "Bea")

    def test_rejects_empty_or_duplicate_initial_revealed(self) -> None:
        empty_init = copy.deepcopy(self.valid_raw)
        empty_init["initial_revealed"] = []
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(empty_init)

        dup_init = copy.deepcopy(self.valid_raw)
        dup_init["initial_revealed"] = ["A1", "A1"]
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(dup_init)

    def test_rejects_false_clue_unless_allow_inconsistent(self) -> None:
        false_clue = copy.deepcopy(self.valid_raw)
        # Row 1 actually has 2 criminals, so count=0 is false under ground_truth
        false_clue["cards"][0]["clue"]["count"] = 0
        with self.assertRaises(ValueError):
            PuzzleLoader.from_dict(false_clue)

        false_clue["allow_inconsistent"] = True
        loaded = PuzzleLoader.from_dict(false_clue)
        self.assertTrue(loaded.allow_inconsistent)

    def test_validator_rejects_nested_connected_in_implies_antecedent(self) -> None:
        board = make_sample_3x3_board()
        nested_ant = Clue.compound(
            "ant_and",
            "A1",
            CompoundOperator.AND,
            [
                Clue("sub_fact", "A1", ClueType.FACT, target="A1", status=Status.INNOCENT),
                Clue.connected("sub_conn", "A1", RegionSpec.row_region(1), Status.CRIMINAL),
            ],
        )
        bad_implies = Clue.compound(
            "bad_imp_nested",
            "A1",
            CompoundOperator.IMPLIES,
            [
                nested_ant,
                Clue("cons", "A1", ClueType.FACT, target="B1", status=Status.CRIMINAL),
            ],
        )
        with self.assertRaises(ClueValidationError):
            ClueValidator.validate(bad_implies, board)


if __name__ == "__main__":
    unittest.main()
