import os
from pathlib import Path

from sqlalchemy import (
    create_engine,
    event,
    text,
)
from sqlalchemy.orm import Session

from .auth import DEMO_MODE

DATA_DIR = Path(os.getenv("DATA_DIR", Path(__file__).resolve().parents[1]))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "booking.sqlite3"
# Never expose an existing private database through the public demo.
if DEMO_MODE:
    DB_PATH = DB_PATH.with_name("public-demo.sqlite3")
    db_url = f"sqlite:///{DB_PATH}"
else:
    db_url = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH}")

engine = create_engine(db_url, connect_args={"check_same_thread": False, "timeout": 10})


@event.listens_for(engine, "connect")
def configure_sqlite(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")


def session():
    with Session(engine) as db:
        yield db


def begin_write(db):
    # Reserve the SQLite writer before checking availability and prices.
    db.execute(text("BEGIN IMMEDIATE"))
