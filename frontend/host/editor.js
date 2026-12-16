function editPanel(title, html) {
  const panel = el("editor");
  panel.innerHTML = `<div class="box-title"><h2 id="editorTitle">${title}</h2><button class="close-x" aria-label="Закрыть" onclick="el('editor').close()">×</button></div>${html}`;
  if (!panel.open) panel.showModal();
}

let toastTimer;
function toast(text) {
  clearTimeout(toastTimer);
  el("toast").textContent = text;
  el("toast").hidden = false;
  toastTimer = setTimeout(() => (el("toast").hidden = true), 3000);
}

async function savePms(path, method, body, notice) {
  const panel = el("editor");
  const actions = [...panel.querySelectorAll("button")];
  actions.forEach((btn) => (btn.disabled = true));
  try {
    await api("/host/" + path, method, body);
    panel.close();
    toast(notice);
  } catch (e) {
    alert(e.message);
    actions.forEach((btn) => (btn.disabled = false));
  }
  if (currentRole === "host") await switchRole("host");
  if (panel.open && el("manualAdd")) updateManualPrice();
}

function dayActions(id, day) {
  const p = byId(id),
    closed = p.manualClosedDates.includes(day);
  editPanel(
    formatShortDate(day),
    `
    <h3>${p.tabName}</h3>
    <button class="btn btn-outline" onclick="el('editor').close();hourDialog(${id},'${day}')">Часы занятости · ${formatKGS(p.hourlyPrice)} / ч</button>
    ${
      closed
        ? "<p>Ночь закрыта вручную.</p>"
        : `<p>${formatKGS(getNightRate(p, day))} за ночь</p>
      <button class="btn btn-green" onclick="newStay(${id},'${day}')">＋ Новая бронь</button>`
    }
    <button class="btn btn-outline" ${day === TODAY_STR ? "disabled" : ""} onclick="savePms('properties/${id}/calendar/${day}?closed=${!closed}','PUT',undefined,'Календарь обновлён')">
    ${day === TODAY_STR ? "Сегодня закрыть нельзя" : closed ? "Открыть ночь для брони" : "Закрыть эту ночь"}</button>`,
  );
}

function editRate(id) {
  const p = byId(id);
  editPanel(
    "Тарифы и предоплата",
    `
    <h3>${p.tabName}</h3>
    <form id="rateForm">
      <div class="fields">
        <label>Вс – чт, KGS<input id="baseRate" type="number" min="1" max="1000000" value="${p.weekdayPrice}" required></label>
        <label>Пт – сб, KGS<input id="peakRate" type="number" min="1" max="1000000" value="${p.weekendPrice}" required></label>
      </div>
      <label>Цена за час, KGS<input id="hourRate" type="number" min="1" max="1000000" value="${p.hourlyPrice}" required></label>
      <label>Предоплата<select id="prepay">${[0, 10, 20, 30].map((v) => `<option ${v === p.prepayPercent ? "selected" : ""} value="${v}">${v}%</option>`).join("")}</select></label>
      <div class="note">
        <b>Подсказка из демо · ${formatKGS(p.suggestedPrice)}</b><p>${p.priceHint}</p>
        <button type="button" class="text-link" id="suggestPrice">Подставить тариф</button>
      </div>
      <button class="btn btn-green">Сохранить тарифы</button>
    </form>`,
  );
  el("suggestPrice").onclick = () => {
    el("baseRate").value = p.suggestedPrice;
    el("peakRate").value = Math.max(+el("peakRate").value, p.suggestedPrice);
  };
  el("rateForm").onsubmit = (e) => {
    e.preventDefault();
    savePms(
      "properties/" + id,
      "PATCH",
      {
        hourlyPrice: +el("hourRate").value,
        weekdayPrice: +el("baseRate").value,
        weekendPrice: +el("peakRate").value,
        prepayPercent: +el("prepay").value,
      },
      "Тарифы сохранены",
    );
  };
}

function newStay(
  unit = pms.unit || properties[0].id,
  day = pms.start < TODAY_STR ? TODAY_STR : pms.start,
) {
  editPanel(
    "Новая бронь",
    `<form id="manualAdd">
    <label>Жильё<select id="newUnit">${options(unit)}</select></label>
    <div class="fields">
      <label>Заезд<input id="newStart" type="date" min="${TODAY_STR}" max="${addDays(lastDay, -1)}" value="${day}" required></label>
      <label>Выезд<input id="newEnd" type="date" value="${addDays(day, 1)}" max="${lastDay}" required></label>
    </div>
    <button type="button" class="btn btn-outline" onclick="el('editor').close();hourDialog(+el('newUnit').value,el('newStart').value)">Выбрать часы</button>
    <label>Имя гостя<input id="newName" required minlength="2" maxlength="80"></label>
    <label>Телефон<input id="newPhone" type="tel" required placeholder="+996 XXX XXX XXX" maxlength="24"></label>
    <div id="manualPrice" class="note"></div>
    <button class="btn btn-green" id="manualSubmit">Создать бронь</button>
  </form>`,
  );
  el("manualAdd").onchange = updateManualPrice;
  updateManualPrice();
  el("manualAdd").onsubmit = (e) => {
    e.preventDefault();
    const p = byId(+el("newUnit").value);
    const checkIn = el("newStart").value,
      checkOut = el("newEnd").value;
    const phone = el("newPhone").value.trim();
    if (!/^\+996[0-9]{9}$/.test(phone.replace(/[ ()-]/g, "")))
      return alert("Введите номер +996 XXX XXX XXX");
    savePms(
      "properties/" + p.id + "/bookings",
      "POST",
      {
        checkIn,
        checkOut,
        guestName: el("newName").value.trim(),
        phone,
        expectedTotal: calculateStayCost(p, checkIn, checkOut).total,
        expectedPrepay: p.prepayPercent,
      },
      "Бронь создана",
    );
  };
}

function updateManualPrice() {
  const p = byId(+el("newUnit").value);
  const start = el("newStart"),
    end = el("newEnd");
  if (start.validity.valid) {
    end.min = addDays(start.value, 1);
    if (end.value < end.min) end.value = end.min;
  }
  const valid = start.validity.valid && end.validity.valid;
  const blocked = [...p.busyDates, ...p.manualClosedDates, ...Object.keys(p.busyHours)].find(
    (d) => d >= start.value && d < end.value,
  );
  el("manualSubmit").disabled = !valid || !!blocked;
  if (!valid || blocked) {
    el("manualPrice").textContent = blocked
      ? "Занято " + formatShortDate(blocked) + ". Измените даты."
      : "Проверьте даты";
    return;
  }
  const cost = calculateStayCost(p, start.value, end.value);
  el("manualPrice").textContent =
    `${nightsLabel(cost.nights)} · ${formatKGS(cost.total)} · предоплата ${formatKGS((cost.total * p.prepayPercent) / 100)}`;
}

function stayDetails(id) {
  const b = stayById(id);
  const reserved = b.status === "reserved",
    paid = b.payment === "confirmed";
  const action = (code, text, style = "btn-green") =>
    `<button class="btn ${style}" onclick="stayAction(${id},'${code}')">${text}</button>`;
  editPanel(
    "Бронь №" + id,
    `
    <div class="box-title"><h3>${escapeHTML(b.guestName)}</h3>${pill(b)}</div>
    <a href="tel:${b.phone.replaceAll(" ", "")}">${b.phone}</a>
    <div class="note">
      <b>${b.unit.tabName}</b><p>${bookingWhen(b)} · ${durationText(b)}</p>
      <p>Итого <b>${formatKGS(b.total)}</b></p>
      <p>Предоплата ${formatKGS(b.prepayAmount)} · остаток ${formatKGS(b.total - b.prepayAmount)}</p>
    </div>
    ${b.chatId ? `<button class="btn btn-outline" onclick="el('editor').close();openChat(${b.chatId})">${icon("chat")} Открыть чат</button>` : ""}
    ${reserved && !paid ? action("confirm", "Подтвердить предоплату") : ""}
    ${reserved && paid && (b.startHour == null ? b.checkIn <= TODAY_STR && TODAY_STR < b.checkOut : b.checkIn === TODAY_STR && currentHour >= b.startHour && currentHour < b.endHour) ? action("arrive", "Отметить заезд") : ""}
    ${b.status === "in_house" && (b.checkOut < TODAY_STR || (b.checkOut === TODAY_STR && currentHour >= (b.endHour || 0))) ? action("depart", "Отметить выезд") : ""}
    <label>Заметка хозяина<textarea id="privateNote" maxlength="1500" rows="3" placeholder="Время прибытия, пожелания…"></textarea></label>
    ${action("note", "Сохранить заметку", "btn-outline")}
    ${reserved ? action("cancel", "Отменить бронь", "danger") : ""}`,
  );
  el("privateNote").value = b.note;
}
function stayAction(id, action) {
  if (
    action === "cancel" &&
    !confirm("Отменить бронь и освободить даты? Возврат денег согласуйте с гостем напрямую.")
  )
    return;
  if (action === "confirm" && !confirm("Вы проверили поступление предоплаты от гостя?")) return;
  savePms(
    "bookings/" + id,
    "PATCH",
    { action, note: el("privateNote").value },
    action === "cancel" ? "Бронь отменена" : "Изменения сохранены",
  );
}
