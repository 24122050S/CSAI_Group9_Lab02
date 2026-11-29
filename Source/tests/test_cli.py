"""Unit tests for the CLI entry point (`Source/main.py --cli`)."""

from __future__ import annotations

from contextlib import redirect_stderr, redirect_stdout
import io
from pathlib import Path
import tempfile
import unittest

from main import run_cli_solve


class TestCLISolve(unittest.TestCase):
    def setUp(self) -> None:
        self.puzzles_dir = Path(__file__).resolve().parent.parent / "puzzles"

    def test_cli_solves_valid_puzzle_and_prints_summary(self) -> None:
        puzzle_path = self.puzzles_dir / "3x3" / "3x3_01_core_intro.json"
        stdout = io.StringIO()
        stderr = io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            rc = run_cli_solve(str(puzzle_path), "COMBINATORIAL", "JEROSLOW_WANG", True)

        self.assertEqual(rc, 0)
        self.assertEqual(stderr.getvalue(), "")
        out = stdout.getvalue()
        self.assertIn("Terminal State : SOLVED", out)
        self.assertIn("Complete Clue Set Uniqueness: consistent=True, unique=True", out)

    def test_cli_returns_nonzero_on_missing_file(self) -> None:
        stdout = io.StringIO()
        stderr = io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            rc = run_cli_solve("puzzles/does_not_exist.json", "COMBINATORIAL", "FIXED_ORDER", False)

        self.assertEqual(rc, 1)
        self.assertIn("Puzzle file not found", stderr.getvalue())

    def test_cli_returns_nonzero_on_malformed_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad_file = Path(tmpdir) / "broken.json"
            bad_file.write_text("{not valid json", encoding="utf-8")

            stdout = io.StringIO()
            stderr = io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                rc = run_cli_solve(str(bad_file), "SEQUENTIAL", "FIXED_ORDER", False)

        self.assertEqual(rc, 1)
        self.assertIn("Failed to load puzzle", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
