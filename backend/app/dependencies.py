"""Shared request dependencies for guest, host and chat routes."""

from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from .database import session

Database = Annotated[Session, Depends(session)]
