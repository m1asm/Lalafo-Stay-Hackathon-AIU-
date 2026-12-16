from fastapi import HTTPException
from sqlalchemy import delete, select

from .chat import add_message
from .database import begin_write
from .models import Booking, Chat, Message, Night, Stay
from .schemas import StayUpdate
from .service import calendar_bounds, local_now


def update_stay(db, booking_id: int, body: StayUpdate):
    begin_write(db)
    booking = db.get(Booking, booking_id)
    if not booking:
        raise HTTPException(404, "Бронь не найдена.")
    stay = db.get(Stay, booking_id)
    if not stay:
        stay = Stay(booking_id=booking_id, status="reserved")
        db.add(stay)
    card = db.scalar(select(Message).filter_by(booking_id=booking_id))
    paid = stay.deposit_received or (card and card.payment == "confirmed")
    today, _ = calendar_bounds()
    event = None
    can_arrive = booking.arrival <= today < booking.departure
    can_depart = today >= booking.departure
    if slot := booking.slot:
        hour = local_now().hour
        can_arrive = booking.arrival == today and slot.start <= hour < slot.end
        can_depart = today > booking.arrival or (today == booking.arrival and hour >= slot.end)
    if body.action == "note":
        stay.note = body.note.strip()
    elif stay.status == "reserved" and body.action == "cancel":
        stay.status = "cancelled"
        if slot:
            slot.cancelled = 1
        db.execute(delete(Night).where(Night.booking_id == booking_id))
        if card:
            card.payment = "cancelled"
        event = "Хозяин отменил бронь. Если была предоплата, обсудите возврат напрямую."
    elif body.action == "confirm" and stay.status == "reserved" and booking.prepay and not paid:
        stay.deposit_received = 1
        if card:
            card.payment = "confirmed"
        event = "Хозяин подтвердил получение предоплаты."
    elif body.action == "arrive" and stay.status == "reserved" and can_arrive:
        if booking.prepay and not paid:
            raise HTTPException(409, "Сначала подтвердите получение предоплаты.")
        stay.status = "in_house"
        event = "Заезд отмечен."
    elif body.action == "depart" and stay.status == "in_house" and can_depart:
        stay.status = "completed"
        event = "Выезд отмечен."
    else:
        raise HTTPException(409, "Действие недоступно. Проверьте даты и статус брони.")
    if event and card:
        add_message(db, db.get(Chat, card.chat_id), "system", f"Бронь №{booking_id} · {event}")
    db.commit()
    return {"ok": True}
