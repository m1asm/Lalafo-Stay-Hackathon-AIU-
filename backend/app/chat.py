import hashlib
import re
import time
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select

from .auth import require_host
from .database import begin_write
from .dependencies import Database
from .models import Booking, Chat, Message, Property
from .service import serialize_booking

router = APIRouter(prefix="/api/chats", tags=["Чаты"])


def guest_hash(key):
    if not re.fullmatch("[a-f0-9]{64}", key):
        raise HTTPException(401, "Не найден ключ гостя.")
    return hashlib.sha256(key.encode()).hexdigest()


def actor(x_guest_key: str = Header(default=""), x_host_key: str = Header(default="")):
    if x_host_key:
        require_host(x_host_key)
        return None
    return guest_hash(x_guest_key)


ChatOwner = Annotated[str | None, Depends(actor)]


def get_or_create(db, property_id, owner):
    chat = db.scalar(select(Chat).filter_by(property_id=property_id, guest_hash=owner))
    if not chat:
        chat = Chat(property_id=property_id, guest_hash=owner)
        db.add(chat)
        db.flush()
    return chat


def add_message(db, chat, sender, content, **fields):
    db.add(
        Message(chat_id=chat.id, sender=sender, content=content, created=int(time.time()), **fields)
    )


def attach_booking(db, booking, key):
    chat = get_or_create(db, booking.property_id, guest_hash(key))
    add_message(
        db,
        chat,
        "system",
        f"Бронь №{booking.id}",
        booking_id=booking.id,
        payment="waiting" if booking.prepay else "confirmed",
    )
    return chat.id


def accessible(db, chat_id, owner):
    chat = db.get(Chat, chat_id)
    if not chat or (owner is not None and owner != chat.guest_hash):
        raise HTTPException(404, "Диалог не найден.")
    return chat


class Text(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=1500)


@router.post("/open/{property_id}")
def start(property_id: int, owner: ChatOwner, db: Database):
    if owner is None:
        raise HTTPException(403, "Диалог начинает гость.")
    begin_write(db)
    if not db.get(Property, property_id):
        raise HTTPException(404, "Объявление не найдено.")
    result = {"id": get_or_create(db, property_id, owner).id}
    db.commit()
    return result


@router.get("")
def inbox(owner: ChatOwner, db: Database):
    latest = (
        select(Message.chat_id, func.max(Message.id).label("last"))
        .group_by(Message.chat_id)
        .subquery()
    )
    query = (
        select(Chat, Message)
        .outerjoin(latest, latest.c.chat_id == Chat.id)
        .outerjoin(Message, Message.id == latest.c.last)
        .order_by(Message.id.desc(), Chat.id.desc())
    )
    query = query.where(Chat.guest_hash == owner) if owner else query.where(Message.id.is_not(None))
    booked = select(Message.chat_id).where(Message.booking_id.is_not(None))
    if owner:
        booked = booked.join(Chat).where(Chat.guest_hash == owner)
    booked_ids = set(db.scalars(booked))
    return [
        {
            "id": c.id,
            "booked": c.id in booked_ids,
            "created": m.created if m else None,
            "propertyId": c.property_id,
            "preview": m.content if m else "Начните диалог",
            "last": m.id if m else 0,
            "sender": m.sender if m else "",
        }
        for c, m in db.execute(query)
    ]


@router.get("/notifications")
def notifications(owner: ChatOwner, db: Database):
    query = select(Message).join(Chat).where(Message.sender == "system")
    if owner:
        query = query.where(Chat.guest_hash == owner)
    return [
        {"chatId": m.chat_id, "text": m.content, "created": m.created}
        for m in db.scalars(query.order_by(Message.id.desc()).limit(100))
    ]


@router.get("/{chat_id}")
def history(chat_id: int, owner: ChatOwner, db: Database):
    accessible(db, chat_id, owner)
    rows = db.execute(
        select(Message, Booking)
        .outerjoin(Booking, Message.booking_id == Booking.id)
        .where(Message.chat_id == chat_id)
        .order_by(Message.id)
    )
    return [
        {
            "id": m.id,
            "sender": m.sender,
            "text": m.content,
            "created": m.created,
            "booking": serialize_booking(b) if b else None,
            "payment": m.payment,
        }
        for m, b in rows
    ]


@router.post("/{chat_id}", status_code=201)
def send(chat_id: int, body: Text, owner: ChatOwner, db: Database):
    begin_write(db)
    chat = accessible(db, chat_id, owner)
    add_message(db, chat, "guest" if owner else "host", body.text)
    db.commit()
    return {"ok": True}


@router.post("/{chat_id}/payment/{booking_id}")
def payment(chat_id: int, booking_id: int, owner: ChatOwner, db: Database):
    begin_write(db)
    chat = accessible(db, chat_id, owner)
    card = db.scalar(select(Message).filter_by(chat_id=chat.id, booking_id=booking_id))
    if not card:
        raise HTTPException(404, "Бронь не найдена.")
    if card.payment in ("confirmed", "cancelled") or (owner and card.payment != "waiting"):
        raise HTTPException(409, "Статус уже изменился.")
    card.payment = "reported" if owner else "confirmed"
    event = (
        "Гость сообщил о переводе. Ожидается проверка хозяином."
        if owner
        else "Хозяин подтвердил получение предоплаты."
    )
    add_message(db, chat, "system", f"Бронь №{booking_id} · {event}")
    db.commit()
    return {"payment": card.payment}
