# Lalafo Stay

Посуточная и почасовая аренда для хакатона. Гость выбирает жильё на карте и бронирует его на сайте или в чате. Хозяин управляет календарём, тарифами и бронями. Оплату стороны организуют напрямую.

## Запуск

```bash
docker compose up --build
```

Откройте [сайт](http://localhost:8000) → **Для бизнеса → Аналитика**. [API](http://localhost:8000/docs) работает на том же порту. Docker сохраняет SQLite в томе `stay-data`. Для остановки используйте `docker compose down`.

Без Docker на Linux или macOS с Python 3.12 запустите `./run.sh`. Локальные базы находятся в `backend/`.

**Демо открыто всем посетителям.** Используйте вымышленные данные. Для закрытого кабинета задайте `HOST_LOGIN_REQUIRED=1` и собственный `HOST_KEY` в окружении или в файле `.env` для Compose. Перезапустите приложение. Открытый и закрытый режимы используют разные базы.

## Аналитика

Нажмите на карточку показателя, чтобы увидеть график по дням. Загрузка учитывает брони и внешнюю занятость, исключая закрытые вручную часы. Стоимость броней и предоплаты учитываются в день заезда. Отмены исключены. CSV содержит все объекты выбранного фильтра.

## Код и тесты

- `backend/app/` — FastAPI, SQLAlchemy и SQLite. Маршруты в `routes.py` и `chat.py`, модели в `models.py`, правила бронирования в `service.py` и `management.py`.
- `frontend/` — HTML, CSS и JavaScript без сборки. Папки `guest`, `host`, `chat` и `shared`. Расчёты отчётов в `host/report.mjs`.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
.venv/bin/python -m pytest -q
node --test tests/report.test.mjs
```
