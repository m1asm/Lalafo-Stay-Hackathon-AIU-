const el = (id) => document.getElementById(id);
const thumbnail = (p) => `<img loading="lazy" alt="" src="${p.photos[0]}" onerror="this.hidden=true">`;

function escapeHTML(value) {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML;
}

const paths = {
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  home: "M3 10l9-7 9 7v11h-7v-7h-4v7H3z",
  calendar: "M3 5h18v16H3zM3 10h18M8 3v4m8-4v4",
  heart: "M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  sort: "M7 20V4L3 8M7 4l4 4m6-4v16l4-4m-4 4-4-4",
  overview: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  register: "M5 4h14v17H5zM9 2v4m6-4v4M9 11h6m-6 5h5",
  chart: "M3 3v18h18M8 16v-4m5 4V6m5 10V9",
  refresh: "M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6",
  wallet: "M4 7V5l14-3v5M3 7h18v14H3zM21 12h-6v4h6",
  chat: "M21 11a9 9 0 0 1-12 8.5L3 21l1.5-5A9 9 0 1 1 21 11ZM8 10h8M8 14h5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  edit: "M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
};
function icon(name) {
  return `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[name]}"/></svg>`;
}
document.querySelectorAll("[data-icon]").forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
