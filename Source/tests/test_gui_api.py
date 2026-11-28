"""Integration tests for the Flask GUI API endpoints (Section 4.1)."""

from __future__ import annotations

import unittest

from gui.app import create_app


class TestGUIWebEndpoints(unittest.TestCase):
    def setUp(self) -> None:
        app = create_app()
        app.testing = True
        self.client = app.test_client()

    def test_index_and_catalog(self) -> None:
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn(b"Griductive Solver", resp.data)

        cat = self.client.get("/api/puzzles").get_json()
        self.assertGreaterEqual(len(cat["puzzles"]), 13)

    def test_gameplay_verdicts_hint_highlight_and_autosolve(self) -> None:
        # Load tutorial stage 3x3_01_core_intro
        resp = self.client.post("/api/load", json={"puzzle_id": "3x3_01_core_intro"})
        self.assertEqual(resp.status_code, 200)

        # Highlight opening card A1
        hl = self.client.get("/api/highlight/A1").get_json()
        self.assertTrue(hl["ok"])
        self.assertEqual(set(hl["highlight"]["primary"]), {"A1", "B1", "C1"})

        # Unrevealed card highlight must fail with 400
        bad_hl = self.client.get("/api/highlight/B2")
        self.assertEqual(bad_hl.status_code, 400)

        # NOT_PROVABLE rejection on unforced B2
        v_np = self.client.post(
            "/api/verdict", json={"cell_id": "B2", "verdict": "CRIMINAL"}
        ).get_json()
        self.assertEqual(v_np["submission"]["status_code"], "NOT_PROVABLE")

        # CONTRADICTED rejection on forced B1 (forced CRIMINAL, called INNOCENT)
        v_ct = self.client.post(
            "/api/verdict", json={"cell_id": "B1", "verdict": "INNOCENT"}
        ).get_json()
        self.assertEqual(v_ct["submission"]["status_code"], "CONTRADICTED")

        # Hint check
        hint = self.client.post("/api/hint").get_json()["hint"]
        self.assertTrue(hint["available"])
        self.assertEqual(hint["target_cell"], "B1")

        # Live CNF Inspector check at initial KB_0
        cnf_resp = self.client.get("/api/cnf").get_json()
        self.assertTrue(cnf_resp["ok"])
        self.assertEqual(cnf_resp["cnf"]["num_primary_vars"], 9)
        self.assertGreater(cnf_resp["cnf"]["num_clauses"], 0)
        self.assertIn("p cnf", cnf_resp["cnf"]["dimacs_text"])

        # Manual ACCEPTED move on B1 must also append a [Manual] trace entry!
        v_ok = self.client.post(
            "/api/verdict", json={"cell_id": "B1", "verdict": "CRIMINAL"}
        ).get_json()
        self.assertEqual(v_ok["submission"]["status_code"], "ACCEPTED")
        self.assertEqual(len(v_ok["telemetry"]["traces"]), 1)
        self.assertIn("[Manual]", v_ok["telemetry"]["traces"][0]["chosen_character"])

        # Single automated step + remaining Auto Solve + Uniqueness check
        st2 = self.client.post("/api/step").get_json()
        self.assertEqual(st2["step_trace"]["chosen_cell"], "C1")

        auto = self.client.post("/api/auto_solve").get_json()
        self.assertTrue(auto["state"]["is_solved"])

        uniq = self.client.post("/api/uniqueness").get_json()["uniqueness"]
        self.assertTrue(uniq["is_unique"])

    def test_live_ab_compare_does_not_mutate_active_board(self) -> None:
        self.client.post("/api/load", json={"puzzle_id": "4x4_06_coupled_crucible"})
        before_state = self.client.get("/api/state").get_json()["state"]
        revealed_before = before_state["revealed_count"]

        cmp_resp = self.client.post("/api/compare").get_json()
        self.assertTrue(cmp_resp["ok"])
        runs = {r["id"]: r for r in cmp_resp["comparison"]["runs"]}
        self.assertLess(runs["jeroslow_wang"]["backtracks"], runs["fixed_order"]["backtracks"])
        self.assertLess(runs["jw_pruned"]["sat_calls"], runs["jeroslow_wang"]["sat_calls"])

        after_state = self.client.get("/api/state").get_json()["state"]
        self.assertEqual(after_state["revealed_count"], revealed_before)

    def test_idempotent_step_after_solved_stuck_and_inconsistent_edge_cases(self) -> None:
        # 1. Repeated /api/step after SOLVED must NOT append duplicate traces
        self.client.post("/api/load", json={"puzzle_id": "3x3_01_core_intro"})
        solved = self.client.post("/api/auto_solve").get_json()
        cnt_solved = len(solved["telemetry"]["traces"])
        extra = self.client.post("/api/step").get_json()
        self.assertEqual(len(extra["telemetry"]["traces"]), cnt_solved)

        # 2. Repeated /api/step after STUCK must NOT append duplicate STUCK traces
        self.client.post("/api/load", json={"puzzle_id": "3x3_04_ambiguous_case"})
        stuck = self.client.post("/api/auto_solve").get_json()
        cnt_stuck = len(stuck["telemetry"]["traces"])
        extra_stuck = self.client.post("/api/step").get_json()
        self.assertEqual(len(extra_stuck["telemetry"]["traces"]), cnt_stuck)

        # 3. Verdict on inconsistent puzzle returns INCONSISTENT_KB cleanly
        self.client.post("/api/load", json={"puzzle_id": "3x3_05_inconsistent_case"})
        v_inc = self.client.post(
            "/api/verdict", json={"cell_id": "C1", "verdict": "CRIMINAL"}
        ).get_json()
        self.assertEqual(v_inc["submission"]["status_code"], "INCONSISTENT_KB")

        # 4. Compound Vietnamese clues preserve capitalized suspect names once revealed
        self.client.post("/api/load", json={"puzzle_id": "3x3_06_compound_connected"})
        r_cmp = self.client.post("/api/auto_solve").get_json()
        b1_cell = next(c for c in r_cmp["state"]["cells"] if c["cell_id"] == "B1")
        self.assertIn("Clara (C1)", b1_cell["clue"]["text_vi"])
        self.assertNotIn("clara", b1_cell["clue"]["text_vi"])

    def test_uniqueness_endpoint_never_leaks_hidden_solution(self) -> None:
        # Fresh puzzle: only A1 is face-up, the rest of the solution is still hidden
        self.client.post("/api/load", json={"puzzle_id": "3x3_01_core_intro"})
        resp = self.client.post("/api/uniqueness")
        raw = resp.get_data(as_text=True)
        uniq = resp.get_json()["uniqueness"]

        self.assertTrue(uniq["is_unique"])
        self.assertNotIn("primary_solution", uniq)
        self.assertNotIn("alternate_solution", uniq)
        # No per-cell CRIMINAL/INNOCENT labels anywhere in the response body
        self.assertNotIn("CRIMINAL", raw)
        self.assertNotIn("INNOCENT", raw)

    def test_generate_random_puzzle_endpoint_3x3_4x4_and_validation(self) -> None:
        for size, seed in ((3, 101), (4, 202)):
            gen_resp = self.client.post(
                "/api/generate",
                json={"grid_size": size, "seed": seed, "include_extensions": True},
            )
            self.assertEqual(gen_resp.status_code, 200)
            gen_data = gen_resp.get_json()
            self.assertTrue(gen_data["ok"])
            self.assertEqual(gen_data["generated"]["grid_size"], size)
            self.assertEqual(gen_data["generated"]["seed"], seed)
            self.assertEqual(gen_data["state"]["grid_size"], size)
            self.assertFalse(gen_data["state"]["is_solved"])

            # Verify 100% no-guess solvability and unique solution
            solved = self.client.post("/api/auto_solve").get_json()
            self.assertTrue(solved["ok"])
            self.assertEqual(solved["report"]["terminal_state"], "SOLVED")
            self.assertTrue(solved["state"]["is_solved"])

            uniq = self.client.post("/api/uniqueness").get_json()["uniqueness"]
            self.assertTrue(uniq["is_consistent"])
            self.assertTrue(uniq["is_unique"])
            self.assertNotIn("primary_solution", uniq)

        # Invalid grid_size inputs must return 400
        for bad_size in (5, 2, True, "3"):
            bad_resp = self.client.post("/api/generate", json={"grid_size": bad_size})
            self.assertEqual(bad_resp.status_code, 400)
            self.assertFalse(bad_resp.get_json()["ok"])


if __name__ == "__main__":
    unittest.main()
