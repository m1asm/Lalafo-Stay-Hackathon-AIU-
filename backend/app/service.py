import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import delete, select

from .imports import load_rentals
from .database import Booking, HourSlot, Chat, Message, Night, Property, Stay


def calendar_bounds():
    today = datetime.now(ZoneInfo("Asia/Bishkek")).date()
    month = today.month + 2
    last = date(today.year + month // 12, month % 12 + 1, 1) - timedelta(days=1)
    return today, last


def stay_days(start, end):
    return [start + timedelta(days=i) for i in range((end - start).days)]


def seed(db):
    for model in (Stay, Message, Chat, Night, HourSlot, Booking, Property):
        db.execute(delete(model))
    data = json.loads(Path(__file__).with_name("listings.json").read_text(encoding="utf8"))
    for item in data:
        bookings = item.pop("bookings")
        busy = set(map(date.fromisoformat, item.pop("busyDates")))
        closed = item.pop("manualClosedDates")
        prop = Property(id=item.pop("id"), weekday=item.pop("weekdayPrice"),
                        weekend=item.pop("weekendPrice"), prepay=item.pop("prepayPercent"),
                        applied=item.pop("priceApplied"), description_data=item)
        db.add(prop)
        db.flush()
        for row in bookings:
            booking = Booking(id=row["id"], property_id=prop.id, name=row["guestName"],
                              phone=row["phone"], arrival=date.fromisoformat(row["checkIn"]),
                              departure=date.fromisoformat(row["checkOut"]),
                              total=row["total"], prepay=row["prepayPercent"])
            db.add(booking)
            db.flush()
            for day in stay_days(booking.arrival, booking.departure):
                busy.discard(day)
                db.add(Night(property_id=prop.id, day=day, kind="booking", booking_id=booking.id))
        for day in busy:
            db.add(Night(property_id=prop.id, day=day, kind="external"))
        for day in closed:
            db.add(Night(property_id=prop.id, day=date.fromisoformat(day), kind="manual"))

    load_rentals(db)


def local_now():
    return datetime.now(ZoneInfo("Asia/Bishkek"))


def hourly_rate(prop):
    return prop.description_data.get("hourlyPrice", ((prop.weekday + 399) // 400) * 50)


def active_slots():
    return select(HourSlot).join(Booking).where(HourSlot.cancelled == 0)


def serialize_booking(b):
    parts = b.name.split()
    return dict(startHour=b.slot.start if b.slot else None, endHour=b.slot.end if b.slot else None,
                id=b.id, guestName=b.name, phone=b.phone,
                shortName=parts[0] + (f" {parts[1][0]}." if len(parts) > 1 else ""),
                checkIn=b.arrival, checkOut=b.departure, nights=(b.departure-b.arrival).days,
                total=b.total, prepayPercent=b.prepay, prepayAmount=(b.total*b.prepay+50)//100)


def catalog(db, host=False):
    today, last = calendar_bounds()
    result = {}
    for p in db.scalars(select(Property).order_by(Property.id)):
        result[p.id] = dict(**p.description_data, id=p.id, weekdayPrice=p.weekday,
                            weekendPrice=p.weekend, prepayPercent=p.prepay,
                            priceApplied=bool(p.applied), busyDates=[], manualClosedDates=[], bookings=[])
        result[p.id].update(hourlyPrice=hourly_rate(p), busyHours={})
    first = today - timedelta(days=365) if host else today
    for n in db.scalars(select(Night).where(Night.day >= first, Night.day <= last)):
        key = "manualClosedDates" if n.kind == "manual" else "busyDates"
        result[n.property_id][key].append(n.day)
    for slot, pid, day in db.execute(active_slots().add_columns(Booking.property_id, Booking.arrival)
                                     .where(Booking.arrival >= first, Booking.arrival < last)
                                     .order_by(HourSlot.start)):
        result[pid]["busyHours"].setdefault(day.isoformat(), []).append([slot.start, slot.end])
    if host:
        stays = {s.booking_id: s for s in db.scalars(select(Stay))}
        cards = {m.booking_id: m for m in db.scalars(select(Message).where(Message.booking_id.is_not(None)))}
        for b in db.scalars(select(Booking).order_by(Booking.id.desc())):
            data = serialize_booking(b)
            stay = stays.get(b.id)
            data.update(status=stay.status if stay else "reserved", note=stay.note if stay else "",
                        payment="waiting" if b.prepay and not (stay and stay.deposit_received) else "confirmed")
            if card := cards.get(b.id):
                data.update(chatId=card.chat_id, payment=card.payment)
            result[b.property_id]["bookings"].append(data)
    return dict(today=today, currentHour=local_now().hour, lastDay=last, properties=list(result.values()))


def reserve(db, prop, request, allow_today=False):
    today, last = calendar_bounds()
    start, end = request.startHour, request.endHour
    hourly = start is not None or end is not None
    if hourly:
        if (start is None or end is None or start >= end or request.checkIn != request.checkOut
                or not today <= request.checkIn < last):
            raise HTTPException(422, "Выберите часы в пределах одного дня.")
        if request.checkIn == today and start <= local_now().hour:
            raise HTTPException(422, "Время начала уже прошло.")
        days = [request.checkIn]
        total = hourly_rate(prop) * (end - start)
    else:
        earliest = today if allow_today else today + timedelta(days=1)
        if not earliest <= request.checkIn < request.checkOut <= last:
            raise HTTPException(422, "Проверьте даты заезда и выезда.")
        days = stay_days(request.checkIn, request.checkOut)
        total = sum(prop.weekend if d.weekday() in (4, 5) else prop.weekday for d in days)

    slots = active_slots().where(Booking.property_id == prop.id, Booking.arrival.in_(days))
    if hourly:
        slots = slots.where(HourSlot.start < end, HourSlot.end > start)
    occupied = db.scalar(select(Night).where(Night.property_id == prop.id, Night.day.in_(days)))
    if occupied or db.scalar(slots):
        raise HTTPException(409, "Это время уже занято. Выберите другой период.")
    if (total, prop.prepay) != (request.expectedTotal, request.expectedPrepay):
        raise HTTPException(409, "Условия изменились. Проверьте новую сумму и предоплату.")
    booking = Booking(property_id=prop.id, name=request.guestName, phone=request.phone,
                      arrival=request.checkIn, departure=request.checkOut,
                      total=total, prepay=prop.prepay)
    if hourly:
        booking.slot = HourSlot(start=start, end=end)
    db.add(booking)
    db.flush()
    if hourly:
        return booking
    db.add_all(Night(property_id=prop.id, day=d, kind="booking", booking_id=booking.id)
               for d in days)
    return booking
