// app.js — starts the app: navigation, mobile menu, theme, modals.
// It loads LAST, so every function from the other files already exists.

const SECTION_TITLES = {
  dashboard: 'Dashboard',
  products: 'Products',
  inventory: 'Inventory',
  orders: 'Orders',
  activity: 'Activity Log',
};

/**
 * Which function redraws each section. When you open a section we
 * re-render it, so it always shows the latest LocalStorage data.
 */
const SECTION_RENDERERS = {
  dashboard: renderDashboard,
  products: renderProducts,
  inventory: renderInventory,
  orders: renderOrders,
  activity: renderActivityLog,
};

/** Show one section, hide the others (single-page app navigation). */
function showSection(name) {
  document.querySelectorAll('.section').forEach(sec => sec.classList.remove('active'));
  document.getElementById(`section-${name}`).classList.add('active');

  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.section === name);
  });

  document.getElementById('page-title').textContent = SECTION_TITLES[name];
  SECTION_RENDERERS[name]();
  closeSidebar();   // on mobile, hide the menu after choosing a page
}

function initNavigation() {
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => showSection(link.dataset.section));
  });
}

/* ---------------- Mobile sidebar ---------------- */

function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('open');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');
}

function initMobileMenu() {
  document.getElementById('menu-toggle').addEventListener('click', openSidebar);
  document.getElementById('sidebar-overlay').addEventListener('click', closeSidebar);
}

/* ---------------- Dark mode ---------------- */

/** Setting data-theme="dark" on <html> switches the CSS variables. */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-toggle').textContent = theme === 'dark' ? '☀️' : '🌙';
}

function initTheme() {
  // Saved choice wins; otherwise follow the operating system setting
  const saved = localStorage.getItem(KEYS.theme);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));

  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem(KEYS.theme, next);
  });
}

/* ---------------- Modal closing ---------------- */

function initModals() {
  document.getElementById('modal-close').addEventListener('click', closeModal);

  // Clicking the dark background (not the box itself) closes the modal
  document.getElementById('modal').addEventListener('click', e => {
    if (e.target.id === 'modal') closeModal();
  });

  // Escape key: if the confirm dialog is open, close ONLY that (= answer "No").
  // Bug found in testing: Escape used to close the form behind the dialog
  // and leave the dialog stuck on screen.
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const confirmModal = document.getElementById('confirm-modal');
    if (!confirmModal.classList.contains('hidden')) {
      document.getElementById('confirm-cancel').click();
    } else {
      closeModal();
    }
  });
}

/* ---------------- Sync between browser tabs ---------------- */

/** Name of the section currently shown, e.g. 'orders'. */
function getActiveSection() {
  return document.querySelector('.section.active').id.replace('section-', '');
}

/**
 * The "storage" event fires when ANOTHER tab changes LocalStorage.
 * Without this, two open tabs could show different stock levels and
 * the admin might act on outdated numbers. We simply redraw.
 */
function initCrossTabSync() {
  window.addEventListener('storage', e => {
    if (!e.key || !e.key.startsWith('sf_')) return;
    SECTION_RENDERERS[getActiveSection()]();
  });
}

/* ---------------- Start ---------------- */

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  seedSampleData();
  initNavigation();
  initMobileMenu();
  initModals();
  initActivityLog();

  initProducts();
  initInventory();
  initOrders();
  initDashboard();
  initCsv();
  initCrossTabSync();

  showSection('dashboard');

  // Loading state: LocalStorage is fast, so we keep the loader visible
  // briefly so the transition feels smooth, then hide it.
  setTimeout(() => document.getElementById('app-loader').classList.add('hidden'), 300);
});
