// One shared set of filters drives the cards, map markers and price previews.
const located = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng);
const point = (p) => [p.lat, p.lng];
const mapPrice = (p) =>
  hourlySearch ? p.hourlyPrice : calculateStayCost(p, selectedCheckIn, selectedCheckOut).total;
let catalogMap,
  detailMap,
  markers,
  mapItems = [],
  mapSignature = "",
  picker;
function createMap(id) {
  const map = L.map(id, {
    scrollWheelZoom: false,
    maxZoom: 17,
    minZoom: 5,
    maxBounds: [
      [36, 63],
      [47, 88],
    ],
    maxBoundsViscosity: 0.9,
  });
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    maxZoom: 19,
    noWrap: true,
  });
  let ok = false;
  tiles.on("tileload", () => {
    ok = true;
    map.getContainer().classList.remove("tile-failed");
  });
  tiles.on("tileerror", () => {
    if (!ok) map.getContainer().classList.add("tile-failed");
  });
  tiles.addTo(map);
  const observer = new ResizeObserver(() => {
    if (!map.getContainer().offsetWidth) return;
    map.invalidateSize({ animate: false });
  });
  observer.observe(map.getContainer());
  map.on("unload", () => observer.disconnect());
  return map;
}
function priceIcon(label, group = false) {
  return L.divIcon({
    className: "rate-marker",
    html: `<span class="${group ? "group-rate" : ""}">${label}</span>`,
    iconSize: [32, 30],
    iconAnchor: [16, 15],
    popupAnchor: [0, -15],
  });
}

function preview(p) {
  return `<button class="geo-preview" onclick="openPropertyDetail(${p.id})">
    <img alt="" loading="lazy" src="${p.photos[0]}" onerror="nextPhoto(this,${p.id})">
    <span><b>${p.tabName}</b><small>${p.locationText}</small><strong>${formatKGS(mapPrice(p))} →</strong></span>
    </button>`;
}

function drawPoints() {
  markers.clearLayers();
  const groups = [];
  for (const p of mapItems) {
    const xy = catalogMap.latLngToLayerPoint(point(p));
    const near = groups.find((g) => Math.abs(g.xy.x - xy.x) < 105 && Math.abs(g.xy.y - xy.y) < 38);
    if (near) near.items.push(p);
    else groups.push({ xy, items: [p] });
  }
  for (const { items } of groups) {
    const first = items[0],
      multi = items.length > 1;
    const label = multi ? String(items.length) : amount(mapPrice(first)) + " сом";
    const bounds = L.latLngBounds(items.map(point));
    const marker = L.marker(point(first), {
      icon: priceIcon(label, multi),
      title: multi ? "Вариантов: " + label : first.tabName,
      riseOnHover: true,
    }).addTo(markers);
    if (multi && catalogMap.getZoom() < 17 && !bounds.getNorthEast().equals(bounds.getSouthWest())) {
      marker.on("click", () => catalogMap.fitBounds(bounds, { padding: [48, 48], maxZoom: 17 }));
    } else {
      marker.bindPopup(`<div class="pin-list">${items.map(preview).join("")}</div>`, {
        maxWidth: 270,
        minWidth: 220,
      });
    }
  }
}

function fitResults() {
  if (mapItems.length)
    catalogMap.fitBounds(mapItems.map(point), { padding: [55, 50], maxZoom: 13, animate: false });
  else catalogMap.setView([41.6, 75.5], 6);
}

function syncMap(filtered) {
  el("mapPanel").querySelector("small").textContent =
    (hourlySearch ? "Цена за час. " : "Цены за выбранные даты. ") +
    "Число в зелёном круге — количество вариантов. Метки приблизительные.";
  const showing = pressed("mapToggle");
  const wrap = el("resultsLayout");
  wrap.classList.toggle("mapped", showing);
  el("mapPanel").hidden = !showing;
  if (!showing) return;
  const points = filtered.filter(located);
  const sig = JSON.stringify([
    selectedCheckIn,
    selectedCheckOut,
    points.map((p) => [p.id, mapPrice(p)]),
  ]);
  mapItems = points;
  el("mapCount").textContent = `На карте · ${points.length} из ${filtered.length}`;
  if (!catalogMap) {
    catalogMap = createMap("rentalMap");
    markers = L.layerGroup().addTo(catalogMap);
    catalogMap.on("zoomend", drawPoints);
    catalogMap.on("resize", () => {
      if (catalogMap.getContainer().offsetWidth && mapItems.length) {
        catalogMap.closePopup();
        fitResults();
      }
    });
  }
  catalogMap.invalidateSize({ animate: false });
  if (sig !== mapSignature) {
    mapSignature = sig;
    catalogMap.closePopup();
    fitResults();
    drawPoints();
  }
}
function toggleMap() {
  const showing = !pressed("mapToggle");
  el("mapToggle").setAttribute("aria-pressed", showing);
  el("mapToggle").querySelector("span").textContent = showing ? "Списком" : "На карте";
  syncMap(results);
  if (showing) document.querySelector(".catalog-tools").scrollIntoView({ block: "start" });
}
function focusProperty(id) {
  if (!pressed("mapToggle")) toggleMap();
  const p = byId(id);
  catalogMap.setView(point(p), p.cityCentre ? 12 : 15, { animate: false });
  L.popup({ maxWidth: 270, minWidth: 220, offset: [0, -14] })
    .setLatLng(point(p))
    .setContent(preview(p))
    .openOn(catalogMap);
  if (innerWidth < 900) el("mapPanel").scrollIntoView({ block: "start" });
}

function showLocation(p) {
  el("sourceInfo").hidden = !p.sourceUrl;
  if (p.sourceUrl) {
    el("originalLink").href = p.sourceUrl;
    el("originalLink").textContent = "Объявление №" + p.sourceId + " на Lalafo ↗";
    el("sourceRate").textContent = "Цена в исходной карточке — " + formatKGS(p.sourcePrice) + ".";
  }
  el("locationBox").hidden = !located(p);
  el("locateLink").hidden = !located(p);
  if (!located(p)) return;
  el("mapAddress").textContent = p.locationText;
  el("accuracy").textContent = p.cityCentre
    ? "Указан центр населённого пункта."
    : "Метка приблизительная. Точный адрес уточните у хозяина.";
  el("osmLink").href =
    `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=14/${p.lat}/${p.lng}`;
  if (!detailMap) detailMap = createMap("detailMap");
  if (detailMap.pin) detailMap.removeLayer(detailMap.pin);
  detailMap.invalidateSize();
  detailMap.setView(point(p), p.cityCentre ? 11 : 14, { animate: false });
  detailMap.pin = L.circleMarker(point(p), {
    color: "white",
    weight: 3,
    radius: 12,
    fillColor: "#0eab57",
    fillOpacity: 1,
  }).addTo(detailMap);
}

function pickCoordinates() {
  if (picker) picker.remove();
  picker = createMap("pinPicker");
  picker.setView([41.8, 75.3], 6);
  picker.on("click", (e) => {
    const { lat, lng } = e.latlng;
    if (lat < 39 || lat > 44 || lng < 69 || lng > 81) return;
    if (picker.pin) picker.removeLayer(picker.pin);
    picker.pin = L.circleMarker(e.latlng, { radius: 9, fillOpacity: 1, color: "#108455" }).addTo(picker);
    el("pinValue").value = lat.toFixed(5) + ", " + lng.toFixed(5);
  });
}
