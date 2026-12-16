// ==================== GUEST DETAIL & SMART BOOKING ====================
function openPropertyDetail(id) {
  hourlyDetail = hourlySearch;
  catalogScroll = window.scrollY;
  activePropertyId = id;
  activePhotoIndex = 0;
  currentView = "detail";
  selectionStep = "checkin";
  hoverDateStr = null;
  showConflictBanner = false;

  const prop = properties.find((p) => p.id === id);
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

  guestMonthIdx = monthIndex(hourlyDetail ? el("hourDate").value : selectedCheckIn);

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
  window.scrollTo(0, catalogScroll);
});

function renderDetailView() {
  const prop = properties.find((p) => p.id === activePropertyId);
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
    .map((a) => `<span class="amenity-pill">${a}</span>`)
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
  thumbsBox.innerHTML = prop.photos
    .map(
      (src, idx) => `
    <button type="button" class="thumb-item ${idx === activePhotoIndex ? "active" : ""}" onclick="selectPhoto(${idx})">
      <img src="${src}" onerror="this.hidden=true" alt="">
    </button>
  `,
    )
    .join("");
}

function selectPhoto(idx) {
  const prop = properties.find((p) => p.id === activePropertyId);
  activePhotoIndex = idx;
  renderGallery(prop);
}

function stepGallery(delta) {
  const prop = properties.find((p) => p.id === activePropertyId);
  activePhotoIndex = (activePhotoIndex + delta + prop.photos.length) % prop.photos.length;
  renderGallery(prop);
}
