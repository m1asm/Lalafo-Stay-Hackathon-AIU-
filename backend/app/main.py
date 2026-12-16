import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import auth, chat, routes
from .database import begin_write, engine
from .imports import load_rentals
from .models import Base, Property
from .seed import seed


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


@app.get("/api/health", include_in_schema=False)
def health():
    return {"status": "ok"}


app.include_router(routes.guest)
app.include_router(routes.host)
app.include_router(chat.router)
app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[2] / "frontend", html=True))
