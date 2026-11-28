"""Puzzle JSON definition, loader, and validator (Section 2.1 & 4.1)."""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Any

from logic.evaluator import SemanticEvaluator
from logic.validator import ClueValidator
from models.board import BoardMetadata, CellCoord, CharacterInfo
from models.clue import Clue
from models.enums import Status


@dataclass(frozen=True)
class SecretPuzzleData:
    """Complete puzzle specification owned exclusively by GameEngine (Section 4.1)."""

    puzzle_id: str
    title: str
    difficulty: str
    description: str
    board: BoardMetadata
    ground_truth: dict[str, Status]
    clues: dict[str, Clue]
    initial_revealed: tuple[str, ...]
    allow_inconsistent: bool = False

    def to_dict(self) -> dict[str, Any]:
        cards = []
        for ch in self.board.characters:
            cid = ch.cell_id
            clue = self.clues.get(cid)
            cards.append(
                {
                    "cell_id": cid,
                    "name": ch.name,
                    "profession": ch.profession,
                    "status": self.ground_truth[cid].value,
                    "clue": clue.to_dict(self.board) if clue else None,
                }
            )
        return {
            "puzzle_id": self.puzzle_id,
            "title": self.title,
            "difficulty": self.difficulty,
            "grid_size": self.board.grid_size,
            "description": self.description,
            "allow_inconsistent": self.allow_inconsistent,
            "initial_revealed": list(self.initial_revealed),
            "cards": cards,
        }


class PuzzleLoader:
    """Loads and validates structured Griductive puzzles from JSON files or dicts."""

    @staticmethod
    def from_dict(data: dict[str, Any]) -> SecretPuzzleData:
        if not isinstance(data, dict):
            raise ValueError("Puzzle payload must be a JSON object.")
        if "grid_size" not in data:
            raise ValueError("Puzzle payload missing required field `grid_size`.")
        if "cards" not in data or not isinstance(data["cards"], list):
            raise ValueError("Puzzle payload missing required list field `cards`.")

        raw_grid = data["grid_size"]
        if isinstance(raw_grid, bool) or not isinstance(raw_grid, int):
            raise ValueError(f"Puzzle `grid_size` must be an integer, got {raw_grid!r}.")

        puzzle_id = str(data.get("puzzle_id", "custom_puzzle")).strip()
        title = str(data.get("title", puzzle_id)).strip()
        difficulty = str(data.get("difficulty", "Standard")).strip()
        description = str(data.get("description", "")).strip()
        grid_size = raw_grid
        allow_inconsistent = bool(data.get("allow_inconsistent", False))

        raw_cards = data["cards"]
        characters: list[CharacterInfo] = []
        ground_truth: dict[str, Status] = {}
        raw_clues_by_cell: dict[str, dict[str, Any]] = {}

        for idx, entry in enumerate(raw_cards):
            if not isinstance(entry, dict):
                raise ValueError(f"Puzzle {puzzle_id}: card entry at index {idx} must be an object.")
            for req_key in ("cell_id", "name", "status"):
                if req_key not in entry or entry[req_key] is None:
                    raise ValueError(
                        f"Puzzle {puzzle_id}: card entry at index {idx} missing required field `{req_key}`."
                    )
            coord = CellCoord.parse(str(entry["cell_id"]), grid_size=grid_size)
            cid = coord.cell_id
            if cid in ground_truth:
                raise ValueError(f"Puzzle {puzzle_id}: duplicate card `cell_id` {cid!r}.")
            name = str(entry["name"]).strip()
            prof = str(entry.get("profession", "")).strip()
            st = Status(str(entry["status"]).strip().upper())
            if st not in (Status.CRIMINAL, Status.INNOCENT):
                raise ValueError(
                    f"Puzzle {puzzle_id}: card {cid} must have hidden status "
                    f"CRIMINAL or INNOCENT, got {st}."
                )
            characters.append(CharacterInfo(coord=coord, name=name, profession=prof))
            ground_truth[cid] = st
            if entry.get("clue") is not None:
                raw_clues_by_cell[cid] = entry["clue"]

        board = BoardMetadata.from_characters(grid_size, characters)

        # Verify alphabetical display name ordering (Section 2.1) unless relaxed
        if data.get("enforce_alphabetical_names", True):
            names = [ch.name.lower() for ch in board.characters]
            if names != sorted(names):
                raise ValueError(
                    f"Puzzle {puzzle_id}: characters must be ordered alphabetically "
                    f"by display name in row-major order; got {[ch.name for ch in board.characters]}."
                )

        clues: dict[str, Clue] = {}
        seen_clue_ids: set[str] = set()
        for cid, raw_clue in raw_clues_by_cell.items():
            if not isinstance(raw_clue, dict):
                raise ValueError(f"Puzzle {puzzle_id}: clue on {cid} must be an object.")
            clue = Clue.from_dict(raw_clue, default_owner=cid)
            if clue.clue_id in seen_clue_ids:
                raise ValueError(
                    f"Puzzle {puzzle_id}: duplicate clue_id {clue.clue_id!r} on {cid}."
                )
            seen_clue_ids.add(clue.clue_id)
            ClueValidator.validate(clue, board)
            clues[cid] = clue

        raw_init = data.get("initial_revealed", [])
        if not isinstance(raw_init, (list, tuple)):
            raise ValueError(f"Puzzle {puzzle_id}: `initial_revealed` must be a list of cell IDs.")
        init_list: list[str] = []
        seen_init: set[str] = set()
        for ref in raw_init:
            resolved_ref = board.resolve_cell_id(str(ref))
            if resolved_ref in seen_init:
                raise ValueError(
                    f"Puzzle {puzzle_id}: duplicate cell {resolved_ref!r} in `initial_revealed`."
                )
            seen_init.add(resolved_ref)
            init_list.append(resolved_ref)
        init_rev = tuple(init_list)
        if not init_rev:
            raise ValueError(
                f"Puzzle {puzzle_id}: `initial_revealed` must contain at least one card."
            )

        if not allow_inconsistent:
            for cid, clue in clues.items():
                if not SemanticEvaluator.evaluate(clue, ground_truth, board):
                    raise ValueError(
                        f"Puzzle {puzzle_id}: clue {clue.clue_id!r} on {cid} is FALSE "
                        f"under the puzzle's own ground_truth! Every clue in Griductive "
                        "must be true regardless of its owner's status."
                    )

        return SecretPuzzleData(
            puzzle_id=puzzle_id,
            title=title,
            difficulty=difficulty,
            description=description,
            board=board,
            ground_truth=ground_truth,
            clues=clues,
            initial_revealed=init_rev,
            allow_inconsistent=allow_inconsistent,
        )

    @classmethod
    def load_file(cls, path: str | Path) -> SecretPuzzleData:
        p = Path(path)
        with p.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return cls.from_dict(data)

    @staticmethod
    def save_file(puzzle: SecretPuzzleData, path: str | Path) -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        with p.open("w", encoding="utf-8") as fh:
            json.dump(puzzle.to_dict(), fh, indent=2, ensure_ascii=False)
