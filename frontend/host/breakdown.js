const columns = [
  ["name", "Объект"],
  ["load", "Загрузка"],
  ["occupied", "Занято, ч"],
  ["arrivals", "Заезды"],
  ["total", "Сумма, сом"],
  ["received", "Предоплата, сом"],
  ["due", "Ожидается, сом"],
];
const pageSize = 8;

function format(row, key) {
  if (key === "name") return escapeHTML(row.name);
  if (row[key] == null) return "—";
  return amount(row[key]) + (key === "load" ? "%" : "");
}

function exportCSV(report, rows) {
  const quote = (n) => '"' + String(n).replaceAll('"', '""') + '"';
  const data = [
    ...columns,
    ["booked", "Брони, ч"],
    ["external", "Внешняя занятость, ч"],
    ["closed", "Закрыто, ч"],
    ["available", "Свободно, ч"],
  ];
  const lines = [data.map(([, label]) => label)];
  for (const row of rows) {
    lines.push(
      data.map(([key]) => {
        if (key === "name" && /^\s*[=+@-]/.test(row.name)) return "'" + row.name;
        if (key === "load") return format(row, key);
        return row[key];
      }),
    );
  }
  const csv = lines.map((row) => row.map(quote).join(";")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = `report-${report.series[0].day}-${report.series.at(-1).day}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function mountBreakdown(root, report) {
  const panel = document.createElement("article");
  panel.className = "box breakdown";
  root.append(panel);
  let sort = "total",
    descending = true,
    offset = 0;
  const rows = report.rows;
  el("exportReport").onclick = () => exportCSV(report, rows);

  function draw() {
    rows.sort((a, b) => {
      if (a[sort] === null || b[sort] === null) return (a[sort] === null) - (b[sort] === null);
      const diff = sort === "name" ? a.name.localeCompare(b.name, "ru") : a[sort] - b[sort];
      return (descending ? -diff : diff) || b.occupied - a.occupied || a.id - b.id;
    });
    const headings = columns.map(
      ([
        key,
        label,
      ]) => `<th aria-sort="${key !== sort ? "none" : descending ? "descending" : "ascending"}">
      <button data-sort="${key}">${label} ${key === sort ? (descending ? "↓" : "↑") : ""}</button></th>`,
    );
    const visible = rows.slice(offset, offset + pageSize);
    const cells = (row) =>
      columns
        .slice(1)
        .map(([key]) => `<td>${format(row, key)}</td>`)
        .join("");
    panel.innerHTML = `<div class="box-title"><h2>По объектам</h2>
      <small>Ожидается предоплата · <b>${amount(report.due)} сом</b></small></div>
      <div class="scroll"><table><thead><tr>${headings.join("")}</tr></thead>
      <tbody>${visible
        .map(
          (
            row,
          ) => `<tr><td><button class="name" data-unit="${row.id}">${format(row, "name")}</button></td>
        ${cells(row)}</tr>`,
        )
        .join("")}</tbody>
      <tfoot><tr class="totals"><td>Итого</td>${cells(report)}</tr></tfoot></table></div>
      ${
        rows.length > pageSize
          ? `<div class="pages"><small>${offset + 1}–${offset + visible.length} из ${rows.length}</small>
        <button class="tool" data-step="-1" ${offset === 0 ? "disabled" : ""}>Назад</button>
        <button class="tool" data-step="1" ${offset + pageSize >= rows.length ? "disabled" : ""}>Далее</button></div>`
          : ""
      }`;
  }
  panel.onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const { unit, sort: key, step } = button.dataset;
    if (unit) {
      changePms({ unit: Number(unit) });
      window.scrollTo(0, 0);
      return;
    }
    if (key) {
      descending = key === sort ? !descending : key !== "name";
      sort = key;
      offset = 0;
    }
    if (step) offset += Number(step) * pageSize;
    draw();
  };
  draw();
}
