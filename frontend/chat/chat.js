const messenger = el("messenger");
const historyBox = el("chatHistory");
let threads = [],
  activeChat = null,
  lastMessage = -1,
  inboxVersion = 0;
const drafts = new Map();
const listing = (thread) => properties.find((p) => p.id === thread.propertyId);
const seenKey = (thread) => `seen-${currentRole}-${thread.id}`;
const unread = (t) => t.sender !== currentRole && t.last > Number(localStorage[seenKey(t)] || 0);
function drawThreads() {
  el("chatAlert").hidden = !threads.some(unread);
  if (!messenger.open) return;
  const filter = el("chatFilter").value,
    order = el("chatSort").value;
  const items = threads.filter(
    (t) => listing(t) && (filter === "all" || (filter === "unread" ? unread(t) : t.booked)),
  );
  if (order === "name") items.sort((a, b) => listing(a).title.localeCompare(listing(b).title, "ru"));
  if (order === "unread") items.sort((a, b) => Number(unread(b)) - Number(unread(a)));
  const banner = localStorage.hideNotice
    ? ""
    : `<div class="notify">
    <span>🔔</span><div><b>Не пропустите ответы</b><button onclick="enableAlerts()">Включить уведомления</button></div>
    <button aria-label="Скрыть" onclick="closeNotice()">×</button></div>`;
  el("dialogs").innerHTML =
    banner +
    (items
      .map((t) => {
        const p = listing(t);
        return `<button class="thread ${activeChat?.id === t.id ? "active" : ""} ${unread(t) ? "unread" : ""}"
      onclick="selectChat(${t.id})"><i class="avatar"></i>
      <div><b>${currentRole === "host" ? "Гость №" + t.id + " · " : ""}${p.title}</b>
      <span><time>${messageTime(t.created)}</time>${escapeHTML(t.preview)}</span></div>${thumbnail(p)}</button>`;
      })
      .join("") || '<p class="chat-empty">Нет диалогов</p>');
}

async function updateInbox() {
  const version = ++inboxVersion;
  const data = await api("/chats");
  if (version !== inboxVersion) return;
  if (data.some((t) => !listing(t))) await refresh(currentRole === "host");
  if (version !== inboxVersion) return;
  const changed = JSON.stringify(threads) !== JSON.stringify(data);
  notifyNew(data);
  threads = data;
  if (changed || !el("dialogs").childElementCount) drawThreads();
  if (!messenger.open || !activeChat) return;
  const t = threads.find((t) => t.id === activeChat.id);
  if (!t) return closeChat();
  el("recipient").textContent = currentRole === "guest" ? "Хозяин" : "Гость №" + t.id;
  if (lastMessage !== t.last && !messenger.classList.contains("notifying")) await loadMessages(t);
}

async function openChat(id) {
  if (messenger.open) return chatMode(false);
  messenger.show();
  chatMode(false);
  el("chatFilter").value = "all";
  el("chatSort").value = "date";
  historyBox.innerHTML =
    '<p class="chat-empty">Выберите переписку или напишите хозяину из объявления.</p>';
  await updateInbox();
  if (id || (threads.length && window.innerWidth > 820)) await selectChat(id || threads[0].id);
}

async function writeHost(propertyId) {
  const result = await api("/chats/open/" + propertyId, "POST");
  await openChat(result.id);
}

function closeChat() {
  messenger.close();
}

messenger.addEventListener("close", () => {
  if (activeChat) drafts.set(currentRole + activeChat.id, el("chatText").value);
  activeChat = null;
  lastMessage = -1;
  messenger.classList.remove("reading");
  el("chatBottom").hidden = true;
  el("recipient").textContent = "Сообщения";
  for (const id of ["chatListing", "dialogs", "chatHistory"]) el(id).replaceChildren();
  el("chatText").value = "";
  el("notices").replaceChildren();
  el("callGuest").hidden = true;
  el("callGuest").removeAttribute("href");
  el("lastActive").textContent = "";
  if (currentRole === "host") renderHostDashboard();
  else if (currentView === "catalog") renderCatalog();
  else renderDetailView();
});

el("showList").onclick = () => {
  if (activeChat) drafts.set(currentRole + activeChat.id, el("chatText").value);
  activeChat = null;
  messenger.classList.remove("reading");
};

async function selectChat(id) {
  if (activeChat) drafts.set(currentRole + activeChat.id, el("chatText").value);
  const t = threads.find((t) => t.id === id);
  if (!t || !listing(t)) return;
  activeChat = t;

  messenger.classList.add("reading");
  lastMessage = -1;
  const p = listing(t);
  const guest = currentRole === "guest";
  el("callGuest").hidden = true;
  el("chatPlus").title = guest ? "Забронировать" : "Указать реквизиты";
  el("recipient").textContent = guest ? "Хозяин" : "Гость №" + id;
  el("chatListing").innerHTML =
    `${thumbnail(p)}<div><button class="ad-title" onclick="openAd(${p.id})">${p.title}</button></div>
    <strong>от ${amount(Math.min(p.weekdayPrice, p.weekendPrice))} сом</strong>
    ${guest ? '<button class="btn btn-green" onclick="showBooking()">Забронировать</button>' : ""}`;
  el("chatBottom").hidden = false;
  el("chatText").value = drafts.get(currentRole + id) || "";
  const options = guest
    ? [
        `Здравствуйте! Свободно на ${formatRangeHuman(selectedCheckIn, selectedCheckOut)}?`,
        "Во сколько заезд?",
        "Как внести предоплату?",
      ]
    : [
        "Здравствуйте! Какие даты вас интересуют?",
        "Оплата при заселении.",
        "Для предоплаты переведите напрямую по номеру ",
      ];
  el("quickReplies").replaceChildren(
    ...options.map((text) => {
      const button = document.createElement("button");
      button.textContent = text.endsWith(" ") ? "Указать реквизиты" : text;
      button.onclick = () => {
        el("chatText").value = text;
        el("chatText").focus();
      };
      return button;
    }),
  );
  historyBox.replaceChildren();
  drawThreads();
  await loadMessages(t);
}

function bookingCard(m, chatId) {
  const b = m.booking;
  if (m.payment === "cancelled") {
    if (el("successStatusBadge").dataset.booking === String(b.id)) {
      el("successStatusBadge").textContent = "Бронь отменена";
      if (el("successPayment")) el("successPayment").textContent = "";
      el("bookingSuccessState").querySelector(".success-sub").textContent = "Хозяин отменил бронь.";
    }
    return `<article class="stay-card"><strong>Бронь №${b.id} отменена</strong>${bookingWhen(b)}</article>`;
  }
  const confirmed = m.payment === "confirmed";
  const host = currentRole === "host";
  const status = confirmed
    ? "Подтверждена"
    : m.payment === "reported"
      ? "Перевод на проверке"
      : "Ожидает предоплаты";
  const badge = el("successStatusBadge");
  if (!host && Number(badge.dataset.booking) === b.id && b.prepayPercent) {
    badge.className = "status-pill " + (confirmed ? "ok" : "warn");
    badge.textContent = "● " + status;
    if (confirmed && el("successPayment")) {
      el("successPayment").style.color = "var(--ok-text)";
      el("successPayment").textContent = "Хозяин подтвердил предоплату " + formatKGS(b.prepayAmount);
    }
  }
  const action = !confirmed && (host || m.payment === "waiting");
  return `<article class="stay-card">
    <small>Бронь №${b.id} · ${escapeHTML(b.guestName)}</small>
    <strong>${bookingWhen(b)} · ${formatKGS(b.total)}</strong>
    <span>Предоплата ${formatKGS(b.prepayAmount)} · при заезде ${formatKGS(b.total - b.prepayAmount)}</span>
    <span class="status-pill ${confirmed ? "ok" : "warn"}">${status}</span>
    ${
      action
        ? `<button class="btn btn-outline chat-link" onclick="markPayment(${chatId},${b.id})">
      ${host ? "Подтвердить получение" : "Я отправил предоплату"}</button>`
        : ""
    }
    </article>`;
}

async function loadMessages(t) {
  const rows = await api("/chats/" + t.id);
  if (activeChat?.id !== t.id || !messenger.open || t.last < lastMessage) return;
  const stick =
    lastMessage < 0 || historyBox.scrollHeight - historyBox.scrollTop - historyBox.clientHeight < 80;
  const booked = rows.findLast((m) => m.booking && m.payment !== "cancelled")?.booking;
  if (currentRole === "host" && booked) {
    el("callGuest").href = "tel:" + booked.phone.replaceAll(" ", "");
    el("callGuest").hidden = false;
  }
  el("lastActive").textContent = rows.length
    ? "Последнее сообщение · " + messageTime(rows.at(-1).created)
    : listing(t).region;
  lastMessage = rows.at(-1)?.id || 0;
  localStorage[seenKey(t)] = lastMessage;
  historyBox.innerHTML =
    rows
      .map((m) => {
        if (m.booking) return bookingCard(m, t.id);
        if (m.sender === "system") return `<p class="chat-event">${escapeHTML(m.text)}</p>`;
        const time = new Date(m.created * 1000).toLocaleString("ru-RU", {
          hour: "2-digit",
          minute: "2-digit",
        });
        return `<div class="bubble ${m.sender === currentRole ? "mine" : ""}">${escapeHTML(m.text)}<time>${time}</time></div>`;
      })
      .join("") ||
    '<p class="chat-empty">Спросите о жилье, уточните условия или сразу выберите даты.</p>';
  if (stick || rows.at(-1)?.sender === currentRole) historyBox.scrollTop = historyBox.scrollHeight;
  drawThreads();
}

el("composer").onsubmit = async (event) => {
  event.preventDefault();
  const input = el("chatText");
  const text = input.value.trim();
  if (!text || !activeChat) return;
  const id = activeChat.id;
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    await api("/chats/" + id, "POST", { text });
    if (activeChat?.id === id && input.value.trim() === text) input.value = "";
    await updateInbox();
  } finally {
    button.disabled = false;
  }
};

async function markPayment(chatId, bookingId) {
  if (
    !confirm(
      currentRole === "host"
        ? "Вы проверили поступление денег и подтверждаете бронь?"
        : "Вы уже перевели деньги хозяину напрямую? Эта кнопка только отправляет уведомление.",
    )
  )
    return;
  await api(`/chats/${chatId}/payment/${bookingId}`, "POST");
  if (currentRole === "host") await refresh(true);
  await updateInbox();
}

const arrival = el("arrival"),
  departure = el("departure");
async function showBooking() {
  const t = activeChat;
  if (currentView === "detail" ? hourlyDetail : hourlySearch)
    return hourDialog(t.propertyId, el("hourDate").value);
  await refresh();
  if (t !== activeChat) return;
  const p = listing(t);
  el("reserveTitle").textContent = p.tabName;
  arrival.min = addDays(TODAY_STR, 1);
  arrival.max = addDays(lastDay, -1);
  departure.max = lastDay;
  arrival.value = selectedCheckIn;
  departure.value = selectedCheckOut;
  el("visitor").value = el("guestNameInput").value;
  el("contact").value = el("guestPhoneInput").value;
  updatePrice();
  el("chatReserve").showModal();
}

function updatePrice() {
  const p = listing(activeChat);
  const start = arrival.value,
    end = departure.value;
  if (start) departure.min = addDays(start, 1);
  const valid = start && end && start >= arrival.min && end <= lastDay && start < end;
  const free = valid && isRangeFree(p, start, end);
  el("reserveNow").disabled = !free;
  if (!free) {
    el("chatPrice").textContent = valid
      ? "Есть занятые ночи. Выберите другие даты."
      : "Укажите даты заезда и выезда.";
    return;
  }
  const cost = calculateStayCost(p, start, end);
  el("chatPrice").textContent =
    `Итого ${formatKGS(cost.total)} · предоплата ${formatKGS(Math.round((cost.total * p.prepayPercent) / 100))}`;
}
arrival.onchange = () => {
  if (arrival.value && departure.value <= arrival.value) departure.value = addDays(arrival.value, 1);
  updatePrice();
};
departure.onchange = updatePrice;

el("chatBooking").onsubmit = async (event) => {
  event.preventDefault();
  const p = listing(activeChat);
  const phone = el("contact").value.trim();
  if (!/^\+996[0-9]{9}$/.test(phone.replace(/[ ()-]/g, "")))
    return alert("Введите номер +996 XXX XXX XXX");
  const checkIn = arrival.value,
    checkOut = departure.value;
  el("reserveNow").disabled = true;
  try {
    await api(`/properties/${p.id}/bookings`, "POST", {
      checkIn,
      checkOut,
      guestName: el("visitor").value.trim(),
      phone,
      expectedTotal: calculateStayCost(p, checkIn, checkOut).total,
      expectedPrepay: p.prepayPercent,
    });
  } catch (error) {
    alert(error.message);
    await refresh();
    if (activeChat) updatePrice();
    return;
  }

  el("chatReserve").close();
  await refresh();
  await updateInbox();
  historyBox.scrollTop = historyBox.scrollHeight;
};

setInterval(() => {
  if ((!document.hidden || localStorage.chatNotifications === "yes") && properties.length)
    updateInbox().catch(() => {
      if (messenger.open) el("recipient").textContent = "Связь прервана · повторяем…";
    });
}, 3000);
async function openAd(id) {
  await leaveChat();
  if (currentRole === "guest") openPropertyDetail(id);
  else editRate(id);
}
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    !el("clockDialog").open &&
    messenger.open &&
    !el("chatReserve").open &&
    !document.querySelector(":popover-open")
  )
    closeChat();
});
