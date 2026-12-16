let results = [];
let catalogScroll = 0;
const saved = new Set(JSON.parse(localStorage.savedStays || "[]"));
const startField = document.querySelector("#searchCheckIn");
const endField = document.querySelector("#searchCheckOut");
const plurals = new Intl.PluralRules("ru");
function nightsLabel(count) {
  return count + " " + ({ one: "ночь", few: "ночи" }[plurals.select(count)] || "ночей");
}

function initDateSelects() {
  startField.min = addDays(TODAY_STR, 1);
  startField.max = addDays(lastDay, -1);
  endField.min = addDays(selectedCheckIn, 1);
  endField.max = lastDay;
  startField.value = selectedCheckIn;
  endField.value = selectedCheckOut;
}

function updateSearchDateLabel() {
  if (hourlySearch) {
    el("searchDateLabel").textContent =
      formatShortDate(el("hourDate").value || TODAY_STR) + " · цена за час";
    return;
  }
  el("searchDateLabel").textContent =
    formatRangeHuman(selectedCheckIn, selectedCheckOut) +
    " · " +
    nightsLabel(diffDays(selectedCheckIn, selectedCheckOut));
}

function applySearch() {
  if (hourlySearch) {
    if (el("hourDate").validity.valid) renderCatalog();
    return;
  }
  if (!startField.validity.valid) return;
  endField.min = addDays(startField.value, 1);
  if (endField.value <= startField.value) endField.value = endField.min;
  if (!endField.validity.valid) return;
  selectedCheckIn = startField.value;
  selectedCheckOut = endField.value;
  renderCatalog();
}
document.querySelector("#searchBar").onchange = (e) => {
  if (e.target.id !== "query") applySearch();
};
document.querySelector("#searchBar").onsubmit = async (e) => {
  e.preventDefault();
  await refresh();
  applySearch();
  if (innerWidth < 760) document.querySelector(".catalog-tools").scrollIntoView({ behavior: "smooth" });
};
function pressed(id) {
  return el(id).getAttribute("aria-pressed") === "true";
}
for (const id of ["onlySaved", "noDeposit"]) {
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
  for (const id of ["onlySaved", "noDeposit"]) el(id).setAttribute("aria-pressed", "false");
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
  const p = properties.find((p) => p.id === id);
  const next = Number(img.dataset.next || 1);
  if (next >= p.photos.length) {
    img.hidden = true;
    return;
  }
  img.dataset.next = next + 1;
  img.src = p.photos[next];
}

function renderCatalog() {
  updateSearchDateLabel();
  const location = el("locationFilter").value;
  const regions = [...new Set(properties.map((p) => p.region))].sort((a, b) => a.localeCompare(b, "ru"));
  const towns = [
    ...new Set(properties.filter((p) => p.city && p.city !== p.region).map((p) => p.city)),
  ].sort((a, b) => a.localeCompare(b, "ru"));
  const filter = el("locationFilter");
  const signature = JSON.stringify([regions, towns]);
  if (signature !== filter.dataset.options) {
    filter.dataset.options = signature;
    filter.replaceChildren(new Option("Весь Кыргызстан", "all"));
    for (const name of regions) filter.add(new Option(name, name));
    if (towns.length) {
      const group = document.createElement("optgroup");
      group.label = "Иссык-Куль · города и сёла";
      for (const name of towns) group.append(new Option(name, name));
      filter.append(group);
    }
    filter.value = location;
  }
  const type = el("typeFilter").value;
  const words = normalized(el("query").value).split(/\s+/);
  const filtered = properties.filter(
    (p) =>
      words.every((word) =>
        normalized(
          [
            p.title,
            p.locationText,
            p.tabName,
            p.region,
            p.categoryLabel,
            p.description,
            ...p.tags,
            ...p.amenities,
          ].join(" "),
        ).includes(word),
      ) &&
      (location === "all" || p.region === location || p.city === location) &&
      (type === "all" || p.type === type) &&
      (!pressed("onlySaved") || saved.has(p.id)) &&
      (!pressed("noDeposit") || p.prepayPercent === 0) &&
      (hourlySearch
        ? hoursLeft(p, el("hourDate").value) > 0
        : isRangeFree(p, selectedCheckIn, selectedCheckOut)),
  );
  const nights = diffDays(selectedCheckIn, selectedCheckOut);
  const price = mapPrice;
  const order = el("sortOrder").value;
  if (order) filtered.sort((a, b) => (price(a) - price(b)) * (order === "desc" ? -1 : 1));
  results = filtered;
  syncMap(filtered);
  el("mapIntro").textContent = filtered.some((p) => p.sourceId)
    ? "Для объявлений с Lalafo цены и свободные даты показаны для демо. Оригинал доступен в карточке."
    : "";
  el("foundCountText").textContent = "Посуточная аренда · " + filtered.length;
  el("emptyState").classList.toggle("hidden", filtered.length > 0);
  el("emptyState").querySelector("p").textContent = pressed("onlySaved")
    ? "Нет избранных вариантов для этих дат и фильтров. Нажмите на сердце в карточке, чтобы сохранить жильё."
    : "Попробуйте другие даты, локацию или тип жилья.";
  el("listingsContainer").innerHTML = filtered
    .map(
      (p) => `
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
        <div class="stay-total"><strong>${formatKGS(price(p))}</strong> за ${hourlySearch ? "час" : nightsLabel(nights)}</div>
        <div class="deposit">${hourlySearch ? hoursLeft(p, el("hourDate").value) + " ч свободно" : p.prepayPercent ? "Предоплата " + formatKGS(Math.round((price(p) * p.prepayPercent) / 100)) : "Без предоплаты"}</div>
        <div class="actions">
          <button class="btn card-book-btn" onclick="${hourlySearch ? "hourDialog(" + p.id + ",el('hourDate').value)" : "openPropertyDetail(" + p.id + ")"}">${hourlySearch ? "Выбрать часы" : "Выбрать даты"} ${icon("arrow")}</button>
          <button class="btn btn-outline chat-link" aria-label="Написать хозяину" onclick="writeHost(${p.id})">${icon("chat")} Чат</button>
        </div>
        <button class="show-pin" ${located(p) ? "" : "hidden"} onclick="focusProperty(${p.id})">Показать на карте</button>
      </div>
    </article>`,
    )
    .join("");
}

function normalized(value) {
  return value.toLowerCase().replaceAll("ё", "е").replace(/[-‑–]/g, " ").trim();
}
document.querySelector("#query").oninput = () => {
  if (properties.length) renderCatalog();
};
