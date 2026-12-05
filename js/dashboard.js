// dashboard.js — every number here is CALCULATED from the current
// products and orders each time the dashboard opens. Nothing is stored
// or hard-coded, so the dashboard can never show stale numbers.

const RECENT_ORDERS_LIMIT = 5;
const TOP_PRODUCTS_LIMIT = 5;

/**
 * Pure calculation: takes data in, returns numbers out, never touches the page.
 * That makes it easy to test and to explain.
 *
 * Revenue decision: count every order EXCEPT cancelled ones.
 * A cancelled order's stock went back, so its money isn't earned.
 * Pending/Processing orders are included because the sale was made.
 * We also report "completed revenue" separately for a stricter view.
 */
function computeDashboardStats(products, orders) {
  const activeOrders = orders.filter(o => o.status !== ORDER_STATUS.CANCELLED);
  const completedOrders = orders.filter(o => o.status === ORDER_STATUS.COMPLETED);

  const sumTotals = list => roundMoney(list.reduce((sum, o) => sum + o.total, 0));

  // "Low stock" on the dashboard includes out-of-stock products (stock <= threshold)
  const lowStock = products.filter(p => getStockStatus(p).key !== 'in');
  const outOfStock = products.filter(p => getStockStatus(p).key === 'out');

  // Count orders per status: { Pending: 2, Completed: 5, ... }
  const statusCounts = orders.reduce((counts, o) => {
    counts[o.status] = (counts[o.status] || 0) + 1;
    return counts;
  }, {});

  return {
    totalProducts: products.length,
    totalUnits: products.reduce((sum, p) => sum + p.stock, 0),
    totalOrders: orders.length,
    statusCounts,
    revenue: sumTotals(activeOrders),
    completedRevenue: sumTotals(completedOrders),
    lowStock,
    outOfStock,
    recentOrders: [...orders]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, RECENT_ORDERS_LIMIT),
    topProducts: computeTopSellers(activeOrders),
  };
}

/**
 * Top-selling products = total units sold across non-cancelled orders.
 * We group by productId using an object as a "counter" map.
 * The name comes from the order snapshot, so deleted products still show.
 */
function computeTopSellers(orders) {
  const totals = {};
  for (const order of orders) {
    for (const item of order.items) {
      if (!totals[item.productId]) {
        totals[item.productId] = { name: item.name, sku: item.sku, units: 0, revenue: 0 };
      }
      totals[item.productId].units += item.quantity;
      totals[item.productId].revenue += item.subtotal;
    }
  }
  return Object.values(totals)
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue)   // tie → higher revenue first
    .slice(0, TOP_PRODUCTS_LIMIT);
}

/* =========================================================
   RENDERING
   ========================================================= */

function renderDashboard() {
  const stats = computeDashboardStats(getProducts(), getOrders());

  // --- Stat cards ---
  setText('stat-products', stats.totalProducts);
  setText('stat-products-sub', `${stats.totalUnits.toLocaleString()} units in stock`);

  setText('stat-orders', stats.totalOrders);
  const pending = (stats.statusCounts.Pending || 0) + (stats.statusCounts.Processing || 0);
  setText('stat-orders-sub', `${pending} open · ${stats.statusCounts.Completed || 0} completed`);

  setText('stat-revenue', formatCurrency(stats.revenue));
  setText('stat-revenue-sub', `Excl. cancelled · ${formatCurrency(stats.completedRevenue)} completed`);

  setText('stat-lowstock', stats.lowStock.length);
  setText('stat-lowstock-sub', `${stats.outOfStock.length} out of stock`);

  renderLowStockAlert(stats);
  renderRecentOrders(stats.recentOrders);
  renderTopProducts(stats.topProducts);
  renderLowStockList(stats.lowStock);
}

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

/** Smart low-stock alert (bonus): a banner that only appears when action is needed. */
function renderLowStockAlert(stats) {
  const alert = document.getElementById('low-stock-alert');
  const lowOnly = stats.lowStock.length - stats.outOfStock.length;

  if (stats.lowStock.length === 0) {
    alert.classList.add('hidden');
    return;
  }

  const parts = [];
  if (stats.outOfStock.length) parts.push(`${stats.outOfStock.length} out of stock`);
  if (lowOnly) parts.push(`${lowOnly} running low`);

  alert.innerHTML = `
    ⚠️ <strong>Stock alert:</strong> ${parts.join(' and ')}.
    <button class="btn btn-sm btn-ghost alert-action" data-goto="inventory-low">Review inventory →</button>`;
  alert.classList.remove('hidden');
}

function renderRecentOrders(orders) {
  const el = document.getElementById('recent-orders');
  if (orders.length === 0) {
    el.innerHTML = `<div class="empty-state">${emptyStateHtml('🧾', 'No orders yet.')}</div>`;
    return;
  }
  el.innerHTML = orders.map(o => `
    <div class="list-row clickable" data-order-id="${o.id}" title="View order">
      <div>
        <strong>${o.id}</strong> · ${escapeHtml(o.customerName)}
        <div class="muted">${formatDate(o.createdAt)}</div>
      </div>
      <div style="text-align:right">
        <div>${formatCurrency(o.total)}</div>
        ${statusBadgeHtml(o.status)}
      </div>
    </div>`).join('');
}

function renderTopProducts(top) {
  const el = document.getElementById('top-products');
  if (top.length === 0) {
    el.innerHTML = `<div class="empty-state">${emptyStateHtml('🏆', 'No sales yet.')}</div>`;
    return;
  }
  const maxUnits = top[0].units;   // list is sorted, so the first one is the biggest
  el.innerHTML = top.map((p, i) => `
    <div class="list-row">
      <div style="flex:1">
        <strong>${i + 1}. ${escapeHtml(p.name)}</strong>
        <div class="bar"><span style="width:${(p.units / maxUnits) * 100}%"></span></div>
      </div>
      <div style="text-align:right">
        <div>${p.units} sold</div>
        <div class="muted">${formatCurrency(roundMoney(p.revenue))}</div>
      </div>
    </div>`).join('');
}

function renderLowStockList(products) {
  const el = document.getElementById('low-stock-list');
  if (products.length === 0) {
    el.innerHTML = `<div class="empty-state">${emptyStateHtml('✅', 'All products are well stocked.')}</div>`;
    return;
  }
  el.innerHTML = [...products]
    .sort((a, b) => a.stock - b.stock)
    .map(p => `
      <div class="list-row">
        <div>
          <strong>${escapeHtml(p.name)}</strong>
          <div class="muted">${escapeHtml(p.sku)} · threshold ${p.lowStockThreshold}</div>
        </div>
        <div style="text-align:right">
          <div><strong>${p.stock}</strong> left</div>
          ${stockBadgeHtml(p)}
        </div>
      </div>`).join('');
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

function initDashboard() {
  // Click a recent order → open its details
  document.getElementById('recent-orders').addEventListener('click', e => {
    const row = e.target.closest('[data-order-id]');
    if (row) openOrderDetails(row.dataset.orderId);
  });

  // Alert button → Inventory page. Its table already lists out-of-stock
  // and low-stock products first, so we just reset any old filter.
  document.getElementById('low-stock-alert').addEventListener('click', e => {
    if (!e.target.closest('[data-goto="inventory-low"]')) return;
    inventoryState.filter = 'all';
    document.getElementById('inventory-filter').value = 'all';
    showSection('inventory');
  });
}
