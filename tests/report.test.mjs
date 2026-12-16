import assert from "node:assert/strict";
import test from "node:test";
import { report, scale } from "../frontend/host/report.mjs";

const dates = ["2026-12-30", "2026-12-31", "2027-01-01"];
const blank = {
  id: 1,
  tabName: "А",
  bookings: [],
  busyDates: [],
  externalDates: [],
  busyHours: {},
  manualClosedDates: [],
};

test("Закрытые часы исключаются из общей ёмкости, внешние считаются отдельно", () => {
  const sample = {
    ...blank,
    busyDates: dates.slice(0, 2),
    externalDates: [dates[1]],
    manualClosedDates: [dates[2]],
  };
  const r = report([sample, { ...blank, id: 2 }], dates);
  assert.equal(r.booked, 24);
  assert.equal(r.external, 24);
  assert.equal(r.closed, 24);
  assert.equal(r.available, 72);
  assert.equal(r.load, 40);
  assert.deepEqual(
    r.series.map((d) => d.load),
    [50, 50, 0],
  );
  assert.equal(report([sample], [dates[2]]).load, null);
});

test("Почасовые брони суммируются без округления до суток", () => {
  const r = report(
    [
      {
        ...blank,
        busyHours: {
          [dates[0]]: [
            [7, 9],
            [20, 24],
          ],
        },
      },
    ],
    dates,
  );
  assert.equal(r.occupied, 6);
  assert.equal(r.series[0].load, 25);
  assert.equal(r.available, 66);
});

test("В периоде с заездом суммы совпадают по дням и объектам, отмены не попадают в отчёт", () => {
  const booking = {
    checkIn: dates[0],
    total: 5500,
    prepayAmount: 550,
    status: "reserved",
    payment: "confirmed",
  };
  const units = [
    { ...blank, bookings: [booking, { ...booking, status: "cancelled" }] },
    { ...blank, id: 2, bookings: [{ ...booking, checkIn: dates[2], payment: "reported" }] },
  ];
  const r = report(units, dates);
  assert.equal(r.total, 11000);
  assert.equal(r.arrivals, 2);
  assert.equal(r.due, 550);
  assert.equal(r.received, 550);
  assert.deepEqual(
    r.series.map((d) => d.total),
    [5500, 0, 5500],
  );
  assert.equal(report(units, dates.slice(1)).received, 0);
  for (const key of ["total", "due", "received", "arrivals", "occupied", "available"]) {
    for (const rows of [r.rows, r.series])
      assert.equal(
        rows.reduce((n, row) => n + row[key], 0),
        r[key],
      );
  }
});

test("Масштаб учитывает малые доли процента и большие суммы", () => {
  assert.equal(scale([null, 0]), null);
  for (const n of [0.038, 0.65, 1, 2, 7, 25, 100, 17500, 1250000]) {
    const { top, ticks } = scale([0, n], n < 1);
    assert.ok(top >= n && top <= n * 2);
    assert.equal(ticks.at(-1), top);
    assert.equal(ticks[0], 0);
  }
});
