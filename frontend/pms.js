const sections = {overview:"Обзор",calendar:"Календарь",register:"Брони",home:"Объекты и цены",chart:"Аналитика"};
const initialPms = {tab:"overview",unit:0,days:14,start:null,money:false,search:"",status:""};
const pms = {...initialPms};
const selectedUnits = () => properties.filter(p => !pms.unit || p.id === pms.unit);
const byId = id => properties.find(p => p.id === id);
const allStays = units => units.flatMap(p => p.bookings.map(b => ({...b,unit:p}))).sort((a,b)=>a.checkIn.localeCompare(b.checkIn) || a.startHour-b.startHour);
const stayById = id => allStays(properties).find(b=>b.id === id);
const statuses = {waiting:"Ждём предоплату",reported:"Проверить перевод",confirmed:"Подтверждена",
  in_house:"Проживает",completed:"Завершена",cancelled:"Отменена"};
const state = b => b.status === "reserved" ? b.payment : b.status;
const pill = b => `<span class="state ${state(b)}">${statuses[state(b)]}</span>`;
const amount = n => n.toLocaleString("ru-RU");
const options = unit => properties.map(p=>`<option value="${p.id}" ${unit===p.id?"selected":""}>${p.tabName}</option>`).join("");

function clearPms() {
  Object.assign(pms,initialPms);
  for (const id of ["pmsBody","pmsFilters","editor"]) el(id).replaceChildren();
}
function changePms(changes) {
  Object.assign(pms,changes);
  renderHostDashboard();
}
function go(tab) {
  changePms({tab,search:"",status:""});
  window.scrollTo(0,0);
}
function renderHostDashboard() {
  if (currentRole !== "host") return;
  const earliest = pms.tab === "chart" ? addDays(TODAY_STR,-365) : TODAY_STR;
  if (!pms.start) pms.start=TODAY_STR;
  if (pms.start < earliest) pms.start=earliest;
  const {tab,unit,start,days} = pms;
  el("pmsNav").innerHTML = Object.entries(sections).map(([key,title])=>
    `<button aria-pressed="${tab===key}" onclick="go('${key}')">${icon(key)}${title}</button>`).join("");
  el("pmsTitle").textContent = sections[tab];
  el("pmsDate").textContent = parseISO(TODAY_STR).toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const units = selectedUnits();
  const range = ["overview","calendar","chart"].includes(tab);
  const r = report(units,start,days);
  const end = r.byDay.at(-1).day;
  el("pmsFilters").innerHTML = `
    <select aria-label="Объект" onchange="changePms({unit:+this.value})"><option value="0">Все объекты (${properties.length})</option>${options(unit)}</select>
    ${range ? `<div class="range-controls">
      <button title="Назад" ${start<=earliest?"disabled":""} onclick="changePms({start:addDays(pms.start,-pms.days)})">‹</button>
      <input aria-label="Начало периода" type="date" min="${earliest}" max="${addDays(lastDay,-1)}" value="${start}" onchange="if(this.value && this.validity.valid) changePms({start:this.value})">
      <button title="Вперёд" ${addDays(end,1)>=lastDay?"disabled":""} onclick="changePms({start:addDays(pms.start,pms.days)})">›</button>
    </div>
    <select aria-label="Период" onchange="changePms({days:+this.value})">${[7,14,30].map(n=>`<option value="${n}" ${days===n?"selected":""}>${n} дней</option>`).join("")}</select>
    <button class="text-link" onclick="changePms({start:TODAY_STR})">Сегодня</button>
    <small>по ${formatShortDate(end)} включительно</small>` : ""}
    ${tab==="register" ? `<input type="search" placeholder="Имя, номер или телефон" aria-label="Поиск брони" id="staySearch" oninput="pms.search=this.value; filterStays()">
    <select aria-label="Статус" onchange="pms.status=this.value; filterStays()"><option value="">Все статусы</option>${Object.entries(statuses).map(([k,v])=>`<option value="${k}" ${pms.status===k?"selected":""}>${v}</option>`).join("")}</select>` : ""}`;
  const body = el("pmsBody");
  if (tab==="register") {
    el("staySearch").value=pms.search;
    filterStays();
  } else if (tab==="calendar") body.innerHTML=calendarTable(units,r);
  else if (tab==="home") body.innerHTML=rateTable(units);
  else {
    const upcoming = allStays(units).filter(b=>b.status!=="cancelled" && b.checkIn<=end && b.checkOut>=start);
    body.innerHTML = stats(r) + plot(r) + (tab==="chart" ? breakdown(units,r) :
      stayTable(upcoming.slice(0,6),"Проживания и выезды",true));
  }
}

function filterStays() {
  const query = pms.search.toLowerCase().replace(/[\s()-]/g,"");
  const result = allStays(selectedUnits()).filter(b=>
    (!pms.status || state(b)===pms.status) && [b.guestName,b.phone,"#"+b.id].some(v=>v.toLowerCase().replace(/[\s()-]/g,"").includes(query)));
  el("pmsBody").innerHTML = stayTable(result,"Все даты · "+result.length);
}

function stayTable(rows,title,overview=false) {
  return `<article class="box">
    <div class="box-title"><h2>${title}</h2>${overview?`<button class="text-link" onclick="go('register')">Все брони →</button>`:""}</div>
    ${rows.length ? `<div class="scroll"><table><thead><tr><th>Гость</th><th>Объект</th><th>Заезд и выезд</th><th>Стоимость</th><th>Статус</th><th></th></tr></thead>
    <tbody>${rows.map(b=>`<tr class="clickable" onclick="stayDetails(${b.id})">
      <td><button class="name" title="Открыть бронь">${escapeHTML(b.guestName)}</button><small>№${b.id} · ${b.phone}</small></td>
      <td>${b.unit.tabName}</td>
      <td>${bookingWhen(b)}<small>${durationText(b)}</small></td>
      <td><b>${formatKGS(b.total)}</b></td><td>${pill(b)}</td><td>${icon("arrow")}</td>
    </tr>`).join("")}</tbody></table></div>`:'<p class="quiet">Нет броней по выбранным условиям.</p>'}
  </article>`;
}

function calendarTable(units,r) {
  const days = r.byDay.map(d=>d.day);
  return `<article class="box">
    <h2>Занятость · ${formatRangeHuman(days[0],days.at(-1))}</h2>
    <p class="tip">Выберите свободную ночь для брони или закрытия. Нажмите на имя гостя, чтобы открыть бронь.</p>
    <div class="scroll"><table class="planner"><thead><tr><th>Объект / KGS</th>${days.map(d=>`<th class="${isWeekendDate(d)?"weekend":""}">${parseISO(d).toLocaleDateString("ru-RU",{weekday:"short"})}<b>${d.slice(-2)}</b></th>`).join("")}</tr></thead>
    <tbody>${units.map(p=>`<tr><td><button class="name" onclick="editRate(${p.id})">${p.tabName}</button></td>${calendarRow(p,days)}</tr>`).join("")}</tbody></table></div>
    <div class="planner-key"><span>Цена за ночь</span><span class="state confirmed">Бронь</span><span class="state waiting">Ждём оплату</span><span class="state cancelled">Закрыто вручную</span><span class="state external">Внешняя занятость</span></div>
  </article>`;
}

function calendarRow(p,days) {
  let html="";
  for (let i=0;i<days.length;i++) {
    const day=days[i];
    const used=occupiedHours(p,day);
    if(used) {
      html+=`<td><button class="block part-day" onclick="hourDialog(${p.id},'${day}')">${used} ч зан.</button></td>`;
      continue;
    }
    const b=p.bookings.find(b=>b.status!=="cancelled" && b.checkIn<=day && day<b.checkOut);
    if (b) {
      const span=Math.min(days.length-i,diffDays(day,b.checkOut));
      html+=`<td colspan="${span}"><button class="block ${state(b)}" onclick="stayDetails(${b.id})">${escapeHTML(b.shortName)}</button></td>`;
      i+=span-1;
    } else if (p.busyDates.includes(day)) html+='<td class="external">Занято</td>';
    else {
      const closed=p.manualClosedDates.includes(day);
      html+=`<td><button class="block ${closed?"cancelled":"free"}" onclick="dayActions(${p.id},'${day}')">${closed?"Закрыто":amount(getNightRate(p,day))}</button></td>`;
    }
  }
  return html;
}

function rateTable(units) {
  return `<article class="box"><h2>Тарифы за ночь</h2><p class="tip">Изменения применяются только к новым броням.</p>
    <div class="scroll"><table><thead><tr><th>Жильё</th><th>Вс – чт</th><th>Пт – сб</th><th>Предоплата</th><th></th></tr></thead><tbody>
    ${units.map(p=>`<tr class="clickable" onclick="editRate(${p.id})">
      <td><div class="unit-name">${thumbnail(p)}<div><b>${p.tabName}</b><small>${p.locationText}</small></div></div></td>
      <td>${formatKGS(p.weekdayPrice)}</td><td>${formatKGS(p.weekendPrice)}</td><td>${p.prepayPercent}%</td>
      <td><button class="tool">${icon("edit")} Изменить</button></td>
    </tr>`).join("")}</tbody></table></div></article>`;
}

function editPanel(title,html) {
  const panel = el("editor");
  panel.innerHTML = `<div class="box-title"><h2 id="editorTitle">${title}</h2><button class="close-x" aria-label="Закрыть" onclick="el('editor').close()">×</button></div>${html}`;
  if (!panel.open) panel.showModal();
}

let toastTimer;
function toast(text) {
  clearTimeout(toastTimer);
  el("toast").textContent = text;
  el("toast").hidden=false;
  toastTimer=setTimeout(()=>el("toast").hidden=true,3000);
}

async function savePms(path,method,body,notice) {
  const panel=el("editor");
  const actions = [...panel.querySelectorAll("button")];
  actions.forEach(btn=>btn.disabled=true);
  try {
    await api("/host/"+path,method,body);
    panel.close();
    toast(notice);
  } catch (e) {
    alert(e.message);
    actions.forEach(btn=>btn.disabled=false);
  }
  if (currentRole==="host") await switchRole("host");
  if (panel.open && el("manualAdd")) updateManualPrice();
}

function dayActions(id, day) {
  const p=byId(id), closed=p.manualClosedDates.includes(day);
  editPanel(formatShortDate(day),`
    <h3>${p.tabName}</h3>
    <button class="btn btn-outline" onclick="el('editor').close();hourDialog(${id},'${day}')">Часы занятости · ${formatKGS(p.hourlyPrice)} / ч</button>
    ${closed?"<p>Ночь закрыта вручную.</p>":`<p>${formatKGS(getNightRate(p,day))} за ночь</p>
      <button class="btn btn-green" onclick="newStay(${id},'${day}')">＋ Новая бронь</button>`}
    <button class="btn btn-outline" ${day===TODAY_STR?"disabled":""} onclick="savePms('properties/${id}/calendar/${day}?closed=${!closed}','PUT',undefined,'Календарь обновлён')">
    ${day===TODAY_STR?"Сегодня закрыть нельзя":closed?"Открыть ночь для брони":"Закрыть эту ночь"}</button>`);
}

function editRate(id) {
  const p=byId(id);
  editPanel("Тарифы и предоплата",`
    <h3>${p.tabName}</h3>
    <form id="rateForm">
      <div class="fields">
        <label>Вс – чт, KGS<input id="baseRate" type="number" min="1" max="1000000" value="${p.weekdayPrice}" required></label>
        <label>Пт – сб, KGS<input id="peakRate" type="number" min="1" max="1000000" value="${p.weekendPrice}" required></label>
      </div>
      <label>Цена за час, KGS<input id="hourRate" type="number" min="1" max="1000000" value="${p.hourlyPrice}" required></label>
      <label>Предоплата<select id="prepay">${[0,10,20,30].map(v=>`<option ${v===p.prepayPercent?"selected":""} value="${v}">${v}%</option>`).join("")}</select></label>
      <div class="note">
        <b>Подсказка из демо · ${formatKGS(p.suggestedPrice)}</b><p>${p.priceHint}</p>
        <button type="button" class="text-link" id="suggestPrice">Подставить тариф</button>
      </div>
      <button class="btn btn-green">Сохранить тарифы</button>
    </form>`);
  el("suggestPrice").onclick=()=>{
    el("baseRate").value=p.suggestedPrice;
    el("peakRate").value=Math.max(+el("peakRate").value,p.suggestedPrice);
  };
  el("rateForm").onsubmit=e=>{
    e.preventDefault();
    savePms("properties/"+id,"PATCH",{hourlyPrice:+el("hourRate").value,weekdayPrice:+el("baseRate").value,weekendPrice:+el("peakRate").value,
      prepayPercent:+el("prepay").value},"Тарифы сохранены");
  };
}

function newStay(unit=pms.unit||properties[0].id, day=pms.start<TODAY_STR?TODAY_STR:pms.start) {
  editPanel("Новая бронь",`<form id="manualAdd">
    <label>Жильё<select id="newUnit">${options(unit)}</select></label>
    <div class="fields">
      <label>Заезд<input id="newStart" type="date" min="${TODAY_STR}" max="${addDays(lastDay,-1)}" value="${day}" required></label>
      <label>Выезд<input id="newEnd" type="date" value="${addDays(day,1)}" max="${lastDay}" required></label>
    </div>
    <button type="button" class="btn btn-outline" onclick="el('editor').close();hourDialog(+el('newUnit').value,el('newStart').value)">Выбрать часы</button>
    <label>Имя гостя<input id="newName" required minlength="2" maxlength="80"></label>
    <label>Телефон<input id="newPhone" type="tel" required placeholder="+996 XXX XXX XXX" maxlength="24"></label>
    <div id="manualPrice" class="note"></div>
    <button class="btn btn-green" id="manualSubmit">Создать бронь</button>
  </form>`);
  el("manualAdd").onchange=updateManualPrice;
  updateManualPrice();
  el("manualAdd").onsubmit=e=>{
    e.preventDefault();
    const p=byId(+el("newUnit").value);
    const checkIn=el("newStart").value,checkOut=el("newEnd").value;
    const phone=el("newPhone").value.trim();
    if (!/^\+996[0-9]{9}$/.test(phone.replace(/[ ()-]/g,""))) return alert("Введите номер +996 XXX XXX XXX");
    savePms("properties/"+p.id+"/bookings","POST",{checkIn,checkOut,guestName:el("newName").value.trim(),phone,
      expectedTotal:calculateStayCost(p,checkIn,checkOut).total,expectedPrepay:p.prepayPercent},"Бронь создана");
  };
}

function updateManualPrice() {
  const p=byId(+el("newUnit").value);
  const start=el("newStart"), end=el("newEnd");
  if (start.validity.valid) {
    end.min=addDays(start.value,1);
    if (end.value<end.min) end.value=end.min;
  }
  const valid=start.validity.valid && end.validity.valid;
  const blocked=[...p.busyDates,...p.manualClosedDates,...Object.keys(p.busyHours)].find(d=>d>=start.value && d<end.value);
  el("manualSubmit").disabled=!valid || !!blocked;
  if (!valid || blocked) {
    el("manualPrice").textContent=blocked?"Занято "+formatShortDate(blocked)+". Измените даты.":"Проверьте даты";
    return;
  }
  const cost=calculateStayCost(p,start.value,end.value);
  el("manualPrice").textContent=`${nightsLabel(cost.nights)} · ${formatKGS(cost.total)} · предоплата ${formatKGS(cost.total*p.prepayPercent/100)}`;
}

function stayDetails(id) {
  const b=stayById(id);
  const reserved=b.status==="reserved", paid=b.payment==="confirmed";
  const action=(code,text,style="btn-green")=>`<button class="btn ${style}" onclick="stayAction(${id},'${code}')">${text}</button>`;
  editPanel("Бронь №"+id,`
    <div class="box-title"><h3>${escapeHTML(b.guestName)}</h3>${pill(b)}</div>
    <a href="tel:${b.phone.replaceAll(" ","")}">${b.phone}</a>
    <div class="note">
      <b>${b.unit.tabName}</b><p>${bookingWhen(b)} · ${durationText(b)}</p>
      <p>Итого <b>${formatKGS(b.total)}</b></p>
      <p>Предоплата ${formatKGS(b.prepayAmount)} · остаток ${formatKGS(b.total-b.prepayAmount)}</p>
    </div>
    ${b.chatId?`<button class="btn btn-outline" onclick="el('editor').close();openChat(${b.chatId})">${icon("chat")} Открыть чат</button>`:""}
    ${reserved && !paid ? action("confirm","Подтвердить предоплату"):""}
    ${reserved && paid && (b.startHour==null?b.checkIn<=TODAY_STR && TODAY_STR<b.checkOut:b.checkIn===TODAY_STR && currentHour>=b.startHour && currentHour<b.endHour) ? action("arrive","Отметить заезд"):""}
    ${b.status==="in_house" && (b.checkOut<TODAY_STR || b.checkOut===TODAY_STR && currentHour>=(b.endHour||0)) ? action("depart","Отметить выезд"):""}
    <label>Заметка хозяина<textarea id="privateNote" maxlength="1500" rows="3" placeholder="Время прибытия, пожелания…"></textarea></label>
    ${action("note","Сохранить заметку","btn-outline")}
    ${reserved ? action("cancel","Отменить бронь","danger"):""}`);
  el("privateNote").value=b.note;
}
function stayAction(id,action) {
  if (action==="cancel" && !confirm("Отменить бронь и освободить даты? Возврат денег согласуйте с гостем напрямую.")) return;
  if (action==="confirm" && !confirm("Вы проверили поступление предоплаты от гостя?")) return;
  savePms("bookings/"+id,"PATCH",{action,note:el("privateNote").value},action==="cancel"?"Бронь отменена":"Изменения сохранены");
}
