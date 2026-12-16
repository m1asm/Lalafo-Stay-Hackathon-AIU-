import os
from pathlib import Path

from sqlalchemy import JSON, Column, Date, ForeignKey, Integer, String, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, relationship

from .auth import DEMO_MODE

DB_PATH = Path(__file__).resolve().parents[1] / "booking.sqlite3"
# Never expose an existing private database through the public demo.
if DEMO_MODE:
    DB_PATH = DB_PATH.with_name("public-demo.sqlite3")
    db_url = f"sqlite:///{DB_PATH}"
else:
    db_url = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH}")

engine = create_engine(db_url,
                       connect_args={"check_same_thread": False, "timeout": 10})


@event.listens_for(engine, "connect")
def configure_sqlite(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")


class Base(DeclarativeBase):
    pass


class Property(Base):
    __tablename__ = "properties"
    id = Column(Integer, primary_key=True)
    description_data = Column(JSON, nullable=False)
    weekday = Column(Integer, nullable=False)
    weekend = Column(Integer, nullable=False)
    prepay = Column(Integer, nullable=False)
    applied = Column(Integer, nullable=False, default=0)


class HourSlot(Base):
    __tablename__ = "hour_slots"
    booking_id = Column(ForeignKey("bookings.id"), primary_key=True)
    start = Column(Integer, nullable=False)
    end = Column(Integer, nullable=False)
    cancelled = Column(Integer, default=0, nullable=False)


class Booking(Base):
    slot = relationship(HourSlot, uselist=False, lazy="joined")
    __tablename__ = "bookings"
    id = Column(Integer, primary_key=True)
    property_id = Column(ForeignKey("properties.id"), nullable=False)
    name = Column(String(80), nullable=False)
    phone = Column(String(24), nullable=False)
    arrival = Column(Date, nullable=False)
    departure = Column(Date, nullable=False)
    total = Column(Integer, nullable=False)
    prepay = Column(Integer, nullable=False)


class Night(Base):
    """One row per unavailable night, including manual closures."""
    __tablename__ = "nights"
    property_id = Column(ForeignKey("properties.id"), primary_key=True)
    day = Column(Date, primary_key=True)
    kind = Column(String, nullable=False)
    booking_id = Column(ForeignKey("bookings.id"))


def session():
    with Session(engine) as db:
        yield db


def begin_write(db):
    # Reserve the SQLite writer before checking availability and prices.
    db.execute(text("BEGIN IMMEDIATE"))


class Chat(Base):
    __tablename__ = "chats"
    id = Column(Integer, primary_key=True)
    property_id = Column(ForeignKey("properties.id"), nullable=False)
    guest_hash = Column(String(64), nullable=False, index=True)


class Message(Base):
    __tablename__ = "messages"
    id = Column(Integer, primary_key=True)
    chat_id = Column(ForeignKey("chats.id"), nullable=False, index=True)
    sender = Column(String, nullable=False)
    content = Column(String(1500), nullable=False)
    created = Column(Integer, nullable=False)
    booking_id = Column(ForeignKey("bookings.id"), unique=True)
    payment = Column(String)


class Stay(Base):
    """Owner-only state for a reservation, including pre-existing bookings."""
    __tablename__ = "stay_management"
    booking_id = Column(ForeignKey("bookings.id"), primary_key=True)
    status = Column(String, nullable=False, default="reserved")
    note = Column(String(1500), nullable=False, default="")
    deposit_received = Column(Integer, nullable=False, default=0)
