async function leaveChat() {
  for (const pop of document.querySelectorAll(":popover-open")) pop.hidePopover();
  if (!messenger.open) return;
  await new Promise((resolve) => {
    messenger.addEventListener("close", resolve, { once: true });
    messenger.close();
  });
}
async function backHome(favorites = false) {
  await leaveChat();
  currentView = "catalog";
  el("onlySaved").setAttribute("aria-pressed", favorites);
  await switchRole("guest");
  window.scrollTo(0, 0);
}
async function openSection(tab) {
  await leaveChat();
  await switchRole("host");
  if (currentRole === "host") go(tab);
}
async function newListing() {
  await openSection("home");
  if (currentRole !== "host") return;
  editPanel(
    "Разместить объявление",
    `
    <form id="listingForm">
      <label>Название<input name="title" required minlength="3" maxlength="80" placeholder="Студия у парка"></label>
      <div class="fields">
      <label>Регион<select name="region"><option>Бишкек</option><option>Иссык-Куль</option><option>Ош</option><option>Манас (Джалал-Абад)</option><option>Кок-Джар</option><option>Токмак</option><option>Аламедин (ГЭС-2)</option></select></label>
      <label>Тип жилья<select name="type"><option value="apartment">Квартира</option><option value="cottage">Коттедж или дом</option></select></label>
      </div>
      <label>Район, посёлок или улица<input name="location" minlength="2" maxlength="80" required></label>
      <label>Расположение<input id="pinValue" readonly placeholder="Нажмите на карту, чтобы поставить метку"></label>
      <div id="pinPicker" aria-label="Выбор точки"></div>
      <label>Описание<textarea name="description" maxlength="2000" minlength="5" required></textarea></label>
      <label>Ссылка на фото<input name="photo" placeholder="https://…" type="url" pattern="https://.+" required></label>
      <div class="fields">
        <label>Вс – чт, KGS<input name="weekday" type="number" min="1" max="1000000" required></label>
        <label>Пт – сб, KGS<input name="weekend" type="number" min="1" max="1000000" required></label>
      </div>
      <label>Предоплата<select name="prepay">${[0, 10, 20, 30].map((v) => `<option value="${v}">${v}%</option>`).join("")}</select></label>
      <button class="btn btn-green">Опубликовать</button>
    </form>`,
  );
  pickCoordinates();
  el("listingForm").onsubmit = (e) => {
    e.preventDefault();
    const listing = Object.fromEntries(new FormData(e.target));
    listing.prepay = Number(listing.prepay);
    if (el("pinValue").value) listing.coords = el("pinValue").value.split(",").map(Number);
    pms.unit = 0;
    savePms("properties", "POST", listing, "Объявление опубликовано");
  };
}

function messageTime(created) {
  if (!created) return "";
  const date = new Date(created * 1000);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("ru-RU");
}
async function chatMode(notices) {
  messenger.classList.toggle("notifying", notices);
  el("notices").hidden = !notices;
  el("tabChats").classList.toggle("chosen", !notices);
  el("tabAlerts").classList.toggle("chosen", notices);
  if (!notices) return;
  const rows = await api("/chats/notifications");
  if (!messenger.open || el("notices").hidden) return;
  el("notices").innerHTML =
    rows
      .map(
        (n) => `<button onclick="chatMode(false); selectChat(${n.chatId})">
    <b>${escapeHTML(n.text)}</b> <small>${messageTime(n.created)}</small></button>`,
      )
      .join("") || '<p class="chat-empty">Здесь появятся уведомления о бронях и предоплате.</p>';
}
function chatAction() {
  if (currentRole === "guest") return showBooking();
  el("chatText").value = "Для предоплаты переведите напрямую по номеру ";
  el("chatText").focus();
}
function closeNotice() {
  localStorage.hideNotice = "yes";
  drawThreads();
}
async function enableAlerts() {
  if (!("Notification" in window) || (await Notification.requestPermission()) !== "granted") {
    alert("Уведомления отключены в браузере. Новые сообщения видны в списке диалогов.");
    return;
  }
  localStorage.chatNotifications = "yes";
  closeNotice();
}
function notifyNew(data) {
  if (
    !document.hidden ||
    !("Notification" in window) ||
    Notification.permission !== "granted" ||
    localStorage.chatNotifications !== "yes"
  )
    return;
  if (data.some((t) => unread(t) && t.last > (threads.find((old) => old.id === t.id)?.last || 0))) {
    try {
      new Notification("lalafo · Новое сообщение", { tag: "rental-inbox" });
    } catch {}
  }
}
