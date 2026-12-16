import os
import secrets

from fastapi import Header, HTTPException

DEMO_MODE = os.getenv("HOST_LOGIN_REQUIRED", "0") == "0"
HOST_KEY = os.getenv("HOST_KEY") or secrets.token_urlsafe(9)


def require_host(x_host_key: str = Header(default="")):
    if DEMO_MODE:
        return
    if not secrets.compare_digest(x_host_key.encode(), HOST_KEY.encode()):
        raise HTTPException(401, "Неверный пароль хозяина.")
