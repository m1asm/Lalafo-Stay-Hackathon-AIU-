import json
from datetime import date
from pathlib import Path

from sqlalchemy import delete

from .imports import load_rentals
from .models import Booking, Chat, HourSlot, Message, Night, Property, Stay
from .service import stay_days


def seed(db):
    for model in (Stay, Message, Chat, Night, HourSlot, Booking, Property):
        db.execute(delete(model))
    data = json.loads(Path(__file__).with_name("listings.json").read_text(encoding="utf8"))
    for item in data:
        bookings = item.pop("bookings")
        busy = set(map(date.fromisoformat, item.pop("busyDates")))
        closed = item.pop("manualClosedDates")
        prop = Property(
            id=item.pop("id"),
            weekday=item.pop("weekdayPrice"),
            weekend=item.pop("weekendPrice"),
            prepay=item.pop("prepayPercent"),
            applied=item.pop("priceApplied"),
            description_data=item,
        )
        db.add(prop)
        db.flush()
        for row in bookings:
            booking = Booking(
                id=row["id"],
                property_id=prop.id,
                name=row["guestName"],
                phone=row["phone"],
                arrival=date.fromisoformat(row["checkIn"]),
                departure=date.fromisoformat(row["checkOut"]),
                total=row["total"],
                prepay=row["prepayPercent"],
            )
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
