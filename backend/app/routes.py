from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import text

from . import auth, chat
from .database import begin_write
from .dependencies import Database
from .management import update_stay
from .models import Booking, Night, Property
from .schemas import Listing, Reservation, Settings, StayUpdate
from .seed import seed
from .service import active_slots, calendar_bounds, catalog, reserve, serialize_booking

guest = APIRouter(prefix="/api", tags=["Гость"])
host = APIRouter(prefix="/api/host", tags=["Хозяин"], dependencies=[Depends(auth.require_host)])


def locked_property(property_id: int, db: Database):
    begin_write(db)
    if not (prop := db.get(Property, property_id)):
        raise HTTPException(404, "Объект не найден.")
    return prop


LockedProperty = Annotated[Property, Depends(locked_property)]


@guest.get("/properties")
def listings(db: Database):
    db.execute(text("BEGIN"))
    return {**catalog(db), "publicDemo": auth.DEMO_MODE}


@guest.post("/properties/{property_id}/bookings", status_code=201)
def book(
    body: Reservation,
    prop: LockedProperty,
    db: Database,
    x_guest_key: str = Header(default=""),
):
    booking = reserve(db, prop, body)
    result = serialize_booking(booking)
    if x_guest_key:
        result["chatId"] = chat.attach_booking(db, booking, x_guest_key)
    db.commit()
    return result


@host.get("/properties")
def dashboard(db: Database):
    db.execute(text("BEGIN"))
    return catalog(db, host=True)


@host.post("/properties", status_code=201)
def publish(body: Listing, db: Database):
    begin_write(db)
    category = "Квартира" if body.type == "apartment" else "Коттедж или гостевой дом"
    info = {
        "title": body.title,
        "tabName": body.title,
        "categoryLabel": category,
        "region": body.region,
        "locationText": f"{body.region}, {body.location}",
        "type": body.type,
        "description": body.description,
        "photos": [body.photo],
        "tags": [category],
        "amenities": [category],
        "suggestedPrice": body.weekday,
        "priceHint": "Исходная цена объявления.",
    }
    if body.coords is not None:
        info.update(lat=body.coords[0], lng=body.coords[1])
    prop = Property(
        description_data=info, weekday=body.weekday, weekend=body.weekend, prepay=body.prepay
    )
    db.add(prop)
    db.flush()
    result = {"id": prop.id}
    db.commit()
    return result


@host.patch("/properties/{property_id}")
def settings(body: Settings, prop: LockedProperty, db: Database):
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
def calendar(day: date, closed: bool, prop: LockedProperty, db: Database):
    today, last = calendar_bounds()
    if not today < day < last:
        raise HTTPException(422, "Дата вне календаря.")
    if closed and db.scalar(
        active_slots().where(Booking.property_id == prop.id, Booking.arrival == day)
    ):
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
def manage_booking(booking_id: int, body: StayUpdate, db: Database):
    return update_stay(db, booking_id, body)


@host.post("/properties/{property_id}/bookings", status_code=201)
def manual_booking(body: Reservation, prop: LockedProperty, db: Database):
    result = serialize_booking(reserve(db, prop, body, allow_today=True))
    db.commit()
    return result


@host.post("/reset")
def reset(db: Database):
    begin_write(db)
    seed(db)
    db.commit()
    return {"ok": True}
