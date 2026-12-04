// products.js — Product Management: add, edit, delete, search, filter, sort, validation.

// Current search/filter/sort choices. Kept in one object so render
// functions always know what the user selected.
const productState = {
  search: '',
  category: 'all',
  sort: 'newest',
};

/* =========================================================
   DATA HELPERS (also used by inventory, orders and dashboard)
   ========================================================= */

function getProducts() {
  return loadData(KEYS.products);
}

function getProductById(id) {
  return getProducts().find(p => p.id === id);
}

/**
 * The single rule for stock status, used everywhere in the app:
 *   stock = 0                   → Out of stock
 *   stock <= lowStockThreshold  → Low stock
 *   otherwise                   → In stock
 */
function getStockStatus(product) {
  if (product.stock === 0) return { key: 'out', label: 'Out of stock', badge: 'badge-danger' };
  if (product.stock <= product.lowStockThreshold) return { key: 'low', label: 'Low stock', badge: 'badge-warning' };
  return { key: 'in', label: 'In stock', badge: 'badge-success' };
}

function stockBadgeHtml(product) {
  const status = getStockStatus(product);
  return `<span class="badge ${status.badge}">${status.label}</span>`;
}

/** Unique category names, sorted A–Z. A Set removes duplicates automatically. */
function getCategories() {
  return [...new Set(getProducts().map(p => p.category))].sort();
}

/* =========================================================
   SEARCH + FILTER + SORT
   ========================================================= */

const PRODUCT_SORTERS = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  'price-asc': (a, b) => a.price - b.price,
  'price-desc': (a, b) => b.price - a.price,
  'stock-asc': (a, b) => a.stock - b.stock,
  'stock-desc': (a, b) => b.stock - a.stock,
};

function getFilteredProducts() {
  const term = productState.search.trim().toLowerCase();

  return getProducts()
    // Search matches name OR SKU, case-insensitive
    .filter(p => p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term))
    .filter(p => productState.category === 'all' || p.category === productState.category)
    .sort(PRODUCT_SORTERS[productState.sort]);
}

/* =========================================================
   RENDERING
   ========================================================= */

/** Rebuild the category dropdown from the products that currently exist. */
function renderCategoryFilter() {
  const select = document.getElementById('category-filter');
  const categories = getCategories();

  // If the selected category no longer exists (its last product was deleted), reset to "all"
  if (productState.category !== 'all' && !categories.includes(productState.category)) {
    productState.category = 'all';
  }

  select.innerHTML =
    '<option value="all">All categories</option>' +
    categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  select.value = productState.category;
}

function renderProducts() {
  renderCategoryFilter();

  const tbody = document.getElementById('products-tbody');
  const empty = document.getElementById('products-empty');
  const products = getFilteredProducts();

  if (products.length === 0) {
    tbody.innerHTML = '';
    // Two different empty states: nothing at all vs. nothing matching the search
    const message = getProducts().length === 0
      ? 'No products yet. Click "+ Add Product" to create one.'
      : 'No products match your search or filter.';
    empty.innerHTML = emptyStateHtml('🏷️', message);
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = products.map(p => `
    <tr>
      <td><strong>${escapeHtml(p.name)}</strong></td>
      <td>${escapeHtml(p.sku)}</td>
      <td>${escapeHtml(p.category)}</td>
      <td>${formatCurrency(p.price)}</td>
      <td>${p.stock}</td>
      <td>${stockBadgeHtml(p)}</td>
      <td class="actions">
        <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${p.id}">Edit</button>
        <button class="btn btn-danger btn-sm" data-action="delete" data-id="${p.id}">Delete</button>
      </td>
    </tr>`).join('');
}

/* =========================================================
   ADD / EDIT FORM
   ========================================================= */

/** Open the form. With an id → edit mode (fields pre-filled). Without → add mode. */
function openProductForm(productId = null) {
  const product = productId ? getProductById(productId) : null;
  const isEdit = Boolean(product);

  // Helper: escaped value of a field, or '' in add mode
  const val = field => (isEdit ? escapeHtml(product[field]) : '');

  const html = `
    <form id="product-form" novalidate>
      <div class="form-grid">
        <div class="form-group full">
          <label for="pf-name">Product name *</label>
          <input id="pf-name" class="input" value="${val('name')}" maxlength="100">
          <span id="pf-name-error" class="form-error"></span>
        </div>
        <div class="form-group">
          <label for="pf-sku">SKU *</label>
          <input id="pf-sku" class="input" value="${val('sku')}" placeholder="e.g. ELEC-004" maxlength="30">
          <span id="pf-sku-error" class="form-error"></span>
        </div>
        <div class="form-group">
          <label for="pf-category">Category *</label>
          <input id="pf-category" class="input" value="${val('category')}" list="category-options" maxlength="50">
          <datalist id="category-options">
            ${getCategories().map(c => `<option value="${escapeHtml(c)}">`).join('')}
          </datalist>
          <span id="pf-category-error" class="form-error"></span>
        </div>
        <div class="form-group">
          <label for="pf-price">Price (USD) *</label>
          <input id="pf-price" class="input" type="number" min="0.01" step="0.01" value="${val('price')}">
          <span id="pf-price-error" class="form-error"></span>
        </div>
        <div class="form-group">
          <label for="pf-stock">${isEdit ? 'Current stock' : 'Initial stock *'}</label>
          <input id="pf-stock" class="input" type="number" min="0" step="1" value="${val('stock')}" ${isEdit ? 'disabled' : ''}>
          <span id="pf-stock-error" class="form-error"></span>
          ${isEdit ? '<span class="muted">Change stock from the Inventory page so it is recorded in history.</span>' : ''}
        </div>
        <div class="form-group">
          <label for="pf-threshold">Low-stock threshold *</label>
          <input id="pf-threshold" class="input" type="number" min="0" step="1" value="${isEdit ? product.lowStockThreshold : 10}">
          <span id="pf-threshold-error" class="form-error"></span>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="pf-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save changes' : 'Add product'}</button>
      </div>
    </form>`;

  openModal(isEdit ? 'Edit Product' : 'Add Product', html);

  // The form only exists now (it was just inserted), so we attach listeners here
  document.getElementById('product-form').addEventListener('submit', e => handleProductSubmit(e, productId));
  document.getElementById('pf-cancel').addEventListener('click', closeModal);
  document.getElementById('pf-name').focus();
}

/**
 * Convert a text field to a number.
 * IMPORTANT: Number('') is 0, not NaN! So an empty "price" field would
 * silently become 0. We check for empty text first and return NaN,
 * so validation correctly reports "required".
 */
function toNumber(raw) {
  return raw.trim() === '' ? NaN : Number(raw);
}

function readProductForm() {
  return {
    name: document.getElementById('pf-name').value.trim(),
    sku: document.getElementById('pf-sku').value.trim().toUpperCase(),   // SKUs stored uppercase
    category: document.getElementById('pf-category').value.trim(),
    price: toNumber(document.getElementById('pf-price').value),
    stock: toNumber(document.getElementById('pf-stock').value),
    lowStockThreshold: toNumber(document.getElementById('pf-threshold').value),
  };
}

/**
 * Validate product data. Returns an object of { fieldId: errorMessage }.
 * An empty object means the data is valid.
 * editingId is passed so a product doesn't count as a duplicate of itself.
 */
function validateProduct(data, editingId = null) {
  const errors = {};

  if (data.name.length < 2) errors['pf-name'] = 'Name must be at least 2 characters.';

  if (!data.sku) {
    errors['pf-sku'] = 'SKU is required.';
  } else if (!/^[A-Z0-9-]+$/.test(data.sku)) {
    errors['pf-sku'] = 'Use only letters, numbers and dashes.';
  } else if (getProducts().some(p => p.sku === data.sku && p.id !== editingId)) {
    errors['pf-sku'] = 'This SKU is already used by another product.';
  }

  if (!data.category) errors['pf-category'] = 'Category is required.';

  if (!Number.isFinite(data.price) || data.price <= 0) {
    errors['pf-price'] = 'Price must be greater than 0.';
  } else if (Math.abs(data.price * 100 - Math.round(data.price * 100)) > 1e-6) {
    // Floating-point note: 19.99 * 100 = 1998.9999999999998 in JavaScript,
    // so an exact === check wrongly rejects valid prices. We allow a tiny tolerance.
    errors['pf-price'] = 'Price can have at most 2 decimal places.';
  }

  // Stock is only editable when creating (editing stock goes through Inventory)
  if (!editingId && (!Number.isInteger(data.stock) || data.stock < 0)) {
    errors['pf-stock'] = 'Stock must be a whole number, 0 or more.';
  }

  if (!Number.isInteger(data.lowStockThreshold) || data.lowStockThreshold < 0) {
    errors['pf-threshold'] = 'Threshold must be a whole number, 0 or more.';
  }

  return errors;
}

function handleProductSubmit(event, editingId) {
  event.preventDefault();   // stop the browser from reloading the page on submit

  const form = event.target;
  clearFormErrors(form);

  const data = readProductForm();
  const errors = validateProduct(data, editingId);

  if (Object.keys(errors).length > 0) {
    Object.entries(errors).forEach(([field, msg]) => setFieldError(field, msg));
    showToast('Please fix the highlighted fields.', 'error');
    return;
  }

  if (editingId) {
    updateProduct(editingId, data);
  } else {
    createProduct(data);
  }

  closeModal();
  renderProducts();
}

/* =========================================================
   CREATE / UPDATE / DELETE
   ========================================================= */

function createProduct(data) {
  const now = new Date().toISOString();
  const product = { id: generateId('prd'), ...data, createdAt: now, updatedAt: now };

  const products = getProducts();
  products.push(product);
  saveData(KEYS.products, products);

  // Initial stock counts as a stock movement, so it appears in the history
  if (product.stock > 0) {
    recordStockAdjustment({
      product, type: 'initial', quantity: product.stock,
      previousStock: 0, newStock: product.stock, reason: 'Initial stock',
    });
  }

  logActivity(ACTIVITY_TYPES.PRODUCT_CREATED, `Created product "${product.name}" (${product.sku}) with ${product.stock} units`);
  showToast(`Product "${product.name}" added.`);
}

function updateProduct(id, data) {
  const products = getProducts();
  const index = products.findIndex(p => p.id === id);
  if (index === -1) {
    showToast('Product not found. It may have been deleted.', 'error');
    return;
  }

  const old = products[index];
  // Stock is NOT taken from the form: it can only change through inventory adjustments
  const updated = { ...old, ...data, stock: old.stock, updatedAt: new Date().toISOString() };

  // Describe exactly what changed, for a more useful activity log
  const changes = [];
  if (old.name !== updated.name) changes.push(`name "${old.name}" → "${updated.name}"`);
  if (old.sku !== updated.sku) changes.push(`SKU ${old.sku} → ${updated.sku}`);
  if (old.category !== updated.category) changes.push(`category ${old.category} → ${updated.category}`);
  if (old.price !== updated.price) changes.push(`price ${formatCurrency(old.price)} → ${formatCurrency(updated.price)}`);
  if (old.lowStockThreshold !== updated.lowStockThreshold) {
    changes.push(`low-stock threshold ${old.lowStockThreshold} → ${updated.lowStockThreshold}`);
  }

  if (changes.length === 0) {
    showToast('No changes to save.', 'info');
    return;
  }

  products[index] = updated;
  saveData(KEYS.products, products);

  logActivity(ACTIVITY_TYPES.PRODUCT_UPDATED, `Updated "${updated.name}": ${changes.join(', ')}`);
  showToast(`Product "${updated.name}" updated.`);
}

async function deleteProduct(id) {
  const product = getProductById(id);
  if (!product) return;

  // Business rule: don't delete a product that is part of an order still in progress
  const activeOrders = loadData(KEYS.orders).filter(o =>
    (o.status === 'Pending' || o.status === 'Processing') &&
    o.items.some(item => item.productId === id));

  if (activeOrders.length > 0) {
    showToast(`Cannot delete "${product.name}": it is in ${activeOrders.length} active order(s).`, 'error');
    return;
  }

  const confirmed = await confirmAction(
    `"${product.name}" (${product.sku}) will be permanently deleted. Past orders keep their own copy of the product details.`,
    'Delete product?',
    'Yes, delete'
  );
  if (!confirmed) return;

  saveData(KEYS.products, getProducts().filter(p => p.id !== id));
  logActivity(ACTIVITY_TYPES.PRODUCT_DELETED, `Deleted product "${product.name}" (${product.sku})`);
  showToast(`Product "${product.name}" deleted.`);
  renderProducts();
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

function initProducts() {
  document.getElementById('product-search').addEventListener('input', e => {
    productState.search = e.target.value;
    renderProducts();
  });

  document.getElementById('category-filter').addEventListener('change', e => {
    productState.category = e.target.value;
    renderProducts();
  });

  document.getElementById('product-sort').addEventListener('change', e => {
    productState.sort = e.target.value;
    renderProducts();
  });

  document.getElementById('add-product-btn').addEventListener('click', () => openProductForm());

  // EVENT DELEGATION: one listener on the table body handles every Edit/Delete
  // button, even rows created later. We read data-action and data-id from the button.
  document.getElementById('products-tbody').addEventListener('click', e => {
    const button = e.target.closest('button[data-action]');
    if (!button) return;

    const { action, id } = button.dataset;
    if (action === 'edit') openProductForm(id);
    if (action === 'delete') deleteProduct(id);
  });
}
