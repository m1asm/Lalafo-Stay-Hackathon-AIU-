from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from backend.app import database, main, models, service

AUTH = {"X-Host-Key": "test"}
BOOK = "/api/properties/1/bookings"
HOST = "/api/host/properties"
PROPERTY = HOST + "/1"


@pytest.fixture
def client(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path}/test.sqlite3")
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.setattr(main.auth, "DEMO_MODE", False)
    monkeypatch.setattr(main.auth, "HOST_KEY", "test")
    monkeypatch.setenv("HOST_KEY", "test")
    with TestClient(main.app) as api:
        yield api
    engine.dispose()


def request_data():
    today, _ = service.calendar_bounds()
    friday = today + timedelta(days=14 + (4 - today.weekday()) % 7)
    return {
        "guestName": "Тестовый Гость",
        "phone": "+996 555 111 222",
        "checkIn": friday.isoformat(),
        "checkOut": (friday + timedelta(days=3)).isoformat(),
        "expectedTotal": 9800,
        "expectedPrepay": 10,
    }


def test_privacy_and_reset(client):
    assert client.get(HOST).status_code == 401
    assert client.post("/api/host/reset").status_code == 401
    assert client.patch(PROPERTY, json={"prepayPercent": 0}).status_code == 401
    data = client.get("/api/properties").json()["properties"]
    assert len(data) == 110 and all(not p["bookings"] for p in data)
    assert len(client.get(HOST, headers=AUTH).json()["properties"][7]["bookings"]) == 2


def test_race_and_checkout(client):
    body = request_data()
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: client.post(BOOK, json=body), range(2)))
    assert sorted(r.status_code for r in results) == [201, 409]
    booking = next(r.json() for r in results if r.status_code == 201)
    assert booking["total"] == 9800 and booking["prepayAmount"] == 980
    nights = client.get("/api/properties").json()["properties"][0]["busyDates"]
    assert body["checkIn"] in nights and body["checkOut"] not in nights
    url = PROPERTY + "/calendar/" + body["checkIn"]
    assert client.put(url + "?closed=false", headers=AUTH).status_code == 409
    monday = date.fromisoformat(body["checkOut"])
    body.update(
        checkIn=monday.isoformat(),
        checkOut=(monday + timedelta(days=1)).isoformat(),
        expectedTotal=3000,
    )
    assert client.post(BOOK, json=body).status_code == 201


def test_manual_closure(client):
    body = request_data()
    url = PROPERTY + "/calendar/" + body["checkIn"]
    assert client.put(url + "?closed=true", headers=AUTH).is_success
    assert client.post(BOOK, json=body).status_code == 409
    assert client.put(url + "?closed=false", headers=AUTH).is_success
    assert client.post(BOOK, json=body).status_code == 201


def test_changed_terms_and_reset(client):
    body = request_data()
    assert client.patch(
        PROPERTY, headers=AUTH, json={"prepayPercent": 0, "applyPrice": True}
    ).is_success
    assert client.post(BOOK, json=body).status_code == 409
    body.update(expectedPrepay=0, expectedTotal=11400)
    assert client.post(BOOK, json=body).status_code == 201
    assert client.post("/api/host/reset", headers=AUTH).is_success
    assert client.post(BOOK, json=request_data()).status_code == 201


def test_invalid_input(client):
    body = request_data()
    for override in ({"phone": "1234567"}, {"guestName": " "}, {"checkOut": body["checkIn"]}):
        assert client.post(BOOK, json=body | override).status_code == 422
    assert client.post(BOOK, json=body | {"expectedTotal": 1}).status_code == 409


GUEST = {"X-Guest-Key": "a" * 64}
OTHER = {"X-Guest-Key": "b" * 64}


def test_private_conversation(client):
    chat = client.post("/api/chats/open/1", headers=GUEST).json()
    assert chat == client.post("/api/chats/open/1", headers=GUEST).json()
    url = f"/api/chats/{chat['id']}"
    assert client.post(url, headers=GUEST, json={"text": "  "}).status_code == 422
    assert client.post(url, headers=GUEST, json={"text": "Вопрос"}).is_success
    assert client.get("/api/chats", headers=OTHER).json() == []
    assert client.get(url, headers=OTHER).status_code == 404
    assert client.get(url, headers={"X-Host-Key": "wrong"}).status_code == 401
    assert client.post(url, headers=OTHER, json={"text": "Ответ"}).status_code == 404
    assert client.post(url, headers=AUTH, json={"text": "Ответ"}).is_success
    assert [m["sender"] for m in client.get(url, headers=GUEST).json()] == ["guest", "host"]


def test_direct_payment(client):
    booking = client.post(BOOK, headers=GUEST, json=request_data()).json()
    url = f"/api/chats/{booking['chatId']}/payment/{booking['id']}"
    assert client.post(url, headers=OTHER).status_code == 404
    assert client.post(url, headers=GUEST).json()["payment"] == "reported"
    assert client.post(url, headers=GUEST).status_code == 409
    assert client.post(url, headers=AUTH).json()["payment"] == "confirmed"
    assert client.post(url, headers=GUEST).status_code == 409
    data = client.get(HOST, headers=AUTH).json()["properties"][0]["bookings"]
    assert data[0]["payment"] == "confirmed"
    assert client.post("/api/host/reset", headers=AUTH).is_success
    assert client.get("/api/chats", headers=GUEST).json() == []


def test_no_deposit(client):
    client.patch(PROPERTY, headers=AUTH, json={"prepayPercent": 0})
    booking = client.post(BOOK, headers=GUEST, json=request_data() | {"expectedPrepay": 0}).json()
    url = f"/api/chats/{booking['chatId']}"
    assert client.get(url, headers=GUEST).json()[0]["payment"] == "confirmed"
    assert client.post(url + f"/payment/{booking['id']}", headers=AUTH).status_code == 409


def test_stay_management_and_privacy(client):
    body = request_data()
    created = client.post(BOOK, headers=GUEST, json=body).json()
    url = "/api/host/bookings/" + str(created["id"])
    assert client.patch(url, json={"action": "cancel"}).status_code == 401
    assert client.patch(url, headers=AUTH, json={"action": "arrive"}).status_code == 409
    assert client.patch(url, headers=AUTH, json={"action": "note", "note": "private"}).is_success
    assert client.patch(url, headers=AUTH, json={"action": "confirm"}).is_success
    chat_url = "/api/chats/" + str(created["chatId"])
    assert "private" not in client.get(chat_url, headers=GUEST).text
    assert client.get(chat_url, headers=GUEST).json()[0]["payment"] == "confirmed"
    assert client.patch(url, headers=AUTH, json={"action": "cancel"}).is_success
    assert client.get(chat_url, headers=GUEST).json()[0]["payment"] == "cancelled"
    assert client.post(chat_url + f"/payment/{created['id']}", headers=AUTH).status_code == 409
    assert client.get("/api/chats/notifications", headers=OTHER).json() == []
    assert len(client.get("/api/chats/notifications", headers=GUEST).json()) == 3
    assert client.post(BOOK, headers=OTHER, json=body).status_code == 201


def test_create_property_and_walk_in(client, monkeypatch):
    from backend.app import management

    body = {
        "title": "Студия",
        "region": "Бишкек",
        "type": "apartment",
        "location": "Центр",
        "photo": "https://example.org/room.jpg",
        "description": "Описание студии",
        "weekday": 3100,
        "weekend": 3500,
        "prepay": 0,
    }
    assert client.post(HOST, json=body).status_code == 401
    assert client.post(HOST, headers=AUTH, json=body | {"title": "<script>"}).status_code == 422
    pid = client.post(HOST, json=body, headers=AUTH).json()["id"]
    prop_url = f"{HOST}/{pid}"
    assert client.patch(prop_url, headers=AUTH, json={"weekdayPrice": -1}).status_code == 422
    assert client.patch(
        prop_url, headers=AUTH, json={"weekdayPrice": 3200, "weekendPrice": 3200}
    ).is_success
    today, last = service.calendar_bounds()
    tomorrow = today + timedelta(days=1)
    data = request_data() | {
        "checkIn": today.isoformat(),
        "checkOut": tomorrow.isoformat(),
        "expectedTotal": 3200,
        "expectedPrepay": 0,
    }
    assert client.post(f"/api/properties/{pid}/bookings", json=data).status_code == 422
    bid = client.post(prop_url + "/bookings", json=data, headers=AUTH).json()["id"]
    url = f"/api/host/bookings/{bid}"
    assert client.patch(url, headers=AUTH, json={"action": "arrive"}).is_success
    assert client.patch(url, headers=AUTH, json={"action": "depart"}).status_code == 409
    monkeypatch.setattr(management, "calendar_bounds", lambda: (tomorrow, last))
    assert client.patch(url, headers=AUTH, json={"action": "depart"}).is_success
    assert client.post("/api/host/reset", headers=AUTH).is_success


def test_snapshot_no_duplicates_or_overwrites(client):
    from backend.app.imports import load_rentals

    items = client.get("/api/properties").json()["properties"]
    imported = [p for p in items if p.get("sourceId")]
    assert len(imported) == len({p["sourceId"] for p in imported}) == 100
    assert len({p["photos"][0] for p in imported}) == 100
    assert all(39 <= p["lat"] <= 44 and 69 <= p["lng"] <= 81 for p in items)
    assert all(p["sourceUrl"].endswith(str(p["sourceId"])) for p in imported)
    first = imported[0]["id"]
    client.patch(f"{HOST}/{first}", headers=AUTH, json={"weekdayPrice": 1234})
    with database.Session(database.engine) as db:
        database.begin_write(db)
        assert load_rentals(db) == 0
        assert db.get(models.Property, first).weekday == 1234
        db.commit()
    client.post("/api/host/reset", headers=AUTH)
    assert len(client.get("/api/properties").json()["properties"]) == 110


def test_owner_can_place_marker(client):
    form = {
        "title": "Студия",
        "region": "Ош",
        "type": "apartment",
        "location": "Центр",
        "photo": "https://example.org/room.jpg",
        "description": "Описание студии",
        "weekday": 3100,
        "weekend": 3500,
        "prepay": 0,
        "coords": [40.514, 72.816],
    }
    assert client.post(HOST, headers=AUTH, json=form | {"coords": [0, 0]}).status_code == 422
    created = client.post(HOST, headers=AUTH, json=form).json()["id"]
    row = next(p for p in client.get("/api/properties").json()["properties"] if p["id"] == created)
    assert [row["lat"], row["lng"]] == form["coords"]


def hourly(start, end):
    data = request_data()
    return data | {
        "checkOut": data["checkIn"],
        "startHour": start,
        "endHour": end,
        "expectedTotal": 400 * (end - start),
    }


def test_hourly_collision_and_cancel(client):
    response = client.post(BOOK, headers=GUEST, json=hourly(10, 13))
    assert response.status_code == 201
    b = response.json()
    assert b["total"] == 1200 and b["prepayAmount"] == 120
    assert client.post(BOOK, json=hourly(12, 15)).status_code == 409
    assert client.post(BOOK, json=request_data()).status_code == 409
    day = b["checkIn"]
    assert client.put(PROPERTY + f"/calendar/{day}?closed=true", headers=AUTH).status_code == 409
    assert client.post(BOOK, json=hourly(13, 15)).status_code == 201
    assert client.get("/api/properties").json()["properties"][0]["busyHours"][day] == [
        [10, 13],
        [13, 15],
    ]
    assert (
        client.get("/api/chats/" + str(b["chatId"]), headers=GUEST).json()[0]["booking"]["endHour"]
        == 13
    )
    assert client.patch(
        "/api/host/bookings/" + str(b["id"]), headers=AUTH, json={"action": "cancel"}
    ).is_success
    assert client.post(BOOK, json=hourly(10, 13)).status_code == 201
    assert client.post("/api/host/reset", headers=AUTH).is_success
    assert client.post(BOOK, json=request_data()).status_code == 201
    assert client.post(BOOK, json=hourly(9, 10)).status_code == 409


def test_hour_rate_and_race(client):
    assert client.post(BOOK, json=hourly(20, 19)).status_code == 422
    assert client.patch(PROPERTY, headers=AUTH, json={"hourlyPrice": 600}).is_success
    assert client.post(BOOK, json=hourly(21, 24)).status_code == 409
    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(
                lambda _: client.post(BOOK, json=hourly(21, 24) | {"expectedTotal": 1800}), range(2)
            )
        )
    assert sorted(r.status_code for r in results) == [201, 409]


def test_public_demo(client, monkeypatch):
    monkeypatch.setattr(main.auth, "DEMO_MODE", True)
    assert client.get("/api/properties").json()["publicDemo"] is True
    assert client.get(HOST).status_code == 200
    assert client.post(BOOK, headers=GUEST, json=request_data()).status_code == 201
    assert len(client.get("/api/chats", headers={"X-Host-Key": "demo"}).json()) == 1
    assert client.get("/api/chats", headers=OTHER).json() == []


def test_analytics_distinguishes_external_and_reserved_days(client):
    today, _ = service.calendar_bounds()
    day = today + timedelta(days=6)
    with database.Session(database.engine) as db:
        db.add(models.Night(property_id=11, day=day, kind="external"))
        db.commit()
    data = client.get(HOST, headers=AUTH).json()["properties"]
    assert data[10]["externalDates"] == [day.isoformat()]
    assert day.isoformat() in data[10]["busyDates"]
    assert "externalDates" not in client.get("/api/properties").json()["properties"][10]
    body = request_data()
    assert client.post(BOOK, json=body).status_code == 201
    unit = client.get(HOST, headers=AUTH).json()["properties"][0]
    assert body["checkIn"] in unit["busyDates"]
    assert body["checkIn"] not in unit["externalDates"]
