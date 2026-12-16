const sections = {
  overview: "Обзор",
  calendar: "Календарь",
  register: "Брони",
  home: "Объекты и цены",
  chart: "Аналитика",
};
const initialPms = {
  tab: "overview",
  unit: 0,
  days: 14,
  start: null,
  metric: "load",
  compare: true,
  hours: false,
  outstanding: false,
  search: "",
  status: "",
};
const pms = { ...initialPms };
const selectedUnits = () => properties.filter((p) => !pms.unit || p.id === pms.unit);
const byId = (id) => properties.find((p) => p.id === id);
const allStays = (units) =>
  units
    .flatMap((p) => p.bookings.map((b) => ({ ...b, unit: p })))
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.startHour - b.startHour);
const stayById = (id) => allStays(properties).find((b) => b.id === id);
const statuses = {
  waiting: "Ждём предоплату",
  reported: "Проверить перевод",
  confirmed: "Подтверждена",
  in_house: "Проживает",
  completed: "Завершена",
  cancelled: "Отменена",
};
const state = (b) => (b.status === "reserved" ? b.payment : b.status);
const pill = (b) => `<span class="state ${state(b)}">${statuses[state(b)]}</span>`;
const amount = (n) => n.toLocaleString("ru-RU");
const options = (unit) =>
  properties
    .map((p) => `<option value="${p.id}" ${unit === p.id ? "selected" : ""}>${p.tabName}</option>`)
    .join("");

function clearPms() {
  Object.assign(pms, initialPms);
  for (const id of ["pmsBody", "pmsFilters", "editor"]) el(id).replaceChildren();
}
function changePms(changes) {
  Object.assign(pms, changes);
  renderHostDashboard();
}
function go(tab) {
  changePms({ tab, search: "", status: "" });
  window.scrollTo(0, 0);
}
function renderHostDashboard() {
  if (currentRole !== "host") return;
  const earliest = pms.tab === "chart" ? addDays(TODAY_STR, -365) : TODAY_STR;
  if (!pms.start) pms.start = TODAY_STR;
  if (pms.start < earliest) pms.start = earliest;
  if (pms.start >= lastDay) pms.start = addDays(lastDay, -1);
  if (pms.unit && !byId(pms.unit)) pms.unit = 0;
  const { tab, unit, start, days } = pms;
  el("pmsNav").innerHTML = Object.entries(sections)
    .map(
      ([key, title]) =>
        `<button aria-pressed="${tab === key}" onclick="go('${key}')">${icon(key)}${title}</button>`,
    )
    .join("");
  el("pmsTitle").textContent = sections[tab];
  el("pmsDate").textContent = parseISO(TODAY_STR).toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const units = selectedUnits();
  const range = ["overview", "calendar", "chart"].includes(tab);
  const dates = Array.from({ length: days }, (_, i) => addDays(start, i)).filter((day) => day < lastDay);
  const end = dates.at(-1);
  el("pmsFilters").innerHTML = `
    <select aria-label="Объект" onchange="changePms({unit:+this.value})"><option value="0">Все объекты (${properties.length})</option>${options(unit)}</select>
    ${
      range
        ? `<div class="range-controls">
      <button title="Назад" ${start <= earliest ? "disabled" : ""} onclick="changePms({start:addDays(pms.start,-pms.days)})">‹</button>
      <input aria-label="Начало периода" type="date" min="${earliest}" max="${addDays(lastDay, -1)}" value="${start}" onchange="if(this.value && this.validity.valid) changePms({start:this.value})">
      <button title="Вперёд" ${addDays(end, 1) >= lastDay ? "disabled" : ""} onclick="changePms({start:addDays(pms.start,pms.days)})">›</button>
    </div>
    <select aria-label="Период" onchange="changePms({days:+this.value})">${[7, 14, 30].map((n) => `<option value="${n}" ${days === n ? "selected" : ""}>${n} дней</option>`).join("")}</select>
    <button class="text-link" onclick="changePms({start:TODAY_STR})">Сегодня</button>
    <small>по ${formatShortDate(end)} включительно</small>
    ${tab === "chart" ? '<button class="tool" id="exportReport">Скачать CSV</button>' : ""}`
        : ""
    }
    ${
      tab === "register"
        ? `<input type="search" placeholder="Имя, номер или телефон" aria-label="Поиск брони" id="staySearch" oninput="pms.search=this.value; filterStays()">
    <select aria-label="Статус" onchange="pms.status=this.value; filterStays()"><option value="">Все статусы</option>${Object.entries(
      statuses,
    )
      .map(([k, v]) => `<option value="${k}" ${pms.status === k ? "selected" : ""}>${v}</option>`)
      .join("")}</select>`
        : ""
    }`;
  const body = el("pmsBody");
  if (tab === "register") {
    el("staySearch").value = pms.search;
    filterStays();
  } else if (tab === "calendar") body.innerHTML = calendarTable(units, dates);
  else if (tab === "home") body.innerHTML = rateTable(units);
  else {
    body.replaceChildren();
    renderInsights(body, units, dates, pms);
    if (tab !== "overview") return;
    const upcoming = allStays(units).filter(
      (b) => b.status !== "cancelled" && b.checkIn <= end && b.checkOut >= start,
    );
    body.insertAdjacentHTML("beforeend", stayTable(upcoming.slice(0, 6), "Проживания и выезды", true));
  }
}
