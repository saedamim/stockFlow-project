// inventory.js — Inventory Management: view stock, increase/decrease stock,
// configure low-stock thresholds, and keep a stock adjustment history.

const inventoryState = {
  search: '',
  filter: 'all',   // 'all' | 'in' | 'low' | 'out'
};

// How to show each history type in the table
const ADJUSTMENT_LABELS = {
  initial:  { label: 'Initial',   badge: 'badge-info' },
  increase: { label: 'Increase',  badge: 'badge-success' },
  decrease: { label: 'Decrease',  badge: 'badge-warning' },
  order:    { label: 'Order',     badge: 'badge-muted' },
  cancel:   { label: 'Cancelled order', badge: 'badge-info' },
};

const MAX_ADJUST_QUANTITY = 100000;

/* =========================================================
   HISTORY
   ========================================================= */

/**
 * Save one stock movement to the history.
 * Called whenever stock changes: initial stock, manual increase/decrease,
 * an order reducing stock, or a cancellation restoring it.
 * We store productName/sku as a copy, so history still reads correctly
 * even if the product is renamed or deleted later.
 */
function recordStockAdjustment({ product, type, quantity, previousStock, newStock, reason }) {
  const adjustments = loadData(KEYS.adjustments);
  adjustments.unshift({
    id: generateId('adj'),
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    type,            // 'initial' | 'increase' | 'decrease' | 'order' | 'cancel'
    quantity,
    previousStock,
    newStock,
    reason,
    timestamp: new Date().toISOString(),
  });
  saveData(KEYS.adjustments, adjustments);
}

/* =========================================================
   BUSINESS LOGIC (no HTML here: easy to test and explain)
   ========================================================= */

/**
 * Manually increase or decrease a product's stock.
 * Throws an Error with a user-friendly message if the change is not allowed.
 * The UI catches the error and shows it as a toast.
 *
 * RULE: stock must never become negative.
 */
function adjustStock(productId, type, quantity, reason) {
  if (type !== 'increase' && type !== 'decrease') {
    throw new Error('Invalid adjustment type.');
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Quantity must be a whole number greater than 0.');
  }
  if (quantity > MAX_ADJUST_QUANTITY) {
    throw new Error(`Quantity cannot be more than ${MAX_ADJUST_QUANTITY.toLocaleString()}.`);
  }
  if (!reason || !reason.trim()) {
    throw new Error('Please give a reason for this adjustment.');
  }

  // Always read FRESH data from storage, never a copy that might be outdated
  const products = getProducts();
  const product = products.find(p => p.id === productId);
  if (!product) throw new Error('Product not found. It may have been deleted.');

  const previousStock = product.stock;
  const newStock = type === 'increase' ? previousStock + quantity : previousStock - quantity;

  // The key rule: block the change BEFORE saving anything
  if (newStock < 0) {
    throw new Error(`Cannot remove ${quantity} units. Only ${previousStock} in stock.`);
  }

  product.stock = newStock;
  product.updatedAt = new Date().toISOString();
  saveData(KEYS.products, products);

  recordStockAdjustment({ product, type, quantity, previousStock, newStock, reason: reason.trim() });

  const verb = type === 'increase' ? 'Increased' : 'Decreased';
  logActivity(
    ACTIVITY_TYPES.INVENTORY_ADJUSTED,
    `${verb} stock of "${product.name}" by ${quantity} (${previousStock} → ${newStock}). Reason: ${reason.trim()}`
  );
  return product;
}

/** Change the low-stock threshold. Same pattern: validate, then save, then log. */
function updateThreshold(productId, threshold) {
  if (!Number.isInteger(threshold) || threshold < 0) {
    throw new Error('Threshold must be a whole number, 0 or more.');
  }

  const products = getProducts();
  const product = products.find(p => p.id === productId);
  if (!product) throw new Error('Product not found. It may have been deleted.');

  const old = product.lowStockThreshold;
  if (old === threshold) return product;   // nothing changed, nothing to log

  product.lowStockThreshold = threshold;
  product.updatedAt = new Date().toISOString();
  saveData(KEYS.products, products);

  logActivity(
    ACTIVITY_TYPES.INVENTORY_THRESHOLD,
    `Changed low-stock threshold of "${product.name}" from ${old} to ${threshold}`
  );
  return product;
}

/* =========================================================
   RENDERING
   ========================================================= */

function renderInventorySummary() {
  const products = getProducts();
  const count = key => products.filter(p => getStockStatus(p).key === key).length;

  const cards = [
    { key: 'all', label: 'All products',  value: products.length, tone: '' },
    { key: 'in',  label: 'In stock',      value: count('in'),  tone: 'success' },
    { key: 'low', label: 'Low stock',     value: count('low'), tone: 'warning' },
    { key: 'out', label: 'Out of stock',  value: count('out'), tone: 'danger' },
  ];

  // The cards are buttons: clicking one filters the table (same as the dropdown)
  document.getElementById('inventory-summary').innerHTML = cards.map(c => `
    <button class="stat-card ${c.tone} ${inventoryState.filter === c.key ? 'selected' : ''}" data-filter="${c.key}">
      <span class="stat-label">${c.label}</span>
      <span class="stat-value">${c.value}</span>
    </button>`).join('');
}

// Most urgent first: out of stock, then low stock, then in stock (then A–Z)
const STATUS_PRIORITY = { out: 0, low: 1, in: 2 };

function renderInventoryTable() {
  const term = inventoryState.search.trim().toLowerCase();
  const tbody = document.getElementById('inventory-tbody');
  const empty = document.getElementById('inventory-empty');

  const products = getProducts()
    .filter(p => p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term))
    .filter(p => inventoryState.filter === 'all' || getStockStatus(p).key === inventoryState.filter)
    .sort((a, b) =>
      STATUS_PRIORITY[getStockStatus(a).key] - STATUS_PRIORITY[getStockStatus(b).key] ||
      a.name.localeCompare(b.name));

  if (products.length === 0) {
    tbody.innerHTML = '';
    const message = getProducts().length === 0
      ? 'No products yet. Add products first.'
      : 'No products match this filter.';
    empty.innerHTML = emptyStateHtml('📦', message);
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = products.map(p => `
    <tr>
      <td><strong>${escapeHtml(p.name)}</strong></td>
      <td>${escapeHtml(p.sku)}</td>
      <td><strong>${p.stock}</strong></td>
      <td>${p.lowStockThreshold}</td>
      <td>${stockBadgeHtml(p)}</td>
      <td class="actions">
        <button class="btn btn-primary btn-sm" data-action="adjust" data-id="${p.id}">Adjust stock</button>
        <button class="btn btn-ghost btn-sm" data-action="threshold" data-id="${p.id}">Threshold</button>
      </td>
    </tr>`).join('');
}

const MAX_HISTORY_ROWS = 100;

function renderStockHistory() {
  const tbody = document.getElementById('history-tbody');
  const empty = document.getElementById('history-empty');
  const history = loadData(KEYS.adjustments).slice(0, MAX_HISTORY_ROWS);

  if (history.length === 0) {
    tbody.innerHTML = '';
    empty.innerHTML = emptyStateHtml('🗂️', 'No stock adjustments yet.');
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = history.map(h => {
    const info = ADJUSTMENT_LABELS[h.type] || { label: h.type, badge: 'badge-muted' };
    const increased = h.newStock > h.previousStock;
    return `
      <tr>
        <td>${formatDate(h.timestamp)}</td>
        <td>${escapeHtml(h.productName)} <span class="muted">${escapeHtml(h.sku)}</span></td>
        <td><span class="badge ${info.badge}">${info.label}</span></td>
        <td>${increased ? '+' : '−'}${h.quantity}</td>
        <td>${h.previousStock} → <strong>${h.newStock}</strong></td>
        <td>${escapeHtml(h.reason)}</td>
      </tr>`;
  }).join('');
}

/** Redraw the whole Inventory page. */
function renderInventory() {
  renderInventorySummary();
  renderInventoryTable();
  renderStockHistory();
}

/* =========================================================
   MODALS
   ========================================================= */

function openAdjustStockForm(productId) {
  const product = getProductById(productId);
  if (!product) return showToast('Product not found.', 'error');

  openModal(`Adjust Stock – ${product.name}`, `
    <form id="adjust-form" novalidate>
      <p class="muted" style="margin-bottom:14px">
        SKU ${escapeHtml(product.sku)} · Current stock: <strong>${product.stock}</strong>
      </p>
      <div class="form-grid">
        <div class="form-group full">
          <div class="segmented">
            <label><input type="radio" name="adj-type" value="increase" checked><span>➕ Increase</span></label>
            <label><input type="radio" name="adj-type" value="decrease"><span>➖ Decrease</span></label>
          </div>
        </div>
        <div class="form-group">
          <label for="adj-qty">Quantity *</label>
          <input id="adj-qty" class="input" type="number" min="1" step="1" placeholder="e.g. 10">
          <span id="adj-qty-error" class="form-error"></span>
        </div>
        <div class="form-group">
          <label for="adj-reason">Reason *</label>
          <input id="adj-reason" class="input" list="reason-options" placeholder="Why is stock changing?" maxlength="120">
          <datalist id="reason-options">
            <option value="Restock from supplier">
            <option value="Customer return">
            <option value="Damaged goods">
            <option value="Lost or stolen">
            <option value="Stock count correction">
          </datalist>
          <span id="adj-reason-error" class="form-error"></span>
        </div>
        <div class="form-group full">
          <div id="adj-preview" class="stock-preview">New stock: ${product.stock}</div>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="adj-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save adjustment</button>
      </div>
    </form>`);

  const form = document.getElementById('adjust-form');
  const getType = () => form.querySelector('input[name="adj-type"]:checked').value;
  const getQty = () => toNumber(document.getElementById('adj-qty').value);

  // Live preview: shows the result BEFORE saving, and warns if it would go negative
  function updatePreview() {
    const qty = getQty();
    const preview = document.getElementById('adj-preview');
    if (!Number.isInteger(qty) || qty <= 0) {
      preview.textContent = `New stock: ${product.stock}`;
      preview.classList.remove('error');
      return;
    }
    const newStock = getType() === 'increase' ? product.stock + qty : product.stock - qty;
    preview.textContent = newStock < 0
      ? `⚠️ Not enough stock: only ${product.stock} available`
      : `New stock: ${product.stock} → ${newStock}`;
    preview.classList.toggle('error', newStock < 0);
  }

  form.addEventListener('input', updatePreview);   // fires for the radios and quantity box
  document.getElementById('adj-cancel').addEventListener('click', closeModal);

  form.addEventListener('submit', e => {
    e.preventDefault();
    clearFormErrors(form);

    const qty = getQty();
    const reason = document.getElementById('adj-reason').value;

    // Show field-level errors first (nicer than a toast for simple mistakes)
    let hasError = false;
    if (!Number.isInteger(qty) || qty <= 0) {
      setFieldError('adj-qty', 'Enter a whole number greater than 0.');
      hasError = true;
    }
    if (!reason.trim()) {
      setFieldError('adj-reason', 'Reason is required.');
      hasError = true;
    }
    if (hasError) return;

    // adjustStock() re-checks everything and throws if the rule is broken
    try {
      const updated = adjustStock(productId, getType(), qty, reason);
      showToast(`Stock of "${updated.name}" is now ${updated.stock}.`);
      closeModal();
      renderInventory();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('adj-qty').focus();
}

function openThresholdForm(productId) {
  const product = getProductById(productId);
  if (!product) return showToast('Product not found.', 'error');

  openModal(`Low-Stock Threshold – ${product.name}`, `
    <form id="threshold-form" novalidate>
      <p class="muted" style="margin-bottom:14px">
        The product is marked "Low stock" when stock is at or below this number.
        Current stock: <strong>${product.stock}</strong>
      </p>
      <div class="form-group">
        <label for="th-value">Threshold *</label>
        <input id="th-value" class="input" type="number" min="0" step="1" value="${product.lowStockThreshold}">
        <span id="th-value-error" class="form-error"></span>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="th-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Save threshold</button>
      </div>
    </form>`);

  const form = document.getElementById('threshold-form');
  document.getElementById('th-cancel').addEventListener('click', closeModal);

  form.addEventListener('submit', e => {
    e.preventDefault();
    clearFormErrors(form);
    try {
      const updated = updateThreshold(productId, toNumber(document.getElementById('th-value').value));
      showToast(`Threshold for "${updated.name}" set to ${updated.lowStockThreshold}.`);
      closeModal();
      renderInventory();
    } catch (err) {
      setFieldError('th-value', err.message);
    }
  });

  document.getElementById('th-value').select();
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

function initInventory() {
  document.getElementById('inventory-search').addEventListener('input', e => {
    inventoryState.search = e.target.value;
    renderInventoryTable();
  });

  document.getElementById('inventory-filter').addEventListener('change', e => {
    inventoryState.filter = e.target.value;
    renderInventory();
  });

  // Summary cards act as quick filters
  document.getElementById('inventory-summary').addEventListener('click', e => {
    const card = e.target.closest('[data-filter]');
    if (!card) return;
    inventoryState.filter = card.dataset.filter;
    document.getElementById('inventory-filter').value = inventoryState.filter;
    renderInventory();
  });

  // Event delegation for the row buttons (same pattern as products.js)
  document.getElementById('inventory-tbody').addEventListener('click', e => {
    const button = e.target.closest('button[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === 'adjust') openAdjustStockForm(id);
    if (action === 'threshold') openThresholdForm(id);
  });
}
