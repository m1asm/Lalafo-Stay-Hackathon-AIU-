function toISO(year, month, day) {
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function parseISO(str) {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(dateStr, days) {
  const dt = parseISO(dateStr);
  dt.setDate(dt.getDate() + days);
  return toISO(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function diffDays(startStr, endStr) {
  const ms = parseISO(endStr) - parseISO(startStr);
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function formatShortDate(dateStr) {
  const dt = parseISO(dateStr);
  const shortMonths = [
    "янв",
    "фев",
    "мар",
    "апр",
    "май",
    "июн",
    "июл",
    "авг",
    "сен",
    "окт",
    "ноя",
    "дек",
  ];
  return `${dt.getDate()} ${shortMonths[dt.getMonth()]}`;
}

function formatRangeHuman(startStr, endStr) {
  const s = parseISO(startStr);
  const e = parseISO(endStr);
  const genMonths = [
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
  ];
  if (startStr === endStr) return formatShortDate(startStr);
  if (s.getMonth() === e.getMonth()) {
    return `${s.getDate()}–${e.getDate()} ${genMonths[s.getMonth()]}`;
  }
  return `${formatShortDate(startStr)} – ${formatShortDate(endStr)}`;
}

function formatKGS(amount) {
  return Math.round(amount).toLocaleString("ru-RU") + " KGS";
}

function isWeekendDate(dateStr) {
  const dayOfWeek = parseISO(dateStr).getDay(); // 5 = Fri, 6 = Sat
  return dayOfWeek === 5 || dayOfWeek === 6;
}

function getNightRate(prop, dateStr) {
  return isWeekendDate(dateStr) ? prop.weekendPrice : prop.weekdayPrice;
}

function isDateOccupied(prop, dateStr) {
  return (
    occupiedHours(prop, dateStr) > 0 ||
    dateStr <= TODAY_STR ||
    dateStr >= lastDay ||
    prop.busyDates.includes(dateStr) ||
    prop.manualClosedDates.includes(dateStr)
  );
}

function isRangeFree(prop, checkInStr, checkOutStr) {
  const nights = diffDays(checkInStr, checkOutStr);
  if (nights < 1) return false;
  let cur = checkInStr;
  for (let i = 0; i < nights; i++) {
    if (isDateOccupied(prop, cur)) return false;
    cur = addDays(cur, 1);
  }
  return true;
}

function calculateStayCost(prop, checkInStr, checkOutStr) {
  const nights = Math.max(1, diffDays(checkInStr, checkOutStr));
  let weekdayNights = 0;
  let weekendNights = 0;
  let total = 0;

  let cur = checkInStr;
  for (let i = 0; i < nights; i++) {
    if (isWeekendDate(cur)) {
      weekendNights++;
      total += prop.weekendPrice;
    } else {
      weekdayNights++;
      total += prop.weekdayPrice;
    }
    cur = addDays(cur, 1);
  }

  return { nights, weekdayNights, weekendNights, total };
}
