import os
import re
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from . import auth, chat
from .database import Base, Booking, Night, Property, begin_write, engine, session
from .imports import load_rentals
from .management import Listing, StayUpdate, update_stay
from .service import active_slots, calendar_bounds, catalog, reserve, seed, serialize_booking


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        begin_write(db)
        if db.scalar(select(Property.id).limit(1)) is None:
            seed(db)
        else:
            load_rentals(db)
        db.commit()
    if not auth.DEMO_MODE and not os.getenv("HOST_KEY"):
        print(f"Пароль хозяина на этот запуск: {auth.HOST_KEY}", flush=True)
    yield


app = FastAPI(title="Умное бронирование", lifespan=lifespan)


host = APIRouter(prefix="/api/host", dependencies=[Depends(auth.require_host)])


class Reservation(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    guestName: str = Field(min_length=2, max_length=80)
    phone: str = Field(max_length=24)
    checkIn: date
    checkOut: date
    startHour: int | None = Field(None, ge=0, le=23, strict=True)
    endHour: int | None = Field(None, ge=1, le=24, strict=True)
    expectedTotal: int
    expectedPrepay: int

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value):
        phone = re.sub(r"[ ()-]", "", value)
        if not re.fullmatch(r"\+996[0-9]{9}", phone):
            raise ValueError("Нужен номер +996 XXX XXX XXX")
        return phone


class Settings(BaseModel):
    prepayPercent: Literal[0, 10, 20, 30] | None = None
    hourlyPrice: int | None = Field(None, ge=1, le=1000000)
    applyPrice: bool = False
    weekdayPrice: int | None = Field(None, ge=1, le=1000000)
    weekendPrice: int | None = Field(None, ge=1, le=1000000)


def locked_property(property_id: int, db: Session = Depends(session)):
    begin_write(db)
    if not (prop := db.get(Property, property_id)):
        raise HTTPException(404, "Объект не найден.")
    return prop


@app.get("/api/properties")
def listings(db: Session = Depends(session)):
    db.execute(text("BEGIN"))
    return {**catalog(db), "publicDemo": auth.DEMO_MODE}


@app.post("/api/properties/{property_id}/bookings", status_code=201)
def book(body: Reservation, x_guest_key: str = Header(default=""), prop=Depends(locked_property), db: Session = Depends(session)):
    booking = reserve(db, prop, body)
    result = serialize_booking(booking)
    if x_guest_key:
        result["chatId"] = chat.attach_booking(db, booking, x_guest_key)
    db.commit()
    return result


@host.get("/properties")
def dashboard(db: Session = Depends(session)):
    db.execute(text("BEGIN"))
    return catalog(db, host=True)


@host.post("/properties", status_code=201)
def publish(body: Listing, db: Session = Depends(session)):
    begin_write(db)
    category = "Квартира" if body.type == "apartment" else "Коттедж или гостевой дом"
    info = dict(title=body.title, tabName=body.title, categoryLabel=category, region=body.region,
                locationText=f"{body.region}, {body.location}", type=body.type,
                description=body.description, photos=[body.photo], tags=[category], amenities=[category],
                suggestedPrice=body.weekday, priceHint="Исходная цена объявления.")
    if body.coords is not None:
        info.update(lat=body.coords[0], lng=body.coords[1])
    prop = Property(description_data=info, weekday=body.weekday, weekend=body.weekend, prepay=body.prepay)
    db.add(prop)
    db.flush()
    result = {"id": prop.id}
    db.commit()
    return result


@host.patch("/properties/{property_id}")
def settings(body: Settings, prop=Depends(locked_property), db: Session = Depends(session)):
    if body.prepayPercent is not None:
        prop.prepay = body.prepayPercent
    if body.weekdayPrice is not None:
        prop.weekday = body.weekdayPrice
        prop.applied = False
    if body.weekendPrice is not None:
        prop.weekend = body.weekendPrice
    if body.hourlyPrice is not None:
        prop.description_data = dict(prop.description_data, hourlyPrice=body.hourlyPrice)
    if body.applyPrice:
        prop.weekday = prop.description_data["suggestedPrice"]
        prop.weekend = max(prop.weekend, prop.weekday)
        prop.applied = True
    db.commit()
    return {"ok": True}


@host.put("/properties/{property_id}/calendar/{day}")
def calendar(day: date, closed: bool, prop=Depends(locked_property), db: Session = Depends(session)):
    today, last = calendar_bounds()
    if not today < day < last:
        raise HTTPException(422, "Дата вне календаря.")
    if closed and db.scalar(active_slots().where(Booking.property_id == prop.id, Booking.arrival == day)):
        raise HTTPException(409, "В этот день есть почасовые брони.")
    night = db.get(Night, (prop.id, day))
    if night and night.kind != "manual":
        raise HTTPException(409, "Эта ночь уже занята гостем.")
    if closed and not night:
        db.add(Night(property_id=prop.id, day=day, kind="manual"))
    elif not closed and night:
        db.delete(night)
    db.commit()
    return {"ok": True}


@host.patch("/bookings/{booking_id}")
def manage_booking(booking_id: int, body: StayUpdate, db: Session = Depends(session)):
    return update_stay(db, booking_id, body)


@host.post("/properties/{property_id}/bookings", status_code=201)
def manual_booking(body: Reservation, prop=Depends(locked_property), db: Session = Depends(session)):
    result = serialize_booking(reserve(db, prop, body, allow_today=True))
    db.commit()
    return result


@host.post("/reset")
def reset(db: Session = Depends(session)):
    begin_write(db)
    seed(db)
    db.commit()
    return {"ok": True}


app.include_router(host)
app.include_router(chat.router)
app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[2] / "frontend", html=True))
