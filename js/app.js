// app.js — starts the app and handles navigation between sections.

// Titles shown in the top bar for each section
const SECTION_TITLES = {
  dashboard: 'Dashboard',
  products: 'Products',
  inventory: 'Inventory',
  orders: 'Orders',
  activity: 'Activity Log',
};

/**
 * Show one section and hide the rest.
 * We don't load new pages: all sections live in index.html,
 * and we just toggle the "active" class (a single-page app).
 */
function showSection(name) {
  // Hide every section, then show the chosen one
  document.querySelectorAll('.section').forEach(sec => sec.classList.remove('active'));
  document.getElementById(`section-${name}`).classList.add('active');

  // Highlight the matching sidebar button
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.section === name);
  });

  document.getElementById('page-title').textContent = SECTION_TITLES[name];
}

function initNavigation() {
  document.querySelectorAll('.nav-link').forEach(link => {
    // link.dataset.section reads the data-section="..." attribute from the HTML
    link.addEventListener('click', () => showSection(link.dataset.section));
  });
}

// DOMContentLoaded = the HTML is fully parsed, so getElementById will find elements
document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
});
