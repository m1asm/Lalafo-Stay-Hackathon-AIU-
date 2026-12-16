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
  if (!(await refresh(role === "host"))) return;
  document.getElementById("resetDataBtn").classList.toggle("hidden", role !== "host");
  if (role === "guest" && currentRole === "host") {
    hostKey = "";
    currentView = "catalog";
    clearPms();
  }
  if (role !== currentRole) window.scrollTo(0, 0);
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

document.getElementById("logoLink").onclick = (e) => {
  e.preventDefault();
  backHome();
};

document.getElementById("resetDataBtn").addEventListener("click", async () => {
  if (
    !confirm(
      "Удалить новые объявления, все чаты, новые брони и восстановить исходные цены и даты для всех объектов?",
    )
  )
    return;
  await api("/host/reset", "POST");
  location.reload();
});

window.addEventListener("DOMContentLoaded", () => switchRole("guest"));
