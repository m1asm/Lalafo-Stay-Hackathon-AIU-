document.getElementById("smartBookingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const prop = properties.find((p) => p.id === activePropertyId);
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
  const checkIn = selectedCheckIn,
    checkOut = selectedCheckOut;
  submit.disabled = true;
  let cost;
  try {
    cost = await api(`/properties/${prop.id}/bookings`, "POST", {
      checkIn,
      checkOut,
      guestName: nameVal,
      phone: phoneVal,
      expectedTotal: calculateStayCost(prop, checkIn, checkOut).total,
      expectedPrepay: prop.prepayPercent,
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

  document.querySelector(".booking-card").scrollIntoView({ block: "start" });
  document.querySelector("#bookingSuccessState .success-sub").textContent =
    "Даты заблокированы. Подробности брони сохранены в сообщениях.";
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
