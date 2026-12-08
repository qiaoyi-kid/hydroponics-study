"""Exercise the allocation query with the production D1 compound-SELECT limit."""
import json
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = (root / "src/api.mjs").read_text(encoding="utf-8-sig")
statement = "INSERT OR IGNORE INTO participants" + source.split(
    "INSERT OR IGNORE INTO participants", 1
)[1].split("LIMIT 1", 1)[0] + "LIMIT 1"
conditions = [
    "S-slow", "S-medium", "S-fast",
    "C-slow", "C-medium", "C-fast",
]
with sqlite3.connect(":memory:") as db:
    db.setlimit(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT, 5)
    db.executescript((root / "drizzle/0000_participants.sql").read_text(encoding="utf-8-sig"))
    for index in range(60):
        db.execute(statement, (
            f"TEST{index}", f"TOKEN{index}", index, json.dumps(conditions)
        ))
    counts = db.execute(
        "SELECT COUNT(*) FROM participants GROUP BY condition"
    ).fetchall()
    assert len(counts) == 6
    assert all(count == 10 for count, in counts)
print("PASS: six balanced groups under the D1 compound-SELECT limit")
