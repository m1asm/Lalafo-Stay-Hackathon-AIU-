import re
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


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


class StayUpdate(BaseModel):
    action: Literal["confirm", "arrive", "depart", "cancel", "note"]
    note: str = Field(default="", max_length=1500)


class Listing(BaseModel):
    title: str = Field(min_length=3, max_length=80, pattern=r'^[^<>"\x00-\x1f]+$')
    location: str = Field(min_length=2, max_length=80, pattern=r'^[^<>"\x00-\x1f]+$')
    region: Literal[
        "Бишкек",
        "Иссык-Куль",
        "Ош",
        "Манас (Джалал-Абад)",
        "Токмак",
        "Кок-Джар",
        "Аламедин (ГЭС-2)",
    ]
    coords: (
        tuple[Annotated[float, Field(ge=39, le=44)], Annotated[float, Field(ge=69, le=81)]] | None
    ) = None
    type: Literal["apartment", "cottage"]
    photo: str = Field(max_length=1500, pattern=r"""^https://[^<>"'\s]+$""")
    description: str = Field(min_length=5, max_length=2000)
    weekday: int = Field(ge=1, le=1000000)
    weekend: int = Field(ge=1, le=1000000)
    prepay: Literal[0, 10, 20, 30]
