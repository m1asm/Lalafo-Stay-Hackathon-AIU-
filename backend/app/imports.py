"""Install the public rental snapshot without changing existing owner data."""

import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import begin_write, engine
from .models import Property

# Approximate locality centres for the original ten fictional examples only.
DEMO_CENTRES = {
    "Бишкек": (42.875, 74.604),
    "Бостери": (42.662, 77.189),
    "Чолпон-Ата": (42.650, 77.085),
    "Каракол": (42.478, 78.396),
    "Тамга": (42.151, 77.537),
}


def load_rentals(db):
    db.flush()
    existing = set()
    for p in db.scalars(select(Property)):
        info = p.description_data
        if info.get("sourceId"):
            existing.add(info["sourceId"])
        elif p.id <= 10 and "lat" not in info:
            for name, (lat, lng) in DEMO_CENTRES.items():
                if name in info["locationText"]:
                    p.description_data = dict(info, lat=lat, lng=lng, city=name, cityCentre=True)
                    break

    snapshot = json.loads(Path(__file__).with_name("lalafo.json").read_text(encoding="utf8"))
    count = 0
    for row in snapshot:
        if row["sourceId"] in existing:
            continue
        price = row.pop("rate")
        row.update(suggestedPrice=price, priceHint="Демо-тариф при импорте с Lalafo.")
        db.add(Property(description_data=row, weekday=price, weekend=price, prepay=0))
        existing.add(row["sourceId"])
        count += 1
    db.flush()
    return count


if __name__ == "__main__":
    with Session(engine) as session:
        begin_write(session)
        added = load_rentals(session)
        session.commit()
        print(f"Добавлено объявлений: {added}")
