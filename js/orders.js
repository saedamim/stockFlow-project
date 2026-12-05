// orders.js — Order Management: create, view, search/filter, update status, cancel.
//
// BUSINESS RULES (all enforced in the functions below, not just in the UI):
//  1. Creating an order reduces product stock automatically.
//  2. An order is NOT created if any item has insufficient stock.
//  3. Cancelling an order restores its stock.
//  4. Cancelling the same order twice must NOT restore stock twice.
//  5. A Completed order can never go back to Pending (or anywhere else).

const ORDER_STATUS = {
  PENDING: 'Pending',
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

/**
 * The status "state machine": which status each status may move to.
 * Completed and Cancelled are FINAL: empty arrays = no way out.
 * This one object enforces rule 5 (no Completed → Pending).
 */
const ALLOWED_TRANSITIONS = {
  Pending: ['Processing', 'Completed', 'Cancelled'],
  Processing: ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

const STATUS_BADGES = {
  Pending: 'badge-warning',
  Processing: 'badge-info',
  Completed: 'badge-success',
  Cancelled: 'badge-danger',
};

const orderState = {
  search: '',
  status: 'all',
};

/* =========================================================
   DATA HELPERS
   ========================================================= */

function getOrders() {
  return loadData(KEYS.orders);
}

function getOrderById(id) {
  return getOrders().find(o => o.id === id);
}

function canTransition(from, to) {
  return (ALLOWED_TRANSITIONS[from] || []).includes(to);
}

/** Human-friendly sequential IDs: ORD-1001, ORD-1002, ... */
function generateOrderId(orders) {
  const highest = orders.reduce((max, o) => Math.max(max, Number(o.id.split('-')[1]) || 0), 1000);
  return `ORD-${highest + 1}`;
}

/** Money math: round to cents so 0.1 + 0.2 shows as 0.30, not 0.30000000000000004 */
function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function statusBadgeHtml(status) {
  return `<span class="badge ${STATUS_BADGES[status] || 'badge-muted'}">${status}</span>`;
}

/**
 * If the same product was added twice ([mouse x2, mouse x3]),
 * combine it into one line (mouse x5). Otherwise each line could pass
 * the stock check on its own while the TOTAL is more than the stock.
 */
function mergeOrderItems(items) {
  const merged = new Map();
  for (const item of items) {
    const current = merged.get(item.productId) || 0;
    merged.set(item.productId, current + item.quantity);
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}

/* =========================================================
   BUSINESS LOGIC
   ========================================================= */

/**
 * Create an order. items = [{ productId, quantity }, ...]
 *
 * Two phases, in this order:
 *   PHASE 1 – VALIDATE everything. Nothing is changed yet.
 *   PHASE 2 – APPLY: reduce stock, save the order, record history.
 *
 * If we reduced stock while validating, a failure on item #3 would leave
 * items #1 and #2 already reduced: a half-finished order. Validating
 * first means the order is all-or-nothing.
 */
function createOrder({ customerName, customerEmail = '', items }) {
  const name = (customerName || '').trim();
  const email = (customerEmail || '').trim();

  // ---------- PHASE 1: VALIDATE ----------
  if (name.length < 2) throw new Error('Customer name must be at least 2 characters.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Customer email is not valid.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Add at least one product to the order.');

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('Each quantity must be a whole number greater than 0.');
    }
  }

  const lines = mergeOrderItems(items);
  const products = getProducts();   // fresh copy from storage

  for (const line of lines) {
    const product = products.find(p => p.id === line.productId);
    if (!product) throw new Error('A product in this order no longer exists.');
    if (product.stock < line.quantity) {
      throw new Error(`Insufficient stock for "${product.name}": requested ${line.quantity}, only ${product.stock} available.`);
    }
  }

  // ---------- PHASE 2: APPLY ----------
  const orders = getOrders();
  const now = new Date().toISOString();
  const orderId = generateOrderId(orders);

  const orderItems = lines.map(line => {
    const product = products.find(p => p.id === line.productId);
    const previousStock = product.stock;
    product.stock -= line.quantity;
    product.updatedAt = now;

    recordStockAdjustment({
      product, type: 'order', quantity: line.quantity,
      previousStock, newStock: product.stock, reason: `Order ${orderId}`,
    });

    // SNAPSHOT of the product at order time. If the price changes later,
    // this order still shows (and totals) what the customer actually paid.
    return {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      price: product.price,
      quantity: line.quantity,
      subtotal: roundMoney(product.price * line.quantity),
    };
  });

  const order = {
    id: orderId,
    customerName: name,
    customerEmail: email,
    items: orderItems,
    total: roundMoney(orderItems.reduce((sum, i) => sum + i.subtotal, 0)),
    status: ORDER_STATUS.PENDING,
    stockRestored: false,   // becomes true once a cancellation gives the stock back
    statusHistory: [{ status: ORDER_STATUS.PENDING, timestamp: now }],
    createdAt: now,
    updatedAt: now,
  };

  saveData(KEYS.products, products);
  orders.push(order);
  saveData(KEYS.orders, orders);

  const unitCount = orderItems.reduce((sum, i) => sum + i.quantity, 0);
  logActivity(
    ACTIVITY_TYPES.ORDER_CREATED,
    `Created order ${order.id} for ${order.customerName}: ${unitCount} unit(s), total ${formatCurrency(order.total)}`
  );
  return order;
}

/**
 * Change an order's status, following ALLOWED_TRANSITIONS.
 * Cancelling is special (it restores stock), so it goes to cancelOrder().
 */
function updateOrderStatus(orderId, newStatus) {
  if (newStatus === ORDER_STATUS.CANCELLED) return cancelOrder(orderId);

  const orders = getOrders();
  const order = orders.find(o => o.id === orderId);
  if (!order) throw new Error('Order not found.');

  if (!Object.values(ORDER_STATUS).includes(newStatus)) throw new Error('Unknown status.');
  if (order.status === newStatus) throw new Error(`Order is already ${newStatus}.`);
  if (!canTransition(order.status, newStatus)) {
    throw new Error(`A ${order.status} order cannot be changed to ${newStatus}.`);
  }

  const oldStatus = order.status;
  const now = new Date().toISOString();
  order.status = newStatus;
  order.updatedAt = now;
  order.statusHistory.push({ status: newStatus, timestamp: now });
  saveData(KEYS.orders, orders);

  logActivity(ACTIVITY_TYPES.ORDER_STATUS, `Order ${order.id} status changed: ${oldStatus} → ${newStatus}`);
  return order;
}

/**
 * Cancel an order and restore its stock — exactly ONCE.
 *
 * Two guards against double restore:
 *   1. status === 'Cancelled'  → already cancelled, stop.
 *   2. stockRestored === true  → stock was already given back, stop.
 * Guard 2 is a safety net: even if the status were somehow wrong,
 * the flag alone prevents restoring the stock a second time.
 */
function cancelOrder(orderId) {
  const orders = getOrders();
  const order = orders.find(o => o.id === orderId);
  if (!order) throw new Error('Order not found.');

  if (order.status === ORDER_STATUS.CANCELLED || order.stockRestored) {
    throw new Error(`Order ${order.id} is already cancelled. Stock was not restored again.`);
  }
  if (!canTransition(order.status, ORDER_STATUS.CANCELLED)) {
    throw new Error(`A ${order.status} order cannot be cancelled.`);
  }

  const products = getProducts();
  const now = new Date().toISOString();
  const skipped = [];

  for (const item of order.items) {
    const product = products.find(p => p.id === item.productId);
    if (!product) {           // product was deleted after the order finished: nothing to restore into
      skipped.push(item.name);
      continue;
    }
    const previousStock = product.stock;
    product.stock += item.quantity;
    product.updatedAt = now;
    recordStockAdjustment({
      product, type: 'cancel', quantity: item.quantity,
      previousStock, newStock: product.stock, reason: `Order ${order.id} cancelled`,
    });
  }

  order.status = ORDER_STATUS.CANCELLED;
  order.stockRestored = true;
  order.cancelledAt = now;
  order.updatedAt = now;
  order.statusHistory.push({ status: ORDER_STATUS.CANCELLED, timestamp: now });

  saveData(KEYS.products, products);
  saveData(KEYS.orders, orders);

  const note = skipped.length ? ` (not restored, product deleted: ${skipped.join(', ')})` : '';
  logActivity(ACTIVITY_TYPES.ORDER_CANCELLED, `Cancelled order ${order.id} for ${order.customerName}; stock restored${note}`);
  return order;
}

/* =========================================================
   ORDER LIST
   ========================================================= */

function getFilteredOrders() {
  const term = orderState.search.trim().toLowerCase();
  return getOrders()
    .filter(o => o.id.toLowerCase().includes(term) || o.customerName.toLowerCase().includes(term))
    .filter(o => orderState.status === 'all' || o.status === orderState.status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));   // newest first
}

function renderOrders() {
  const tbody = document.getElementById('orders-tbody');
  const empty = document.getElementById('orders-empty');
  const orders = getFilteredOrders();

  if (orders.length === 0) {
    tbody.innerHTML = '';
    const message = getOrders().length === 0
      ? 'No orders yet. Click "+ New Order" to create one.'
      : 'No orders match your search or filter.';
    empty.innerHTML = emptyStateHtml('🧾', message);
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = orders.map(o => {
    const units = o.items.reduce((sum, i) => sum + i.quantity, 0);
    const cancellable = canTransition(o.status, ORDER_STATUS.CANCELLED);
    return `
      <tr>
        <td><strong>${o.id}</strong></td>
        <td>${escapeHtml(o.customerName)}</td>
        <td>${units} unit(s)</td>
        <td>${formatCurrency(o.total)}</td>
        <td>${statusBadgeHtml(o.status)}</td>
        <td>${formatDate(o.createdAt)}</td>
        <td class="actions">
          <button class="btn btn-ghost btn-sm" data-action="view" data-id="${o.id}">View</button>
          <button class="btn btn-danger btn-sm" data-action="cancel" data-id="${o.id}" ${cancellable ? '' : 'disabled'}>Cancel</button>
        </td>
      </tr>`;
  }).join('');
}

/* =========================================================
   NEW ORDER FORM
   ========================================================= */

function openNewOrderForm() {
  const products = getProducts().sort((a, b) => a.name.localeCompare(b.name));
  if (products.length === 0) {
    showToast('Add products before creating an order.', 'error');
    return;
  }

  // The items the user has added so far (lives only while the form is open)
  let draftItems = [];

  const productOptions = products.map(p => `
    <option value="${p.id}" ${p.stock === 0 ? 'disabled' : ''}>
      ${escapeHtml(p.name)} — ${formatCurrency(p.price)} (${p.stock === 0 ? 'out of stock' : `${p.stock} in stock`})
    </option>`).join('');

  openModal('New Order', `
    <form id="order-form" novalidate>
      <div class="form-grid">
        <div class="form-group">
          <label for="of-customer">Customer name *</label>
          <input id="of-customer" class="input" maxlength="80" placeholder="e.g. Jane Smith">
          <span id="of-customer-error" class="form-error"></span>
        </div>
        <div class="form-group">
          <label for="of-email">Customer email</label>
          <input id="of-email" class="input" type="email" maxlength="100" placeholder="optional">
          <span id="of-email-error" class="form-error"></span>
        </div>
        <div class="form-group full">
          <label for="of-product">Add product</label>
          <div class="order-add-row">
            <select id="of-product" class="input">
              <option value="">Select a product…</option>
              ${productOptions}
            </select>
            <input id="of-qty" class="input" type="number" min="1" step="1" value="1" aria-label="Quantity">
            <button type="button" id="of-add" class="btn btn-ghost">Add</button>
          </div>
          <span id="of-product-error" class="form-error"></span>
        </div>
        <div class="form-group full">
          <div id="of-items"></div>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="of-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Create order</button>
      </div>
    </form>`);

  /** Redraw the list of added items and the running total. */
  function renderDraft() {
    const container = document.getElementById('of-items');
    // Drop items whose product was deleted meanwhile (e.g. in another tab)
    draftItems = draftItems.filter(item => getProductById(item.productId));
    if (draftItems.length === 0) {
      container.innerHTML = '<p class="muted">No products added yet.</p>';
      return;
    }
    let total = 0;
    const rows = draftItems.map((item, index) => {
      const product = getProductById(item.productId);
      const subtotal = product.price * item.quantity;
      total += subtotal;
      return `
        <tr>
          <td>${escapeHtml(product.name)}</td>
          <td>${item.quantity}</td>
          <td>${formatCurrency(subtotal)}</td>
          <td><button type="button" class="btn btn-ghost btn-sm" data-remove="${index}">Remove</button></td>
        </tr>`;
    }).join('');
    container.innerHTML = `
      <div class="table-wrapper">
        <table class="table order-items-table">
          <thead><tr><th>Product</th><th>Qty</th><th>Subtotal</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="order-total">Total: ${formatCurrency(roundMoney(total))}</p>`;
  }

  function addItem() {
    setFieldError('of-product', '');
    const productId = document.getElementById('of-product').value;
    const qty = toNumber(document.getElementById('of-qty').value);

    if (!productId) return setFieldError('of-product', 'Select a product.');
    if (!Number.isInteger(qty) || qty <= 0) return setFieldError('of-product', 'Quantity must be a whole number greater than 0.');

    const product = getProductById(productId);
    const existing = draftItems.find(i => i.productId === productId);
    const alreadyAdded = existing ? existing.quantity : 0;

    // Early warning for the user. createOrder() checks again (the real guard).
    if (alreadyAdded + qty > product.stock) {
      return setFieldError('of-product',
        `Only ${product.stock} "${product.name}" in stock${alreadyAdded ? ` (${alreadyAdded} already added)` : ''}.`);
    }

    if (existing) existing.quantity += qty;           // same product again → merge
    else draftItems.push({ productId, quantity: qty });

    document.getElementById('of-qty').value = 1;
    renderDraft();
  }

  document.getElementById('of-add').addEventListener('click', addItem);
  document.getElementById('of-cancel').addEventListener('click', closeModal);
  document.getElementById('of-items').addEventListener('click', e => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    draftItems.splice(Number(btn.dataset.remove), 1);
    renderDraft();
  });

  document.getElementById('order-form').addEventListener('submit', e => {
    e.preventDefault();
    clearFormErrors(e.target);

    const customerName = document.getElementById('of-customer').value;
    const customerEmail = document.getElementById('of-email').value;
    if (customerName.trim().length < 2) return setFieldError('of-customer', 'Customer name must be at least 2 characters.');
    if (draftItems.length === 0) return setFieldError('of-product', 'Add at least one product.');

    try {
      const order = createOrder({ customerName, customerEmail, items: draftItems });
      showToast(`Order ${order.id} created. Total ${formatCurrency(order.total)}.`);
      closeModal();
      renderOrders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  renderDraft();
  document.getElementById('of-customer').focus();
}

/* =========================================================
   ORDER DETAILS
   ========================================================= */

// Label for the button that moves an order to each status
const STATUS_ACTION_LABELS = {
  Processing: 'Mark as Processing',
  Completed: 'Mark as Completed',
  Cancelled: 'Cancel order',
};

function openOrderDetails(orderId) {
  const order = getOrderById(orderId);
  if (!order) return showToast('Order not found.', 'error');

  const itemRows = order.items.map(i => `
    <tr>
      <td>${escapeHtml(i.name)} <span class="muted">${escapeHtml(i.sku)}</span></td>
      <td>${formatCurrency(i.price)}</td>
      <td>${i.quantity}</td>
      <td>${formatCurrency(i.subtotal)}</td>
    </tr>`).join('');

  const timeline = order.statusHistory.map(h => `
    <li>${statusBadgeHtml(h.status)} <span class="muted">${formatDate(h.timestamp)}</span></li>`).join('');

  // Only show buttons for moves the state machine allows
  const actions = ALLOWED_TRANSITIONS[order.status].map(status => `
    <button class="btn ${status === 'Cancelled' ? 'btn-danger' : 'btn-primary'}" data-status="${status}">
      ${STATUS_ACTION_LABELS[status]}
    </button>`).join('');

  openModal(`Order ${order.id}`, `
    <div class="order-meta">
      <div><span class="muted">Customer</span><br><strong>${escapeHtml(order.customerName)}</strong>
        ${order.customerEmail ? `<br><span class="muted">${escapeHtml(order.customerEmail)}</span>` : ''}</div>
      <div><span class="muted">Status</span><br>${statusBadgeHtml(order.status)}</div>
      <div><span class="muted">Created</span><br>${formatDate(order.createdAt)}</div>
    </div>

    <div class="table-wrapper">
      <table class="table order-items-table">
        <thead><tr><th>Product</th><th>Price</th><th>Qty</th><th>Subtotal</th></tr></thead>
        <tbody>${itemRows}</tbody>
      </table>
    </div>
    <p class="order-total">Total: ${formatCurrency(order.total)}</p>

    <h3 class="panel-title">Status history</h3>
    <ul class="status-timeline">${timeline}</ul>

    ${order.status === 'Cancelled' ? '<p class="muted">This order was cancelled and its stock has been restored.</p>' : ''}
    ${order.status === 'Completed' ? '<p class="muted">Completed orders are final and cannot be changed.</p>' : ''}
    <div class="modal-actions" id="order-actions">${actions}</div>`);

  document.getElementById('order-actions').addEventListener('click', e => {
    const btn = e.target.closest('[data-status]');
    if (btn) changeStatusWithConfirm(order.id, btn.dataset.status);
  });
}

/**
 * Ask for confirmation for final (irreversible) moves, then apply.
 * Disabling buttons while waiting stops a fast double-click from
 * sending the same action twice.
 */
async function changeStatusWithConfirm(orderId, newStatus) {
  if (newStatus === ORDER_STATUS.CANCELLED) {
    const ok = await confirmAction(
      `Order ${orderId} will be cancelled and all its items returned to stock. This cannot be undone.`,
      'Cancel order?', 'Yes, cancel order');
    if (!ok) return;
  } else if (newStatus === ORDER_STATUS.COMPLETED) {
    const ok = await confirmAction(
      `Order ${orderId} will be marked as Completed. Completed orders cannot be changed or cancelled.`,
      'Complete order?', 'Yes, complete');
    if (!ok) return;
  }

  try {
    const order = updateOrderStatus(orderId, newStatus);
    showToast(newStatus === ORDER_STATUS.CANCELLED
      ? `Order ${order.id} cancelled. Stock restored.`
      : `Order ${order.id} is now ${order.status}.`);
    renderOrders();
    renderDashboard();   // details can also be opened from the dashboard's "Recent Orders"
    // Refresh the details view if it's open
    if (!document.getElementById('modal').classList.contains('hidden')) openOrderDetails(orderId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

function initOrders() {
  document.getElementById('order-search').addEventListener('input', e => {
    orderState.search = e.target.value;
    renderOrders();
  });

  document.getElementById('order-status-filter').addEventListener('change', e => {
    orderState.status = e.target.value;
    renderOrders();
  });

  document.getElementById('new-order-btn').addEventListener('click', openNewOrderForm);

  document.getElementById('orders-tbody').addEventListener('click', e => {
    const button = e.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const { action, id } = button.dataset;
    if (action === 'view') openOrderDetails(id);
    if (action === 'cancel') changeStatusWithConfirm(id, ORDER_STATUS.CANCELLED);
  });
}
