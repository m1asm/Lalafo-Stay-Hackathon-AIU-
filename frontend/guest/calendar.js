document.getElementById("guestPrevMonthBtn").addEventListener("click", () => {
  if (guestMonthIdx > 0) {
    guestMonthIdx--;
    const prop = properties.find((p) => p.id === activePropertyId);
    renderGuestCalendarAndPrice(prop);
  }
});

document.getElementById("guestNextMonthBtn").addEventListener("click", () => {
  if (guestMonthIdx < MONTHS.length - 1) {
    guestMonthIdx++;
    const prop = properties.find((p) => p.id === activePropertyId);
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

  el("rentMode")
    .querySelectorAll("button")
    .forEach((b, i) => b.setAttribute("aria-pressed", hourlyDetail === Boolean(i)));
  el("smartBookingForm").classList.toggle("hidden", hourlyDetail);
  el("priceBreakdownBox").classList.toggle("hidden", hourlyDetail);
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
      const left = hoursLeft(prop, dateStr);
      const past = dateStr < TODAY_STR || dateStr >= lastDay;
      html += `<button type="button" class="cal-day ${past ? "past" : !left ? "busy" : occupiedHours(prop, dateStr) ? "part-day" : "free"}" ${past ? "disabled" : ""} onclick="hourDialog(${prop.id},'${dateStr}')"><span class="day-num">${d}</span><span class="day-sub">${past ? "" : left ? left + " ч" : "занято"}</span></button>`;
      continue;
    }
    const isBusy =
      occupiedHours(prop, dateStr) > 0 ||
      dateStr === lastDay ||
      prop.busyDates.includes(dateStr) ||
      prop.manualClosedDates.includes(dateStr);
    const isSelectedNight = !isBusy && dateStr >= selectedCheckIn && dateStr < selectedCheckOut;
    const isCheckoutDay = dateStr === selectedCheckOut;
    const rate = getNightRate(prop, dateStr).toLocaleString("ru-RU");

    const canBeCheckout =
      selectionStep === "checkout" &&
      dateStr > selectedCheckIn &&
      isRangeFree(prop, selectedCheckIn, dateStr);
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
  if (hourlyDetail) {
    conflictBanner.classList.add("hidden");
    badge.className = "status-pill ok";
    badge.textContent = formatKGS(prop.hourlyPrice) + " / ч";
    el("checkoutHint").textContent =
      "Под датой — свободные часы. Выберите день, чтобы открыть циферблат.";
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
  const prepayText =
    prop.prepayPercent > 0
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
  document.getElementById("bookSubmitBtn").textContent =
    `Забронировать в 1 клик · ${formatKGS(cost.total)}`;
}

function handleGuestDayHover(dateStr) {
  if (selectionStep !== "checkout") return;
  if (hoverDateStr === dateStr) return;
  hoverDateStr = dateStr;
  const prop = properties.find((p) => p.id === activePropertyId);
  renderGuestCalendarAndPrice(prop);
}

document.getElementById("guestCalendarGrid").addEventListener("mouseleave", () => {
  if (hoverDateStr !== null) {
    hoverDateStr = null;
    const prop = properties.find((p) => p.id === activePropertyId);
    renderGuestCalendarAndPrice(prop);
  }
});

function handleGuestDayClick(dateStr) {
  const prop = properties.find((p) => p.id === activePropertyId);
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
