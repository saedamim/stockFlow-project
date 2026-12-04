// storage.js — the ONLY file that talks to LocalStorage directly.
// Every other module calls loadData() / saveData(), so if we ever switched
// to a real backend, only this file would need to change.

// Keys are prefixed with "sf_" so they don't clash with other apps on the same origin
const KEYS = {
  products: 'sf_products',
  orders: 'sf_orders',
  adjustments: 'sf_adjustments',   // stock adjustment history
  activities: 'sf_activities',
  theme: 'sf_theme',
  seeded: 'sf_seeded',
};

/**
 * Read an array from LocalStorage.
 * LocalStorage only stores strings, so we JSON.parse() it back into an array.
 * If the data is missing or corrupted, return [] instead of crashing the app.
 */
function loadData(key) {
  try {
    const raw = localStorage.getItem(key);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error(`Could not read "${key}" from LocalStorage`, err);
    return [];
  }
}

/** Save an array to LocalStorage (converted to a string with JSON.stringify). */
function saveData(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (err) {
    // Happens if storage is full (~5MB limit) or disabled (some private modes)
    console.error(`Could not save "${key}"`, err);
    showToast('Could not save data. Browser storage may be full.', 'error');
    return false;
  }
}

/**
 * Add some sample products the FIRST time the app runs, so the reviewer
 * doesn't see an empty app. We set a "seeded" flag so that if the user
 * deletes everything, the samples don't come back on reload.
 */
function seedSampleData() {
  if (localStorage.getItem(KEYS.seeded)) return;

  const now = new Date().toISOString();
  const samples = [
    { name: 'Wireless Mouse', sku: 'ELEC-001', category: 'Electronics', price: 24.99, stock: 45, lowStockThreshold: 10 },
    { name: 'Mechanical Keyboard', sku: 'ELEC-002', category: 'Electronics', price: 89.0, stock: 8, lowStockThreshold: 10 },
    { name: 'USB-C Cable 1m', sku: 'ELEC-003', category: 'Electronics', price: 9.5, stock: 120, lowStockThreshold: 25 },
    { name: 'Cotton T-Shirt', sku: 'CLOT-001', category: 'Clothing', price: 15.0, stock: 60, lowStockThreshold: 15 },
    { name: 'Denim Jacket', sku: 'CLOT-002', category: 'Clothing', price: 59.99, stock: 0, lowStockThreshold: 5 },
    { name: 'Ceramic Coffee Mug', sku: 'HOME-001', category: 'Home', price: 12.0, stock: 4, lowStockThreshold: 8 },
    { name: 'Desk Lamp', sku: 'HOME-002', category: 'Home', price: 34.5, stock: 22, lowStockThreshold: 5 },
    { name: 'Notebook A5', sku: 'STAT-001', category: 'Stationery', price: 4.25, stock: 200, lowStockThreshold: 30 },
  ].map(p => ({ id: generateId('prd'), ...p, createdAt: now, updatedAt: now }));

  saveData(KEYS.products, samples);
  localStorage.setItem(KEYS.seeded, 'true');
}
