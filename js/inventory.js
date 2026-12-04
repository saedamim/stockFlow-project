// inventory.js — stock levels, adjustments, thresholds and history.
// (The full Inventory page is built in Part 3.)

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
