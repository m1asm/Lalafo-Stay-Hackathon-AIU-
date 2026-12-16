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
  const shortMonths = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  return `${dt.getDate()} ${shortMonths[dt.getMonth()]}`;
}

function formatRangeHuman(startStr, endStr) {
  const s = parseISO(startStr);
  const e = parseISO(endStr);
  const genMonths = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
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
  return occupiedHours(prop,dateStr)>0 || dateStr <= TODAY_STR || dateStr >= lastDay || prop.busyDates.includes(dateStr) || prop.manualClosedDates.includes(dateStr);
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

// App State
let currentRole = "guest";
let currentView = "catalog";
let activePropertyId = 1;
let activePhotoIndex = 0;

let guestMonthIdx = 0;

let selectedCheckIn = defaultArrival;
let selectedCheckOut = defaultDeparture;
let selectionStep = "checkin";
let hoverDateStr = null;
let showConflictBanner = false;

// ==================== ROLE & NAVIGATION ====================
async function switchRole(role) {
  if (!await refresh(role === "host")) return;
  document.getElementById("resetDataBtn").classList.toggle("hidden", role !== "host");
  if (role === "guest" && currentRole === "host") {
    hostKey = "";
    currentView = "catalog";
    clearPms();
  }
  if (role !== currentRole) window.scrollTo(0,0);
  currentRole = role;
  el("roleTitle").textContent = role === "host" ? "Хозяин" : "Гость";
  document.body.classList.toggle("managing", role === "host");
  updateInbox();
  if (role === "guest") {
    document.getElementById("hostDashboardView").classList.add("hidden");
    if (currentView === "detail") {
      document.getElementById("guestCatalogView").classList.add("hidden");
      document.getElementById("guestDetailView").classList.remove("hidden");
      renderDetailView();
    } else {
      document.getElementById("guestDetailView").classList.add("hidden");
      document.getElementById("guestCatalogView").classList.remove("hidden");
      renderCatalog();
    }
  } else {
    document.getElementById("guestCatalogView").classList.add("hidden");
    document.getElementById("guestDetailView").classList.add("hidden");
    document.getElementById("hostDashboardView").classList.remove("hidden");
    renderHostDashboard();
  }
}

document.getElementById("logoLink").onclick = e => { e.preventDefault(); backHome(); };

document.getElementById("resetDataBtn").addEventListener("click", async () => {
  if (!confirm("Удалить новые объявления, все чаты, новые брони и восстановить исходные цены и даты для всех объектов?")) return;
  await api("/host/reset", "POST");
  location.reload();
});

// ==================== GUEST DETAIL & SMART BOOKING ====================
function openPropertyDetail(id) {
  hourlyDetail=hourlySearch;
  catalogScroll = window.scrollY;
  activePropertyId = id;
  activePhotoIndex = 0;
  currentView = "detail";
  selectionStep = "checkin";
  hoverDateStr = null;
  showConflictBanner = false;

  const prop = properties.find(p => p.id === id);
  if (!hourlyDetail && !isRangeFree(prop, selectedCheckIn, selectedCheckOut)) {
    let cur = addDays(TODAY_STR, 1);
    while (cur <= addDays(lastDay, -2)) {
      if (isRangeFree(prop, cur, addDays(cur, 2))) {
        selectedCheckIn = cur;
        selectedCheckOut = addDays(cur, 2);
        break;
      }
      cur = addDays(cur, 1);
    }
  }

  guestMonthIdx = monthIndex(hourlyDetail?el("hourDate").value:selectedCheckIn);

  document.getElementById("bookingFormState").classList.remove("hidden");
  document.getElementById("bookingSuccessState").classList.add("hidden");
  document.getElementById("guestCatalogView").classList.add("hidden");
  document.getElementById("guestDetailView").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  renderDetailView();
}

document.getElementById("backToCatalogBtn").addEventListener("click", () => {
  currentView = "catalog";
  document.getElementById("guestDetailView").classList.add("hidden");
  document.getElementById("guestCatalogView").classList.remove("hidden");
  renderCatalog();
  window.scrollTo(0,catalogScroll);
});

function renderDetailView() {
  const prop = properties.find(p => p.id === activePropertyId);
  if (!prop) return;

  document.getElementById("detailBreadcrumbs").innerHTML = `
    <span>Lalafo</span><span>›</span>
    <span>Недвижимость</span><span>›</span>
    <span>Посуточная аренда</span><span>›</span>
    <span>${prop.region}</span>
  `;

  document.getElementById("detailTitle").textContent = prop.title;
  document.getElementById("detailLocation").innerHTML = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
      <circle cx="12" cy="10" r="3"/>
    </svg>
    <span>${prop.locationText}</span>
    <button id="locateLink" onclick="el('locationBox').scrollIntoView({behavior:'smooth'})">На карте ↓</button>
  `;
  showLocation(prop);

  renderGallery(prop);

  document.getElementById("detailAmenities").innerHTML = prop.amenities
    .map(a => `<span class="amenity-pill">${a}</span>`)
    .join("");
  document.getElementById("detailDescription").textContent = prop.description;

  renderGuestCalendarAndPrice(prop);
}

function renderGallery(prop) {
  const galleryBox = document.getElementById("detailGalleryBox");
  const currentSrc = prop.photos[activePhotoIndex];

  galleryBox.innerHTML = `
    <img src="${currentSrc}" onerror="this.hidden=true" alt="${prop.title}">
    <button type="button" class="gallery-arrow prev" onclick="stepGallery(-1)" aria-label="Предыдущее фото">‹</button>
    <button type="button" class="gallery-arrow next" onclick="stepGallery(1)" aria-label="Следующее фото">›</button>
    <div class="photo-counter">${activePhotoIndex + 1} / ${prop.photos.length}</div>
  `;

  const thumbsBox = document.getElementById("detailThumbs");
  thumbsBox.innerHTML = prop.photos.map((src, idx) => `
    <button type="button" class="thumb-item ${idx === activePhotoIndex ? "active" : ""}" onclick="selectPhoto(${idx})">
      <img src="${src}" onerror="this.hidden=true" alt="">
    </button>
  `).join("");
}

function selectPhoto(idx) {
  const prop = properties.find(p => p.id === activePropertyId);
  activePhotoIndex = idx;
  renderGallery(prop);
}

function stepGallery(delta) {
  const prop = properties.find(p => p.id === activePropertyId);
  activePhotoIndex = (activePhotoIndex + delta + prop.photos.length) % prop.photos.length;
  renderGallery(prop);
}

document.getElementById("guestPrevMonthBtn").addEventListener("click", () => {
  if (guestMonthIdx > 0) {
    guestMonthIdx--;
    const prop = properties.find(p => p.id === activePropertyId);
    renderGuestCalendarAndPrice(prop);
  }
});

document.getElementById("guestNextMonthBtn").addEventListener("click", () => {
  if (guestMonthIdx < MONTHS.length - 1) {
    guestMonthIdx++;
    const prop = properties.find(p => p.id === activePropertyId);
    renderGuestCalendarAndPrice(prop);
  }
});

function renderGuestCalendarAndPrice(prop) {
  const grid = document.getElementById("guestCalendarGrid");
  const badge = document.getElementById("availabilityBadge");
  const conflictBanner = document.getElementById("conflictBanner");
  const mObj = MONTHS[guestMonthIdx];

  document.getElementById("guestCalMonthLabel").textContent = mObj.label;
  document.getElementById("guestPrevMonthBtn").disabled = guestMonthIdx === 0;
  document.getElementById("guestNextMonthBtn").disabled = guestMonthIdx === MONTHS.length - 1;

  el("rentMode").querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",hourlyDetail===Boolean(i)));
  el("smartBookingForm").classList.toggle("hidden",hourlyDetail);
  el("priceBreakdownBox").classList.toggle("hidden",hourlyDetail);
  const free = isRangeFree(prop, selectedCheckIn, selectedCheckOut);
  document.getElementById("bookSubmitBtn").disabled = !free;
  if (showConflictBanner || !free) {
    badge.className = "status-pill warn";
    badge.textContent = "● Даты изменились";
    conflictBanner.classList.remove("hidden");
  } else {
    badge.className = "status-pill ok";
    badge.textContent = "● Свободно на ваши даты";
    conflictBanner.classList.add("hidden");
  }

  const firstDay = new Date(mObj.year, mObj.month, 1);
  const offset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(mObj.year, mObj.month + 1, 0).getDate();

  const canPreview =
    selectionStep === "checkout" &&
    hoverDateStr &&
    hoverDateStr > selectedCheckIn &&
    isRangeFree(prop, selectedCheckIn, hoverDateStr);

  let html = "";
  for (let i = 0; i < offset; i++) {
    html += `<div class="cal-day empty"></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = toISO(mObj.year, mObj.month, d);
    const isPast = dateStr <= TODAY_STR;
    if (hourlyDetail) {
      const left=hoursLeft(prop,dateStr);
      const past=dateStr<TODAY_STR || dateStr>=lastDay;
      html+=`<button type="button" class="cal-day ${past?"past":!left?"busy":occupiedHours(prop,dateStr)?"part-day":"free"}" ${past?"disabled":""} onclick="hourDialog(${prop.id},'${dateStr}')"><span class="day-num">${d}</span><span class="day-sub">${past?"":left?left+" ч":"занято"}</span></button>`;
      continue;
    }
    const isBusy = occupiedHours(prop,dateStr)>0 || dateStr === lastDay || prop.busyDates.includes(dateStr) || prop.manualClosedDates.includes(dateStr);
    const isSelectedNight = !isBusy && dateStr >= selectedCheckIn && dateStr < selectedCheckOut;
    const isCheckoutDay = dateStr === selectedCheckOut;
    const rate = getNightRate(prop, dateStr).toLocaleString("ru-RU");

    const canBeCheckout = selectionStep === "checkout" && dateStr > selectedCheckIn && isRangeFree(prop, selectedCheckIn, dateStr);
    const isPreviewNight = canPreview && dateStr > selectedCheckIn && dateStr < hoverDateStr;
    const isPreviewCheckout = canPreview && dateStr === hoverDateStr;

    if (isPast) {
      html += `<div class="cal-day past"><span class="day-num">${d}</span></div>`;
    } else if (isCheckoutDay || isPreviewCheckout) {
      html += `
        <div class="cal-day checkout" onclick="handleGuestDayClick('${dateStr}')" onmouseenter="handleGuestDayHover('${dateStr}')">
          <span class="day-num">${d}</span>
          <span class="day-sub">выезд</span>
        </div>`;
    } else if (isSelectedNight) {
      html += `
        <div class="cal-day selected" onclick="handleGuestDayClick('${dateStr}')" onmouseenter="handleGuestDayHover('${dateStr}')">
          <span class="day-num">${d}</span>
          <span class="day-sub">${rate}</span>
        </div>`;
    } else if (isPreviewNight) {
      html += `
        <div class="cal-day preview-night" onclick="handleGuestDayClick('${dateStr}')" onmouseenter="handleGuestDayHover('${dateStr}')">
          <span class="day-num">${d}</span>
          <span class="day-sub">${rate}</span>
        </div>`;
    } else if (isBusy) {
      if (canBeCheckout) {
        html += `
          <div class="cal-day busy can-checkout" onclick="handleGuestDayClick('${dateStr}')" onmouseenter="handleGuestDayHover('${dateStr}')">
            <span class="day-num">${d}</span>
            <span class="day-sub">занято</span>
          </div>`;
      } else {
        html += `
          <div class="cal-day busy">
            <span class="day-num">${d}</span>
            <span class="day-sub">занято</span>
          </div>`;
      }
    } else {
      html += `
        <div class="cal-day free" onclick="handleGuestDayClick('${dateStr}')" onmouseenter="handleGuestDayHover('${dateStr}')">
          <span class="day-num">${d}</span>
          <span class="day-sub">${rate}</span>
        </div>`;
    }
  }

  grid.innerHTML = html;
  if(hourlyDetail) {
    conflictBanner.classList.add("hidden");
    badge.className="status-pill ok";
    badge.textContent=formatKGS(prop.hourlyPrice)+" / ч";
    el("checkoutHint").textContent="Под датой — свободные часы. Выберите день, чтобы открыть циферблат.";
    return;
  }

  const nights = diffDays(selectedCheckIn, selectedCheckOut);
  const nightWord = nights === 1 ? "ночь" : nights < 5 ? "ночи" : "ночей";

  if (selectionStep === "checkout") {
    document.getElementById("checkoutHint").textContent =
      `Выберите дату выезда (сейчас: ${formatShortDate(selectedCheckIn)} – ${formatShortDate(selectedCheckOut)}, ${nights} ${nightWord}).`;
  } else {
    document.getElementById("checkoutHint").textContent =
      `День выезда (${formatShortDate(selectedCheckOut)}) в сумму не входит.`;
  }

  const cost = calculateStayCost(prop, selectedCheckIn, selectedCheckOut);

  let rowsHtml = `<div class="breakdown-title">Расчёт стоимости</div>`;
  if (cost.weekendNights > 0) {
    const wWord = cost.weekendNights === 1 ? "выходной" : "выходные";
    rowsHtml += `
      <div class="breakdown-row">
        <span>${cost.weekendNights} ${wWord} × ${formatKGS(prop.weekendPrice)}</span>
        <span>${formatKGS(cost.weekendNights * prop.weekendPrice)}</span>
      </div>`;
  }
  if (cost.weekdayNights > 0) {
    const dWord = cost.weekdayNights === 1 ? "будня" : "будних";
    rowsHtml += `
      <div class="breakdown-row">
        <span>${cost.weekdayNights} ${dWord} × ${formatKGS(prop.weekdayPrice)}</span>
        <span>${formatKGS(cost.weekdayNights * prop.weekdayPrice)}</span>
      </div>`;
  }

  const prepayAmount = Math.round(cost.total * (prop.prepayPercent / 100));
  const restAmount = cost.total - prepayAmount;
  const prepayText = prop.prepayPercent > 0
    ? `Предоплата ${prop.prepayPercent}%: ${formatKGS(prepayAmount)} (остаток ${formatKGS(restAmount)} при заселении)`
    : `Предоплата не требуется (0%)`;

  rowsHtml += `
    <div class="breakdown-total">
      <span>Итого за ${cost.nights} ${nightWord}:</span>
      <strong>${formatKGS(cost.total)}</strong>
    </div>
    <div class="breakdown-prepay">${prepayText}</div>
  `;

  document.getElementById("priceBreakdownBox").innerHTML = rowsHtml;
  document.getElementById("bookSubmitBtn").textContent = `Забронировать в 1 клик · ${formatKGS(cost.total)}`;
}

function handleGuestDayHover(dateStr) {
  if (selectionStep !== "checkout") return;
  if (hoverDateStr === dateStr) return;
  hoverDateStr = dateStr;
  const prop = properties.find(p => p.id === activePropertyId);
  renderGuestCalendarAndPrice(prop);
}

document.getElementById("guestCalendarGrid").addEventListener("mouseleave", () => {
  if (hoverDateStr !== null) {
    hoverDateStr = null;
    const prop = properties.find(p => p.id === activePropertyId);
    renderGuestCalendarAndPrice(prop);
  }
});

function handleGuestDayClick(dateStr) {
  const prop = properties.find(p => p.id === activePropertyId);
  showConflictBanner = false;
  hoverDateStr = null;

  if (selectionStep === "checkin" || dateStr <= selectedCheckIn) {
    if (isDateOccupied(prop, dateStr)) return;
    selectedCheckIn = dateStr;
    selectedCheckOut = addDays(dateStr, 1);
    selectionStep = "checkout";
  } else {
    if (isRangeFree(prop, selectedCheckIn, dateStr)) {
      selectedCheckOut = dateStr;
      selectionStep = "checkin";
    } else {
      showConflictBanner = true;
      if (!isDateOccupied(prop, dateStr)) {
        selectedCheckIn = dateStr;
        selectedCheckOut = addDays(dateStr, 1);
        selectionStep = "checkout";
      } else {
        selectionStep = "checkin";
      }
    }
  }

  initDateSelects();
  updateSearchDateLabel();
  renderGuestCalendarAndPrice(prop);
}

// Form submission
document.getElementById("smartBookingForm").addEventListener("submit", async e => {
  e.preventDefault();
  const prop = properties.find(p => p.id === activePropertyId);
  const nameInput = document.getElementById("guestNameInput");
  const phoneInput = document.getElementById("guestPhoneInput");
  const nameGroup = document.getElementById("nameFieldGroup");
  const phoneGroup = document.getElementById("phoneFieldGroup");

  const nameVal = nameInput.value.trim();
  const phoneVal = phoneInput.value.trim();

  let hasError = false;
  if (nameVal.length < 2) {
    nameGroup.classList.add("error");
    document.getElementById("nameErrorText").classList.remove("hidden");
    hasError = true;
  } else {
    nameGroup.classList.remove("error");
    document.getElementById("nameErrorText").classList.add("hidden");
  }

  if (!/^\+996[0-9]{9}$/.test(phoneVal.replace(/[ ()-]/g, ""))) {
    phoneGroup.classList.add("error");
    document.getElementById("phoneErrorText").classList.remove("hidden");
    hasError = true;
  } else {
    phoneGroup.classList.remove("error");
    document.getElementById("phoneErrorText").classList.add("hidden");
  }

  if (hasError) return;

  if (!isRangeFree(prop, selectedCheckIn, selectedCheckOut)) {
    showConflictBanner = true;
    renderGuestCalendarAndPrice(prop);
    return;
  }

  const submit = document.getElementById("bookSubmitBtn");
  const checkIn = selectedCheckIn, checkOut = selectedCheckOut;
  submit.disabled = true;
  let cost;
  try {
    cost = await api(`/properties/${prop.id}/bookings`, "POST", {
      checkIn, checkOut, guestName: nameVal, phone: phoneVal,
      expectedTotal: calculateStayCost(prop, checkIn, checkOut).total,
      expectedPrepay: prop.prepayPercent
    });
  } catch (error) {
    submit.disabled = false;
    alert(error.message);
    if (currentRole === "guest") {
      await refresh();
      renderDetailView();
    }
    return;
  }
  submit.disabled = false;
  for (let day = checkIn; day < checkOut; day = addDays(day, 1)) prop.busyDates.push(day);

  document.getElementById("bookingFormState").classList.add("hidden");
  document.getElementById("bookingSuccessState").classList.remove("hidden");

  document.querySelector(".booking-card").scrollIntoView({block:"start"});
  document.querySelector("#bookingSuccessState .success-sub").textContent = "Даты заблокированы. Подробности брони сохранены в сообщениях.";
  document.getElementById("successChat").onclick = () => openChat(cost.chatId);
  const statusBadge = document.getElementById("successStatusBadge");
  statusBadge.dataset.booking = cost.id;
  const prepayAmount = cost.prepayAmount;
  let prepayLine = "";

  if (prop.prepayPercent > 0) {
    statusBadge.className = "status-pill warn";
    statusBadge.textContent = "● Ожидает предоплаты";
    prepayLine = `<div id="successPayment" style="color:#B45309;font-weight:500;">Предоплата ${prop.prepayPercent}%: ${formatKGS(prepayAmount)} — Обсудите прямой перевод с хозяином в чате</div>`;
  } else {
    statusBadge.className = "status-pill ok";
    statusBadge.textContent = "● Подтверждена";
    prepayLine = `<div style="color:#15803D;font-weight:500;">Предоплата не требуется (0%)</div>`;
  }

  const nightWord = cost.nights === 1 ? "ночь" : cost.nights < 5 ? "ночи" : "ночей";
  document.getElementById("successSummaryBox").innerHTML = `
    <strong>${prop.title}</strong>
    <div>📅 ${formatShortDate(checkIn)} – ${formatShortDate(checkOut)} (${cost.nights} ${nightWord})</div>
    <div>👤 Гость: ${escapeHTML(cost.guestName)} · ${cost.phone}</div>
    <div><strong>Итого: ${formatKGS(cost.total)}</strong></div>
    ${prepayLine}
  `;

  nameInput.value = "";
  phoneInput.value = "";
});

document.getElementById("successBackBtn").addEventListener("click", () => {
  currentView = "catalog";
  switchRole("guest");
});

document.getElementById("successToHostBtn").addEventListener("click", () => {
  switchRole("host");
});

