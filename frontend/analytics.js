// Суммы относятся к дате заезда. Загрузка считается по каждой часы отдельно.
function report(units, start, length) {
  const days = Array.from({length}, (_, i) => addDays(start, i)).filter(day => day < lastDay);
  const excluded = b => b.status === "cancelled";
  const arrivals = units.flatMap(p => p.bookings).filter(b => !excluded(b) && days.includes(b.checkIn));
  const byDay = days.map(day => {
    const occupied = units.reduce((n,p)=>n+(p.busyDates.includes(day)?24:occupiedHours(p,day)),0);
    const closed = 24*units.filter(p => p.manualClosedDates.includes(day)).length;
    const stays = arrivals.filter(b => b.checkIn === day);
    return {day, occupied, closed, available:24*units.length - occupied - closed,
      total:stays.reduce((sum,b) => sum+b.total,0)};
  });
  const sum = key => byDay.reduce((acc,rv) => acc+rv[key],0);
  const occupied = sum("occupied"), available = sum("available");
  const received = arrivals.filter(b => b.payment === "confirmed").reduce((sum,b) => sum+b.prepayAmount,0);
  const due = arrivals.filter(b => b.payment !== "confirmed").reduce((sum,b) => sum+b.prepayAmount,0);
  return {byDay, occupied, available, closed:sum("closed"), total:sum("total"), arrivals,
    received, due, load:occupied + available ? Math.round(100*occupied/(occupied+available))+"%" : "—"};
}

function stats(r) {
  const cards = [
    ["register","Брони",r.arrivals.length,"По дате заезда"],
    ["chart","Загрузка",r.load,`${r.occupied} из ${r.available+r.occupied} доступных часов`],
    ["wallet","Сумма броней",formatKGS(r.total),"По дате заезда"],
    ["clock","К предоплате",formatKGS(r.due),"Без подтверждения"]
  ];
  return `<div class="stats">${cards.map(([symbol,title,value,hint]) => `
    <article class="box metric"><span>${icon(symbol)}${title}</span><strong>${value}</strong><small>${hint}</small></article>`).join("")}</div>`;
}

function plot(r) {
  const total = r.occupied+r.closed+r.available;
  const slices = [["Занято",r.occupied,"#0a9961"],["Закрыто",r.closed,"#f8b654"],["Свободно",r.available,"#e1ede9"]];
  const stop = 100*r.occupied/total, stop2 = 100*(r.occupied+r.closed)/total;
  const max = pms.money ? Math.max(1,...r.byDay.map(d=>d.total)) : 24*selectedUnits().length;
  const label = v => pms.money ? formatKGS(v) : String(v);
  const ticks = [...new Set([max,Math.round(max/2),0])];
  return `<div class="plots">
    <article class="box">
      <div class="box-title"><h2>${pms.money ? "Сумма по заездам" : "Занято часов по дням"}</h2>
      <div class="segments"><button aria-pressed="${!pms.money}" onclick="changePms({money:false})">Часы</button>
      <button aria-pressed="${pms.money}" onclick="changePms({money:true})">Сумма</button></div></div>
      <div class="graph" style="--axis:${pms.money ? 90 : 28}px">
        ${ticks.map(v=>`<div class="tick" style="bottom:${100*v/max}%"><span>${label(v)}</span></div>`).join("")}
        ${r.byDay.map((d,i)=>{
          const value = pms.money ? d.total : d.occupied;
          const title = formatShortDate(d.day)+" · "+label(value);
          return `<div class="column" tabindex="0" aria-label="${title}" data-value="${title}">
            <div style="height:${100*value/max}%"></div><span>${i % (r.byDay.length>15?3:2)===0 ? d.day.slice(-2) : ""}</span></div>`;
        }).join("")}
      </div>
      <small>${r.byDay.length===1 ? formatShortDate(r.byDay[0].day) : formatRangeHuman(r.byDay[0].day, r.byDay.at(-1).day)} · ${pms.money ? "Полная стоимость броней" : "Включая внешнюю занятость"}</small>
    </article>
    <article class="box"><h2>Часы по объектам</h2>
      <div class="ring" style="background:conic-gradient(#0a9961 ${stop}%,#f8b654 ${stop}% ${stop2}%,#e1ede9 ${stop2}%)">
        <div><strong>${total}</strong><small>всего</small></div>
      </div>
      ${slices.map(([name,count,col])=>`<div class="legend"><i style="background:${col}"></i>${name}<b>${count}</b></div>`).join("")}
    </article>
  </div>`;
}

function breakdown(units,r) {
  const rows = units.map(p => ({p, ...report([p],pms.start,pms.days)})).sort((a,b)=>b.total-a.total);
  return `<article class="box">
    <div class="box-title"><h2>Показатели по объектам</h2><button class="tool" onclick="exportReport()">Скачать CSV</button></div>
    <div class="scroll"><table><thead><tr><th>Объект</th><th>Загрузка</th><th>Заезды</th><th>Сумма броней</th><th>Предоплата получена</th><th>Ожидается</th></tr></thead><tbody>
    ${rows.map(d=>`<tr><td>${d.p.tabName}</td><td>${d.load}</td><td>${d.arrivals.length}</td><td>${formatKGS(d.total)}</td><td>${formatKGS(d.received)}</td><td>${formatKGS(d.due)}</td></tr>`).join("")}
    <tr class="totals"><td>Итого</td><td>${r.load}</td><td>${r.arrivals.length}</td><td>${formatKGS(r.total)}</td><td>${formatKGS(r.received)}</td><td>${formatKGS(r.due)}</td></tr></tbody></table></div>
    <small>Загрузка учитывает брони в ожидании предоплаты и внешние блокировки. Закрытые вручную часы исключены. Суммы относятся к дате заезда, без отмен. Предоплату подтверждает хозяин.</small>
  </article>`;
}

function exportReport() {
  const lines = [["Объект","Загрузка","Занято часов","Закрыто часов","Заезды","Сумма броней KGS","Получено предоплат KGS","Ожидается KGS"]];
  for (const p of selectedUnits()) {
    const r = report([p], pms.start, pms.days);
    lines.push([p.tabName,r.load,r.occupied,r.closed,r.arrivals.length,r.total,r.received,r.due]);
  }
  const csv = lines.map(row => row.map(v => '"' + String(v).replaceAll('"','""') + '"').join(";")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  const days = report(selectedUnits(),pms.start,pms.days).byDay;
  link.download = `report-${pms.start}-${days.at(-1).day}.csv`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
