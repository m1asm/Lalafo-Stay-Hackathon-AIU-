let hourlySearch = false,
  hourlyDetail = false,
  currentHour = 0;
let clockUnit,
  fromHour = null,
  untilHour = null,
  choosingEnd = false;
const hourText = (h) => String(h).padStart(2, "0") + ":00";
const timeRange = (a, b) => hourText(a) + "–" + hourText(b);
const bookingWhen = (b) =>
  b.startHour == null
    ? formatRangeHuman(b.checkIn, b.checkOut)
    : formatShortDate(b.checkIn) + " · " + timeRange(b.startHour, b.endHour);
const durationText = (b) =>
  b.startHour == null ? nightsLabel(b.nights) : b.endHour - b.startHour + " ч";
const hoursArray = Array.from({ length: 24 }, (_, i) => i);
const occupiedHours = (p, d) => (p.busyHours[d] || []).reduce((n, [a, b]) => n + b - a, 0);
function hourState(p, d, h) {
  if (
    p.busyDates.includes(d) ||
    p.manualClosedDates.includes(d) ||
    (p.busyHours[d] || []).some(([a, b]) => a <= h && h < b)
  )
    return "taken";
  if (d < TODAY_STR || d >= lastDay || (d === TODAY_STR && h <= currentHour)) return "past";
  return "free";
}
const hoursLeft = (p, d) => hoursArray.filter((h) => hourState(p, d, h) === "free").length;
function searchHours(on) {
  hourlySearch = on;
  el("hourMode").setAttribute("aria-pressed", on);
  document.querySelector(".finder").classList.toggle("by-hour", on);
  el("hourDate").disabled = !on;
  startField.disabled = endField.disabled = on;
  renderCatalog();
}
function detailHours(on) {
  hourlyDetail = on;
  hoverDateStr = null;
  selectionStep = "checkin";
  if (on) guestMonthIdx = monthIndex(hourlySearch ? el("hourDate").value : TODAY_STR);
  else guestMonthIdx = monthIndex(selectedCheckIn);
  renderGuestCalendarAndPrice(byId(activePropertyId));
}

function hourDialog(id, day) {
  clockUnit = id;
  const p = byId(id);
  const form = el("clockForm");
  form.reset();
  form.hidden = false;
  el("clockSuccess").hidden = true;
  el("clockTitle").textContent = p.tabName;
  const date = el("clockDate");
  date.min = TODAY_STR;
  date.max = addDays(lastDay, -1);
  date.value = day >= TODAY_STR && day < lastDay ? day : TODAY_STR;
  resetClock();
  el("clockDialog").showModal();
}

function resetClock() {
  choosingEnd = false;
  fromHour = untilHour = null;
  paintClock();
}
function chooseHour(h) {
  const d = el("clockDate").value,
    p = byId(clockUnit);
  if (
    choosingEnd &&
    h >= fromHour &&
    hoursArray.slice(fromHour, h + 1).every((i) => hourState(p, d, i) === "free")
  ) {
    untilHour = h + 1;
    choosingEnd = false;
  } else {
    fromHour = h;
    untilHour = h + 1;
    choosingEnd = true;
  }
  paintClock();
}
function paintClock() {
  const p = byId(clockUnit),
    d = el("clockDate").value;
  const free = (h) => hourState(p, d, h) === "free";
  const dial = el("dial");
  const colors = [];
  const keys = hoursArray
    .map((h) => {
      const rad = (h * Math.PI) / 12;
      const state = hourState(p, d, h);
      const style = fromHour !== null && h >= fromHour && h < untilHour ? "picked" : state;
      colors.push(
        `var(--${style}) ${h * 15}deg ${h * 15 + 14.5}deg, white ${h * 15 + 14.5}deg ${(h + 1) * 15}deg`,
      );
      return `<button type="button" class="${style}" style="left:${50 + 43 * Math.sin(rad)}%;top:${50 - 43 * Math.cos(rad)}%" ${free(h) ? "" : "disabled"}
      title="${timeRange(h, h + 1)}" aria-label="${timeRange(h, h + 1)}" onclick="chooseHour(${h})">${String(h).padStart(2, "0")}</button>`;
    })
    .join("");
  dial.style.background = "conic-gradient(from -7.5deg," + colors.join(",") + ")";
  const picked = fromHour !== null;
  const total = (untilHour - fromHour) * p.hourlyPrice;
  dial.innerHTML =
    keys +
    `<div class="dial-center"><small>${formatShortDate(d || TODAY_STR)}</small>
    <b>${picked ? timeRange(fromHour, untilHour) : hoursLeft(p, d) + " ч свободно"}</b>
    <span>${picked ? formatKGS(total) : formatKGS(p.hourlyPrice) + " / ч"}</span></div>`;
  const ranges =
    p.busyDates.includes(d) || p.manualClosedDates.includes(d) ? [[0, 24]] : p.busyHours[d] || [];
  el("occupiedList").textContent = ranges.length
    ? "Занято · " + ranges.map(([a, b]) => timeRange(a, b)).join(", ")
    : "Броней на этот день нет";
  el("clockHint").textContent = choosingEnd
    ? "Выберите последний час аренды или оставьте один час."
    : "Каждый сектор — один час. Нажмите на начало аренды.";
  const option = (h) => `<option value="${h}">${hourText(h)}</option>`;
  el("clockStart").innerHTML =
    '<option value="">Начало</option>' + hoursArray.filter(free).map(option).join("");
  const ends = [];
  if (picked) for (let h = fromHour; h < 24 && free(h); h++) ends.push(h + 1);
  el("clockEnd").innerHTML = ends.map(option).join("") || '<option value="">Конец</option>';
  el("clockStart").value = picked ? fromHour : "";
  el("clockEnd").value = picked ? untilHour : "";
  el("clockSubmit").disabled = !picked;
  el("clockSubmit").textContent = picked
    ? `Забронировать · ${untilHour - fromHour} ч · ${formatKGS(total)}`
    : "Выберите время";
  el("clockPay").textContent = picked
    ? `Предоплата ${formatKGS(Math.round((total * p.prepayPercent) / 100))} · напрямую хозяину`
    : "Время Бишкека · " + formatKGS(p.hourlyPrice) + " / ч";
  el("clockGuests").innerHTML =
    currentRole === "host"
      ? p.bookings
          .filter((b) => b.checkIn === d && b.startHour != null && b.status !== "cancelled")
          .map(
            (b) =>
              `<button type="button" class="tool" onclick="el('clockDialog').close();stayDetails(${b.id})">${timeRange(b.startHour, b.endHour)} · ${escapeHTML(b.shortName)} →</button>`,
          )
          .join("")
      : "";
}

async function submitClock(event) {
  event.preventDefault();
  if (fromHour === null) return;
  const host = currentRole === "host";
  const p = byId(clockUnit),
    day = el("clockDate").value;
  const body = {
    guestName: el("clockName").value.trim(),
    phone: el("clockPhone").value.trim(),
    checkIn: day,
    checkOut: day,
    startHour: fromHour,
    endHour: untilHour,
    expectedTotal: (untilHour - fromHour) * p.hourlyPrice,
    expectedPrepay: p.prepayPercent,
  };
  if (!/^\+996[0-9]{9}$/.test(body.phone.replace(/[ ()-]/g, "")))
    return alert("Введите телефон +996 XXX XXX XXX");
  el("clockSubmit").disabled = true;
  let b;
  try {
    b = await api((host ? "/host" : "") + "/properties/" + p.id + "/bookings", "POST", body);
  } catch (error) {
    alert(error.message);
    await refresh(host);
    resetClock();
    return;
  }
  el("clockForm").hidden = true;
  el("clockSuccess").hidden = false;
  el("clockSuccess").innerHTML =
    `<h3>Бронь №${b.id} оформлена</h3><p>${bookingWhen(b)} · ${formatKGS(b.total)}</p>
    <p>${b.prepayPercent ? "Ожидает предоплаты · " + formatKGS(b.prepayAmount) : "Подтверждена"}</p>
    <button class="btn btn-green" onclick="el('clockDialog').close()">Готово</button>`;
  await refresh(host);
  if (host) renderHostDashboard();
  else {
    if (currentView === "catalog") renderCatalog();
    else renderDetailView();
    await updateInbox();
    if (messenger.open) {
      historyBox.scrollTop = historyBox.scrollHeight;
      el("clockDialog").close();
    } else
      el("clockSuccess").insertAdjacentHTML(
        "beforeend",
        `<button class="btn btn-outline" onclick="el('clockDialog').close(); openChat(${b.chatId})">Перейти в чат</button>`,
      );
  }
}
function resetOrChoose(value) {
  choosingEnd = false;
  if (value === "") resetClock();
  else chooseHour(+value);
}
