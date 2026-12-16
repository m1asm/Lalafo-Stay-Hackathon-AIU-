let hostKey = "";
let publicDemo = null;
let properties = [];
let MONTHS = [];
let TODAY_STR, lastDay, defaultArrival, defaultDeparture;

function escapeHTML(value) {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML;
}

async function api(path, method = "GET", body) {
  const headers = {"Content-Type": "application/json"};
  if (path.startsWith("/host/")) headers["X-Host-Key"] = hostKey;
  if (path.startsWith("/chats") && currentRole === "host") {
    if (!publicDemo && !hostKey) throw new Error("Войдите в кабинет заново.");
    headers["X-Host-Key"] = publicDemo ? "demo" : hostKey;
  } else if (path.startsWith("/chats") || path.endsWith("/bookings")) {
    if (!localStorage.guestToken) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      localStorage.guestToken = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
    }
    headers["X-Guest-Key"] = localStorage.guestToken;
  }
  const response = await fetch("/api" + path, {
    method, headers, body: JSON.stringify(body), cache: "no-store"
  });
  if (!response.ok) {
    if (response.status === 401) hostKey = "";
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : "Проверьте данные и попробуйте снова.");
  }
  return response.json();
}

function askPassword() {
  const dialog = document.getElementById("hostLogin");
  const field = dialog.querySelector("input");
  return new Promise(resolve => {
    dialog.onclose = () => {
      hostKey = dialog.returnValue === "login" ? field.value.trim() : "";
      field.value = "";
      resolve(Boolean(hostKey));
    };
    dialog.returnValue = "";
    dialog.showModal();
  });
}

async function refresh(host = false) {
  if (host && publicDemo === null) await refresh(false);
  if (host && !publicDemo && !hostKey && !await askPassword()) return false;
  const data = await api(host ? "/host/properties" : "/properties");
  if (!host) {
    publicDemo = data.publicDemo === true;
    document.getElementById("demoNotice").hidden = !publicDemo;
  }
  properties = data.properties;
  currentHour=data.currentHour;
  if (TODAY_STR!==data.today) {
    el("hourDate").min=data.today;
    el("hourDate").max=addDays(data.lastDay,-1);
    el("hourDate").value=data.currentHour===23?addDays(data.today,1):data.today;
  }
  if (TODAY_STR !== data.today) {
    TODAY_STR = data.today;
    lastDay = data.lastDay;
    const now = parseISO(TODAY_STR);
    MONTHS = Array.from({length: 3}, (_, i) => {
      const dt = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const name = dt.toLocaleString("ru-RU", {month:"long"});
      return {year: dt.getFullYear(), month: dt.getMonth(),
        label: name[0].toUpperCase() + name.slice(1) + " " + dt.getFullYear()};
    });
    defaultArrival = addDays(TODAY_STR, (5 - now.getDay() + 7) % 7 || 7);
    defaultDeparture = addDays(defaultArrival, 3);
    selectedCheckIn = defaultArrival;
    selectedCheckOut = defaultDeparture;
    initDateSelects();
    updateSearchDateLabel();
  }
  return true;
}

function monthIndex(day) {
  return MONTHS.findIndex(m => toISO(m.year, m.month, 1).slice(0,7) === day.slice(0,7));
}

window.addEventListener("unhandledrejection", event => {
  alert(event.reason instanceof TypeError ? "Не удалось связаться с сервером. Обновите страницу." : event.reason.message);
});
