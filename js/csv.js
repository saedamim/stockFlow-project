// csv.js — Bonus features: export products/orders to CSV, import products from CSV.

/* =========================================================
   WRITING CSV
   ========================================================= */

/**
 * Make one value safe for a CSV cell.
 *  - Values containing a comma, quote or newline must be wrapped in quotes,
 *    and quotes inside are doubled:  He said "hi"  →  "He said ""hi"""
 *  - SECURITY (CSV/formula injection): Excel runs a cell starting with
 *    = + - @ as a formula. A product named =HYPERLINK(...) could be dangerous
 *    when the report is opened, so we put a ' in front of such text.
 */
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** columns = [{ header: 'Name', value: row => row.name }, ...] */
function toCsv(rows, columns) {
  const header = columns.map(c => csvCell(c.header)).join(',');
  const lines = rows.map(row => columns.map(c => csvCell(c.value(row))).join(','));
  return [header, ...lines].join('\r\n');   // \r\n is the CSV standard line ending
}

/**
 * Download text as a file, without a server:
 * Blob (file in memory) → temporary URL → invisible <a download> → click.
 * The ﻿ "BOM" at the start tells Excel the file is UTF-8.
 */
function downloadFile(filename, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);   // free the memory
}

function todayStamp() {
  return new Date().toISOString().slice(0, 10);   // "2026-12-05"
}

function exportProductsCsv() {
  const products = getProducts().sort((a, b) => a.name.localeCompare(b.name));
  if (products.length === 0) return showToast('There are no products to export.', 'error');

  const csv = toCsv(products, [
    { header: 'name', value: p => p.name },
    { header: 'sku', value: p => p.sku },
    { header: 'category', value: p => p.category },
    { header: 'price', value: p => p.price.toFixed(2) },
    { header: 'stock', value: p => p.stock },
    { header: 'lowStockThreshold', value: p => p.lowStockThreshold },
    { header: 'status', value: p => getStockStatus(p).label },
  ]);
  downloadFile(`stockflow-products-${todayStamp()}.csv`, csv);
  showToast(`Exported ${products.length} products.`);
}

function exportOrdersCsv() {
  // Export what the user is looking at: the current search + status filter
  const orders = getFilteredOrders();
  if (orders.length === 0) return showToast('There are no orders to export.', 'error');

  const csv = toCsv(orders, [
    { header: 'orderId', value: o => o.id },
    { header: 'date', value: o => o.createdAt },
    { header: 'customer', value: o => o.customerName },
    { header: 'email', value: o => o.customerEmail },
    { header: 'status', value: o => o.status },
    { header: 'items', value: o => o.items.map(i => `${i.name} x${i.quantity}`).join('; ') },
    { header: 'units', value: o => o.items.reduce((sum, i) => sum + i.quantity, 0) },
    { header: 'total', value: o => o.total.toFixed(2) },
  ]);
  downloadFile(`stockflow-orders-${todayStamp()}.csv`, csv);
  showToast(`Exported ${orders.length} orders.`);
}

/* =========================================================
   READING CSV
   ========================================================= */

/**
 * Parse CSV text into an array of rows (each row = array of strings).
 * A simple split(',') is NOT enough: "Mug, large" in quotes is ONE cell.
 * So we walk character by character and track whether we're inside quotes.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  text = text.replace(/^﻿/, '');   // remove BOM if present

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }   // "" = a literal quote
      else if (char === '"') inQuotes = false;                         // closing quote
      else cell += char;                                               // commas/newlines are just text here
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell); cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;   // treat \r\n as one line break
      row.push(cell); rows.push(row);
      row = []; cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }   // last line without newline

  // Drop completely empty lines
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

const IMPORT_REQUIRED = ['name', 'sku', 'category', 'price', 'stock'];
const IMPORT_DEFAULT_THRESHOLD = 10;
const MAX_IMPORT_BYTES = 1024 * 1024;   // 1 MB

/**
 * Check every CSV row with the SAME validateProduct() used by the form.
 * Returns { valid: [productData...], errors: ['Row 3: ...', ...] }.
 * Nothing is saved here.
 */
function validateImportRows(rows) {
  if (rows.length < 2) return { valid: [], errors: ['The file has no product rows.'] };

  // Find columns by header NAME (case-insensitive), so column order doesn't matter
  const headers = rows[0].map(h => h.trim().toLowerCase());
  const missing = IMPORT_REQUIRED.filter(h => !headers.includes(h));
  if (missing.length) {
    return { valid: [], errors: [`Missing column(s): ${missing.join(', ')}. Required: ${IMPORT_REQUIRED.join(', ')}.`] };
  }
  const col = name => headers.indexOf(name.toLowerCase());
  const get = (row, name) => (col(name) === -1 ? '' : (row[col(name)] || '').trim());

  const valid = [];
  const errors = [];
  const skusInFile = new Set();

  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;   // +1 for the header, +1 because people count from 1
    const thresholdText = get(row, 'lowStockThreshold');
    const data = {
      name: get(row, 'name'),
      sku: get(row, 'sku').toUpperCase(),
      category: get(row, 'category'),
      price: toNumber(get(row, 'price')),
      stock: toNumber(get(row, 'stock')),
      lowStockThreshold: thresholdText === '' ? IMPORT_DEFAULT_THRESHOLD : toNumber(thresholdText),
    };

    // Reuse the form's validation, so the rules are identical everywhere
    const fieldErrors = Object.values(validateProduct(data));
    if (data.sku && skusInFile.has(data.sku)) fieldErrors.push(`SKU ${data.sku} appears more than once in the file.`);

    if (fieldErrors.length) {
      errors.push(`Row ${rowNumber}${data.name ? ` (${data.name})` : ''}: ${fieldErrors.join(' ')}`);
    } else {
      valid.push(data);
    }
    if (data.sku) skusInFile.add(data.sku);
  });

  return { valid, errors };
}

/** Save the validated products in ONE write, with history and one activity entry. */
function importProducts(productsData) {
  const products = getProducts();
  const now = new Date().toISOString();

  for (const data of productsData) {
    const product = { id: generateId('prd'), ...data, createdAt: now, updatedAt: now };
    products.push(product);
    if (product.stock > 0) {
      recordStockAdjustment({
        product, type: 'initial', quantity: product.stock,
        previousStock: 0, newStock: product.stock, reason: 'Imported from CSV',
      });
    }
  }
  saveData(KEYS.products, products);

  const units = productsData.reduce((sum, p) => sum + p.stock, 0);
  logActivity(ACTIVITY_TYPES.PRODUCT_IMPORTED, `Imported ${productsData.length} product(s) from CSV (${units} units)`);
}

/** Show a preview: how many rows are valid, which rows have errors, then confirm. */
function showImportPreview(fileName, { valid, errors }) {
  const MAX_SHOWN = 10;
  const errorList = errors.slice(0, MAX_SHOWN).map(e => `<li>${escapeHtml(e)}</li>`).join('');
  const more = errors.length > MAX_SHOWN ? `<li>…and ${errors.length - MAX_SHOWN} more</li>` : '';

  openModal('Import Products', `
    <p class="muted" style="margin-bottom:14px">File: <strong>${escapeHtml(fileName)}</strong></p>
    <div class="import-summary">
      <div class="badge badge-success">${valid.length} ready to import</div>
      ${errors.length ? `<div class="badge badge-danger">${errors.length} row(s) with errors (will be skipped)</div>` : ''}
    </div>
    ${errors.length ? `<ul class="import-errors">${errorList}${more}</ul>` : ''}
    <p class="muted">Required columns: name, sku, category, price, stock. Optional: lowStockThreshold (default ${IMPORT_DEFAULT_THRESHOLD}).</p>
    <div class="modal-actions">
      <button class="btn btn-ghost" id="import-cancel">Cancel</button>
      <button class="btn btn-primary" id="import-confirm" ${valid.length ? '' : 'disabled'}>
        Import ${valid.length} product(s)
      </button>
    </div>`);

  document.getElementById('import-cancel').addEventListener('click', closeModal);
  document.getElementById('import-confirm').addEventListener('click', () => {
    importProducts(valid);
    closeModal();
    renderProducts();
    showToast(`Imported ${valid.length} product(s).`);
  });
}

async function handleImportFile(event) {
  const input = event.target;
  const file = input.files[0];
  input.value = '';   // reset, so choosing the same file again still triggers "change"
  if (!file) return;

  if (!file.name.toLowerCase().endsWith('.csv')) return showToast('Please choose a .csv file.', 'error');
  if (file.size > MAX_IMPORT_BYTES) return showToast('File is too large (max 1 MB).', 'error');

  try {
    const text = await file.text();   // read the file's contents (async)
    showImportPreview(file.name, validateImportRows(parseCsv(text)));
  } catch (err) {
    console.error(err);
    showToast('Could not read this file.', 'error');
  }
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

function initCsv() {
  document.getElementById('export-products-btn').addEventListener('click', exportProductsCsv);
  document.getElementById('export-orders-btn').addEventListener('click', exportOrdersCsv);
  // The real <input type="file"> is hidden; our styled button "clicks" it
  document.getElementById('import-csv-btn').addEventListener('click', () => {
    document.getElementById('import-csv-input').click();
  });
  document.getElementById('import-csv-input').addEventListener('change', handleImportFile);
}
