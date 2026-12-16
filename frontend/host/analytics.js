import { report, scale } from "./report.mjs";
import { mountBreakdown } from "./breakdown.js";

const metrics = {
  load: { label: "Загрузка", icon: "chart", hint: "Доля занятых часов", suffix: "%" },
  total: { label: "Сумма броней", icon: "wallet", hint: "По дате заезда", suffix: " сом" },
  arrivals: { label: "Заезды", icon: "register", hint: "Без отмен", suffix: "" },
  received: { label: "Предоплаты", icon: "clock", hint: "Подтверждены хозяином", suffix: " сом" },
};

const alternates = {
  occupied: { label: "Занятые часы", suffix: " ч" },
  due: { label: "Ожидаемая предоплата", suffix: " сом" },
};
const dimensions = { ...metrics, ...alternates };
function chartMetric(settings) {
  if (settings.metric === "load" && settings.hours) return "occupied";
  if (settings.metric === "received" && settings.outstanding) return "due";
  return settings.metric;
}

function chartOptions(settings) {
  const hours = settings.metric === "load";
  if (!hours && settings.metric !== "received") return "";
  const change = hours ? "hours" : "outstanding";
  const labels = hours ? ["Проценты", "Часы"] : ["Получено", "Ожидается"];
  return `<select class="dimension" aria-label="Вид графика" data-change="${change}">
    ${labels.map((label, i) => `<option value="${i}" ${Boolean(i) === Boolean(settings[change]) ? "selected" : ""}>${label}</option>`).join("")}
    </select>`;
}

const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
const period = (series) => formatRangeHuman(series[0].day, series.at(-1).day);
function value(key, n) {
  if (n == null) return "—";
  return number.format(n) + dimensions[key].suffix;
}

function delta(key, now, before) {
  if (now == null || before == null) return "Нет сравнения";
  const diff = now - before;
  if (!diff) return "Без изменений";
  const change = key === "load" ? number.format(Math.abs(diff)) + " п. п." : value(key, Math.abs(diff));
  return `${diff > 0 ? "↑" : "↓"} ${change}`;
}

function cards(now, before, { metric, compare }) {
  return `<div class="stats">${Object.entries(metrics)
    .map(
      ([key, m]) =>
        `<button class="box metric" aria-pressed="${metric === key}" data-metric="${key}">
      <span>${icon(m.icon)}${m.label}</span>
      <strong>${value(key, now[key])}</strong>
      <small>${compare ? delta(key, now[key], before[key]) : m.hint}</small>
     </button>`,
    )
    .join("")}</div>`;
}

function distribution(r) {
  const share = r.occupied ? (100 * r.booked) / r.occupied : 0;
  const rows = [
    ["Брони", r.booked, "booked"],
    ["Внешняя занятость", r.external, "external-time"],
    ["Свободно", r.available, "free-time"],
    ["Закрыто вручную", r.closed, "closed-time"],
  ];
  return `<article class="box distribution">
    <h2>Занятость в часах</h2>
    <div class="ring" style="--share:${share}%;${!r.occupied ? "background:#ebeff4" : ""}">
      <div><strong>${number.format(r.occupied)}</strong><small>занято</small></div>
    </div>
    ${rows.map(([name, n, style]) => `<div class="hour-row ${style}">${name}<b>${number.format(n)} ч</b></div>`).join("")}
  </article>`;
}

function detail(key, day) {
  const extra =
    key === "load"
      ? ` · ${day.occupied} из ${day.occupied + day.available} ч`
      : key === "received"
        ? ` · ждём ${value(key, day.due)}`
        : "";
  return `${formatShortDate(day.day)} · <b>${value(key, day[key])}</b>${extra}`;
}

function graph(now, before, settings) {
  const key = chartMetric(settings);
  const { compare } = settings;
  const series = now.series,
    previous = before.series;
  const values = [...series, ...(compare ? previous : [])].map((d) => d[key]);
  const axis = scale(values, key === "load");
  const intervals = series.length > 14 ? 5 : series.length > 7 ? 2 : 1;
  const ticks = axis?.ticks
    .map(
      (n) =>
        `<div class="tick" style="bottom:${(100 * n) / axis.top}%"><span>${number.format(n)}${key === "load" ? "%" : ""}</span></div>`,
    )
    .join("");
  const bar = (n, style) =>
    n == null
      ? '<i class="missing">–</i>'
      : `<i class="${style}" style="height:${(100 * n) / axis.top}%"></i>`;
  const columns =
    axis &&
    series
      .map((d, i) => {
        const label = i % intervals === 0 ? formatShortDate(d.day) : "";
        const compact = i % Math.ceil(series.length / 4) === 0 ? formatShortDate(d.day) : "";
        const aria = [d, ...(compare ? [previous[i]] : [])]
          .map((row) => formatShortDate(row.day) + " " + value(key, row[key]))
          .join(", ");
        return `<button type="button" class="bar-group" data-index="${i}" aria-label="${aria}">
      ${bar(d[key], "current")}${compare ? bar(previous[i][key], "previous") : ""}
      <span class="wide-label">${label}</span><span class="compact-label">${compact}</span></button>`;
      })
      .join("");
  const width = axis
    ? Math.max(...axis.ticks.map((n) => number.format(n).length)) + (key === "load" ? 3 : 1)
    : 0;
  return `<article class="box trend">
    <div class="box-title"><h2>${dimensions[key].label} по дням${dimensions[key].suffix === " сом" ? ", сом" : ""}</h2>
      <div class="chart-tools">${chartOptions(settings)}<label class="compare"><input type="checkbox" ${compare ? "checked" : ""}>Сравнить</label></div>
    </div>
    <div class="series-labels"><span class="current">${period(series)}</span>
      ${compare ? `<span class="previous">${period(previous)}</span>` : ""}</div>
    ${
      axis
        ? `<div class="graph" style="--axis:${width}ch">${ticks}${columns}</div>
      <div class="readout" aria-live="polite"></div>`
        : `<div class="no-series">${values.every((v) => v === null) ? "Все часы закрыты" : `${dimensions[key].label} за период · ${value(key, now[key])}`}</div>`
    }
  </article>`;
}

function bindGraph(root, now, before, settings) {
  const metric = chartMetric(settings),
    { compare } = settings;
  const bars = [...root.querySelectorAll(".bar-group")];
  if (!bars.length) return;
  let selected;
  function show(i) {
    if (selected === i) return;
    bars[selected]?.classList.remove("selected");
    selected = i;
    bars[i].classList.add("selected");
    root.querySelector(".readout").innerHTML =
      `<span class="current">${detail(metric, now.series[i])}</span>` +
      (compare ? `<span class="previous">${detail(metric, before.series[i])}</span>` : "");
  }
  const peak = Math.max(...now.series.map((d) => d[metric] ?? -1));
  show(
    Math.max(
      0,
      now.series.findIndex((d) => d[metric] === peak),
    ),
  );
  bars.forEach((bar, i) => {
    bar.onpointerenter = bar.onfocus = bar.onclick = () => show(i);
    bar.onkeydown = (e) => {
      if (e.key === "ArrowRight") bars[i + 1]?.focus();
      if (e.key === "ArrowLeft") bars[i - 1]?.focus();
    };
  });
}

window.renderInsights = function (root, units, dates, settings) {
  const now = report(units, dates);
  const before = report(
    units,
    dates.map((day) => addDays(day, -dates.length)),
  );
  root.innerHTML = `<div class="insight-panel"></div>
    <details class="method"><summary>Как считаются показатели</summary>
    Загрузка включает брони и внешнюю занятость. Сутки занимают 24 часа, почасовая бронь — выбранное время. Закрытые часы исключены из расчёта загрузки.
    Суммы и предоплаты относятся к дате заезда. Отмены исключены. Сравнение показывает разницу с предыдущим периодом той же длины.</details>`;
  const panel = root.querySelector(".insight-panel");
  function draw() {
    panel.innerHTML =
      cards(now, before, settings) +
      `<div class="plots">${graph(now, before, settings)}${distribution(now)}</div>`;
    panel.querySelectorAll("[data-metric]").forEach(
      (btn) =>
        (btn.onclick = () => {
          settings.metric = btn.dataset.metric;
          draw();
          panel.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
        }),
    );
    panel.querySelector(".compare input").onchange = (e) => {
      settings.compare = e.target.checked;
      draw();
      panel.querySelector(".compare input").focus({ preventScroll: true });
    };
    const menu = panel.querySelector(".dimension");
    if (menu)
      menu.onchange = () => {
        settings[menu.dataset.change] = menu.value === "1";
        draw();
        panel.querySelector(".dimension").focus({ preventScroll: true });
      };
    bindGraph(panel, now, before, settings);
  }
  draw();
  if (settings.tab === "chart") mountBreakdown(root, now);
};
