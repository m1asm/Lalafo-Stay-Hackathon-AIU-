// A night occupies the entire calendar day. Revenue and deposits belong to the
// arrival date, even when the stay extends beyond the selected period.
function counters() {
  return { arrivals: 0, total: 0, received: 0, due: 0, booked: 0, external: 0, closed: 0, available: 0 };
}

const fields = Object.keys(counters());
function add(target, source) {
  for (const field of fields) target[field] += source[field];
}

function summarize(row) {
  const occupied = row.booked + row.external;
  const capacity = occupied + row.available;
  return { ...row, occupied, load: capacity ? (100 * occupied) / capacity : null };
}

function unitDays(unit, dates) {
  const days = new Map(dates.map((day) => [day, counters()]));
  for (const booking of unit.bookings) {
    const row = days.get(booking.checkIn);
    if (!row || booking.status === "cancelled") continue;
    row.arrivals++;
    row.total += booking.total;
    if (booking.payment === "confirmed") row.received += booking.prepayAmount;
    else row.due += booking.prepayAmount;
  }
  const busy = new Set(unit.busyDates);
  const closed = new Set(unit.manualClosedDates);
  const external = new Set(unit.externalDates);
  for (const [day, row] of days) {
    if (closed.has(day)) row.closed = 24;
    else if (external.has(day)) row.external = 24;
    else if (busy.has(day)) row.booked = 24;
    else for (const [start, end] of unit.busyHours[day] ?? []) row.booked += end - start;
    row.available = 24 - row.booked - row.external - row.closed;
  }
  return days;
}

export function report(units, dates) {
  const days = new Map(dates.map((day) => [day, counters()]));
  const total = counters();
  const rows = units.map((unit) => {
    const subtotal = counters();
    for (const [day, data] of unitDays(unit, dates)) {
      add(days.get(day), data);
      add(subtotal, data);
    }
    add(total, subtotal);
    return { ...summarize(subtotal), id: unit.id, name: unit.tabName };
  });
  const series = Array.from(days, ([day, data]) => ({ day, ...summarize(data) }));
  return { ...summarize(total), series, rows };
}

// The axis starts at zero. Fractional ticks only make sense for percentages.
export function scale(values, percent = false) {
  const peak = Math.max(0, ...values.filter((v) => v != null));
  if (!peak) return null;
  const raw = peak / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 3, 5, 10]
      .map((n) => n * power)
      .find((n) => n >= raw && (percent || Number.isInteger(n))) ?? 1;
  const top = Math.ceil(peak / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}
