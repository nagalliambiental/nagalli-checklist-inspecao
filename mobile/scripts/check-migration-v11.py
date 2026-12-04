"""Teste da migração v10 -> v11 sem apagar dados."""

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ROUTE = ROOT / "docs" / "rota_cbb_curitiba.json"


def migrate_v11(db: sqlite3.Connection) -> None:
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS routes (
          id TEXT PRIMARY KEY NOT NULL,
          empreendimento_id TEXT NOT NULL REFERENCES empreendimentos(id),
          template_id TEXT NOT NULL REFERENCES templates(id),
          name TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          active INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS route_stops (
          id TEXT PRIMARY KEY NOT NULL,
          route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
          position INTEGER NOT NULL,
          point_ref INTEGER NOT NULL,
          name TEXT NOT NULL,
          x REAL NOT NULL,
          y REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS route_stop_areas (
          stop_id TEXT NOT NULL REFERENCES route_stops(id) ON DELETE CASCADE,
          area_id TEXT NOT NULL,
          area_name TEXT NOT NULL,
          position INTEGER NOT NULL,
          confirmed INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (stop_id, area_id)
        );
        ALTER TABLE inspections ADD COLUMN route_id TEXT;
        ALTER TABLE inspections ADD COLUMN route_version INTEGER;
        ALTER TABLE inspections ADD COLUMN started_at TEXT;
        ALTER TABLE inspections ADD COLUMN finished_at TEXT;
        ALTER TABLE inspection_areas ADD COLUMN stop_position INTEGER;
        ALTER TABLE inspection_areas ADD COLUMN stop_name TEXT;
        ALTER TABLE inspection_areas ADD COLUMN visited_at TEXT;
        """
    )


def main() -> None:
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(
        """
        CREATE TABLE empreendimentos (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER DEFAULT 1
        );
        CREATE TABLE templates (
          id TEXT PRIMARY KEY, company_id TEXT NOT NULL, name TEXT NOT NULL
        );
        CREATE TABLE inspections (
          id TEXT PRIMARY KEY, template_id TEXT NOT NULL, company_name TEXT,
          status TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
        );
        CREATE TABLE inspection_areas (
          inspection_id TEXT NOT NULL, area_id TEXT NOT NULL,
          area_name TEXT NOT NULL, position INTEGER DEFAULT 0,
          PRIMARY KEY (inspection_id, area_id)
        );
        CREATE TABLE action_items (
          id TEXT PRIMARY KEY, type TEXT NOT NULL, inspection_id TEXT NOT NULL,
          item_id TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
        );
        """
    )
    db.execute("INSERT INTO empreendimentos VALUES ('emp-cbb', 'CBB Curitiba', 1)")
    db.execute("INSERT INTO templates VALUES ('seed-template', 'seed-company', 'Checklist CBB')")
    db.execute(
        "INSERT INTO inspections VALUES ('insp-1', 'seed-template', 'CBB Curitiba', 'completed', 10, 20)"
    )
    db.execute(
        "INSERT INTO inspection_areas VALUES ('insp-1', 'seed-area-0', 'RECEPÇÃO', 0)"
    )
    db.execute(
        "INSERT INTO action_items VALUES ('action-1', 'NC', 'insp-1', 'item-1', 10, 20)"
    )

    before = {
        "inspection": db.execute("SELECT id, status FROM inspections").fetchall(),
        "areas": db.execute("SELECT inspection_id, area_id, area_name FROM inspection_areas").fetchall(),
        "actions": db.execute("SELECT id, type FROM action_items").fetchall(),
    }

    migrate_v11(db)

    after = {
        "inspection": db.execute("SELECT id, status FROM inspections").fetchall(),
        "areas": db.execute("SELECT inspection_id, area_id, area_name FROM inspection_areas").fetchall(),
        "actions": db.execute("SELECT id, type FROM action_items").fetchall(),
    }
    assert before == after, (before, after)

    route = json.loads(ROUTE.read_text(encoding="utf-8"))
    assert route["inicio"] == 1
    assert route["fim"] == 11
    assert len(route["paradas"]) == 11
    assert route["paradas"][0]["nome"].startswith("Portaria")
    assert not route["paradas"][-1]["nome"].startswith("Portaria")
    assert sum(len(stop["areas"]) for stop in route["paradas"]) == 19

    db.execute(
        """INSERT INTO routes
           (id, empreendimento_id, template_id, name, version, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)""",
        ("route_cbb_curitiba_v1", "emp-cbb", "seed-template", "Inspeção CBB Curitiba", 1, 100, 100),
    )
    for stop in route["paradas"]:
        stop_id = f"route_cbb_curitiba_v1_stop_{stop['ordem']}"
        db.execute(
            """INSERT INTO route_stops
               (id, route_id, position, point_ref, name, x, y)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                stop_id,
                "route_cbb_curitiba_v1",
                stop["ordem"],
                stop["ponto"],
                stop["nome"],
                stop["x"],
                stop["y"],
            ),
        )
        for position, area in enumerate(stop["areas"]):
            db.execute(
                """INSERT INTO route_stop_areas
                   (stop_id, area_id, area_name, position, confirmed)
                   VALUES (?, ?, ?, ?, ?)""",
                (
                    stop_id,
                    area["areaId"],
                    area["nome"],
                    position,
                    int(area["posicaoConfirmada"]),
                ),
            )

    assert db.execute("SELECT COUNT(*) FROM routes").fetchone()[0] == 1
    assert db.execute("SELECT COUNT(*) FROM route_stops").fetchone()[0] == 11
    assert db.execute("SELECT COUNT(*) FROM route_stop_areas").fetchone()[0] == 19
    assert db.execute("SELECT COUNT(*) FROM route_stop_areas WHERE confirmed = 0").fetchone()[0] > 0
    print("OK: migração v10->v11 preservou dados e a rota CBB foi validada.")


if __name__ == "__main__":
    main()
