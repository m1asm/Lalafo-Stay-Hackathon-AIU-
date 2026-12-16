function filterStays() {
  const query = pms.search.toLowerCase().replace(/[\s()-]/g, "");
  const result = allStays(selectedUnits()).filter(
    (b) =>
      (!pms.status || state(b) === pms.status) &&
      [b.guestName, b.phone, "#" + b.id].some((v) =>
        v
          .toLowerCase()
          .replace(/[\s()-]/g, "")
          .includes(query),
      ),
  );
  el("pmsBody").innerHTML = stayTable(result, "Все даты · " + result.length);
}

function stayTable(rows, title, overview = false) {
  return `<article class="box">
    <div class="box-title"><h2>${title}</h2>${overview ? `<button class="text-link" onclick="go('register')">Все брони →</button>` : ""}</div>
    ${
      rows.length
        ? `<div class="scroll"><table><thead><tr><th>Гость</th><th>Объект</th><th>Заезд и выезд</th><th>Стоимость</th><th>Статус</th><th></th></tr></thead>
    <tbody>${rows
      .map(
        (b) => `<tr class="clickable" onclick="stayDetails(${b.id})">
      <td><button class="name" title="Открыть бронь">${escapeHTML(b.guestName)}</button><small>№${b.id} · ${b.phone}</small></td>
      <td>${b.unit.tabName}</td>
      <td>${bookingWhen(b)}<small>${durationText(b)}</small></td>
      <td><b>${formatKGS(b.total)}</b></td><td>${pill(b)}</td><td>${icon("arrow")}</td>
    </tr>`,
      )
      .join("")}</tbody></table></div>`
        : '<p class="quiet">Нет броней по выбранным условиям.</p>'
    }
  </article>`;
}

function calendarTable(units, days) {
  return `<article class="box">
    <h2>Занятость · ${formatRangeHuman(days[0], days.at(-1))}</h2>
    <p class="tip">Выберите свободную ночь для брони или закрытия. Нажмите на имя гостя, чтобы открыть бронь.</p>
    <div class="scroll"><table class="planner"><thead><tr><th>Объект / KGS</th>${days.map((d) => `<th class="${isWeekendDate(d) ? "weekend" : ""}">${parseISO(d).toLocaleDateString("ru-RU", { weekday: "short" })}<b>${d.slice(-2)}</b></th>`).join("")}</tr></thead>
    <tbody>${units.map((p) => `<tr><td><button class="name" onclick="editRate(${p.id})">${p.tabName}</button></td>${calendarRow(p, days)}</tr>`).join("")}</tbody></table></div>
    <div class="planner-key"><span>Цена за ночь</span><span class="state confirmed">Бронь</span><span class="state waiting">Ждём оплату</span><span class="state cancelled">Закрыто вручную</span><span class="state external">Внешняя занятость</span></div>
  </article>`;
}

function calendarRow(p, days) {
  let html = "";
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    const used = occupiedHours(p, day);
    if (used) {
      html += `<td><button class="block part-day" onclick="hourDialog(${p.id},'${day}')">${used} ч зан.</button></td>`;
      continue;
    }
    const b = p.bookings.find((b) => b.status !== "cancelled" && b.checkIn <= day && day < b.checkOut);
    if (b) {
      const span = Math.min(days.length - i, diffDays(day, b.checkOut));
      html += `<td colspan="${span}"><button class="block ${state(b)}" onclick="stayDetails(${b.id})">${escapeHTML(b.shortName)}</button></td>`;
      i += span - 1;
    } else if (p.busyDates.includes(day)) html += '<td class="external">Занято</td>';
    else {
      const closed = p.manualClosedDates.includes(day);
      html += `<td><button class="block ${closed ? "cancelled" : "free"}" onclick="dayActions(${p.id},'${day}')">${closed ? "Закрыто" : amount(getNightRate(p, day))}</button></td>`;
    }
  }
  return html;
}

function rateTable(units) {
  return `<article class="box"><h2>Тарифы за ночь</h2><p class="tip">Изменения применяются только к новым броням.</p>
    <div class="scroll"><table><thead><tr><th>Жильё</th><th>Вс – чт</th><th>Пт – сб</th><th>Предоплата</th><th></th></tr></thead><tbody>
    ${units
      .map(
        (p) => `<tr class="clickable" onclick="editRate(${p.id})">
      <td><div class="unit-name">${thumbnail(p)}<div><b>${p.tabName}</b><small>${p.locationText}</small></div></div></td>
      <td>${formatKGS(p.weekdayPrice)}</td><td>${formatKGS(p.weekendPrice)}</td><td>${p.prepayPercent}%</td>
      <td><button class="tool">${icon("edit")} Изменить</button></td>
    </tr>`,
      )
      .join("")}</tbody></table></div></article>`;
}
