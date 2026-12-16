const paths = {
  pin:"M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  home:"M3 10l9-7 9 7v11h-7v-7h-4v7H3z",
  calendar:"M3 5h18v16H3zM3 10h18M8 3v4m8-4v4",
  heart:"M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z",
  search:"M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  sort:"M7 20V4L3 8M7 4l4 4m6-4v16l4-4m-4 4-4-4",
  overview:"M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  register:"M5 4h14v17H5zM9 2v4m6-4v4M9 11h6m-6 5h5",
  chart:"M3 3v18h18M8 16v-4m5 4V6m5 10V9",
  refresh:"M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6",
  wallet:"M4 7V5l14-3v5M3 7h18v14H3zM21 12h-6v4h6",
  chat:"M21 11a9 9 0 0 1-12 8.5L3 21l1.5-5A9 9 0 1 1 21 11ZM8 10h8M8 14h5",
  arrow:"M4 12h16m-6-6 6 6-6 6",
  edit:"M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  clock:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2"
};
function icon(name) {
  return `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[name]}"/></svg>`;
}
document.querySelectorAll("[data-icon]").forEach(i => i.outerHTML = icon(i.dataset.icon));
let results = [];
let catalogScroll = 0;
const saved = new Set(JSON.parse(localStorage.savedStays || "[]"));
const startField = document.querySelector("#searchCheckIn");
const endField = document.querySelector("#searchCheckOut");
const plurals = new Intl.PluralRules("ru");
function nightsLabel(count) {
  return count + " " + ({one:"ночь",few:"ночи"}[plurals.select(count)] || "ночей");
}

function initDateSelects() {
  startField.min = addDays(TODAY_STR,1);
  startField.max = addDays(lastDay,-1);
  endField.min = addDays(selectedCheckIn,1);
  endField.max = lastDay;
  startField.value = selectedCheckIn;
  endField.value = selectedCheckOut;
}

function updateSearchDateLabel() {
  if (hourlySearch) {
    el("searchDateLabel").textContent=formatShortDate(el("hourDate").value||TODAY_STR)+" · цена за час";
    return;
  }
  el("searchDateLabel").textContent = formatRangeHuman(selectedCheckIn, selectedCheckOut)
    + " · " + nightsLabel(diffDays(selectedCheckIn, selectedCheckOut));
}

function applySearch() {
  if(hourlySearch) { if(el("hourDate").validity.valid) renderCatalog(); return; }
  if (!startField.validity.valid) return;
  endField.min = addDays(startField.value,1);
  if (endField.value <= startField.value) endField.value = endField.min;
  if (!endField.validity.valid) return;
  selectedCheckIn = startField.value;
  selectedCheckOut = endField.value;
  renderCatalog();
}
document.querySelector("#searchBar").onchange = e => { if (e.target.id !== "query") applySearch(); };
document.querySelector("#searchBar").onsubmit = async e => {
  e.preventDefault();
  await refresh();
  applySearch();
  if (innerWidth < 760) document.querySelector(".catalog-tools").scrollIntoView({behavior:"smooth"});
};
function pressed(id) { return el(id).getAttribute("aria-pressed") === "true"; }
for (const id of ["onlySaved","noDeposit"]) {
  document.getElementById(id).onclick = () => {
    el(id).setAttribute("aria-pressed", !pressed(id));
    renderCatalog();
  };
}
document.querySelector("#sortOrder").onchange = () => renderCatalog();
document.querySelector("#resetFiltersBtn").onclick = () => {
  el("locationFilter").value = el("typeFilter").value = "all";
  el("query").value = "";
  el("sortOrder").value = "";
  for (const id of ["onlySaved","noDeposit"]) el(id).setAttribute("aria-pressed","false");
  selectedCheckIn = defaultArrival;
  selectedCheckOut = defaultDeparture;
  initDateSelects();
  searchHours(false);
};
function favorite(id) {
  if (saved.has(id)) saved.delete(id);
  else saved.add(id);
  localStorage.savedStays = JSON.stringify([...saved]);
  renderCatalog();
}

function nextPhoto(img, id) {
  const p = properties.find(p => p.id === id);
  const next = Number(img.dataset.next || 1);
  if (next >= p.photos.length) { img.hidden = true; return; }
  img.dataset.next = next+1;
  img.src = p.photos[next];
}

function renderCatalog() {
  updateSearchDateLabel();
  const location = el("locationFilter").value;
  const regions = [...new Set(properties.map(p => p.region))].sort((a,b)=>a.localeCompare(b,"ru"));
  const towns = [...new Set(properties.filter(p=>p.city && p.city!==p.region).map(p=>p.city))].sort((a,b)=>a.localeCompare(b,"ru"));
  const filter = el("locationFilter");
  const signature = JSON.stringify([regions,towns]);
  if (signature !== filter.dataset.options) {
    filter.dataset.options = signature;
    filter.replaceChildren(new Option("Весь Кыргызстан","all"));
    for (const name of regions) filter.add(new Option(name,name));
    if (towns.length) {
      const group = document.createElement("optgroup");
      group.label="Иссык-Куль · города и сёла";
      for (const name of towns) group.append(new Option(name,name));
      filter.append(group);
    }
    filter.value=location;
  }
  const type = el("typeFilter").value;
  const words = normalized(el("query").value).split(/\s+/);
  const filtered = properties.filter(p =>
    words.every(word => normalized([p.title,p.locationText,p.tabName,p.region,p.categoryLabel,p.description,...p.tags,...p.amenities].join(" ")).includes(word)) &&
    (location === "all" || p.region === location || p.city === location) && (type === "all" || p.type === type)
    && (!pressed("onlySaved") || saved.has(p.id)) && (!pressed("noDeposit") || p.prepayPercent === 0)
    && (hourlySearch ? hoursLeft(p,el("hourDate").value)>0 : isRangeFree(p, selectedCheckIn, selectedCheckOut)));
  const nights = diffDays(selectedCheckIn,selectedCheckOut);
  const price = mapPrice;
  const order = el("sortOrder").value;
  if (order) filtered.sort((a,b) => (price(a)-price(b)) * (order === "desc" ? -1 : 1));
  results=filtered;
  syncMap(filtered);
  el("mapIntro").textContent=filtered.some(p=>p.sourceId) ? "Для объявлений с Lalafo цены и свободные даты показаны для демо. Оригинал доступен в карточке." : "";
  el("foundCountText").textContent = "Посуточная аренда · " + filtered.length;
  el("emptyState").classList.toggle("hidden", filtered.length > 0);
  el("emptyState").querySelector("p").textContent = pressed("onlySaved") ?
    "Нет избранных вариантов для этих дат и фильтров. Нажмите на сердце в карточке, чтобы сохранить жильё." :
    "Попробуйте другие даты, локацию или тип жилья.";
  el("listingsContainer").innerHTML = filtered.map(p => `
    <article class="listing-card">
      <div class="stay-photo">
        <button aria-label="Открыть ${p.tabName}" onclick="openPropertyDetail(${p.id})">
          <img loading="lazy" decoding="async" src="${p.photos[0]}" onerror="nextPhoto(this,${p.id})" alt="${p.tabName}">
        </button>
        <span>${p.type === "apartment" ? "Квартира" : "Загородное жильё"}</span>
        <button class="save" aria-pressed="${saved.has(p.id)}" aria-label="В избранное" onclick="favorite(${p.id})">${icon("heart")}</button>
      </div>
      <div class="stay-info">
        <div class="place">${icon("pin")}${p.locationText}</div>
        <button class="stay-title" onclick="openPropertyDetail(${p.id})">${p.tabName}</button>
        <div class="features">${p.tags.join(" · ")}</div>
        <div class="stay-total"><strong>${formatKGS(price(p))}</strong> за ${hourlySearch?"час":nightsLabel(nights)}</div>
        <div class="deposit">${hourlySearch?hoursLeft(p,el("hourDate").value)+" ч свободно":p.prepayPercent ? "Предоплата " + formatKGS(Math.round(price(p)*p.prepayPercent/100)) : "Без предоплаты"}</div>
        <div class="actions">
          <button class="btn card-book-btn" onclick="${hourlySearch?"hourDialog("+p.id+",el('hourDate').value)":"openPropertyDetail("+p.id+")"}">${hourlySearch?"Выбрать часы":"Выбрать даты"} ${icon("arrow")}</button>
          <button class="btn btn-outline chat-link" aria-label="Написать хозяину" onclick="writeHost(${p.id})">${icon("chat")} Чат</button>
        </div>
        <button class="show-pin" ${located(p) ? "" : "hidden"} onclick="focusProperty(${p.id})">Показать на карте</button>
      </div>
    </article>`).join("");
}

function normalized(value) {
  return value.toLowerCase().replaceAll("ё","е").replace(/[-‑–]/g," ").trim();
}
document.querySelector("#query").oninput = () => { if (properties.length) renderCatalog(); };
