// utils.js — small helpers shared by every module.

/**
 * Create a unique ID like "prd_lq2x8k3_a9f2".
 * Date.now() gives milliseconds (unique over time) and the random part
 * avoids collisions when two IDs are created in the same millisecond.
 */
function generateId(prefix) {
  const time = Date.now().toString(36);                 // base-36 = shorter
  const random = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${time}${random}`;
}

/** 1234.5 → "$1,234.50" */
function formatCurrency(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

/** ISO date string → "Dec 5, 2026, 1:30 AM" */
function formatDate(isoString) {
  return new Date(isoString).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

/**
 * SECURITY: we build HTML with template strings + innerHTML.
 * If a user types "<img src=x onerror=alert(1)>" as a product name,
 * it would run as code (an XSS attack). escapeHtml turns < > & " ' into
 * safe text, so ALWAYS wrap user-entered values with it before innerHTML.
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** HTML for an empty state, e.g. emptyStateHtml('📦', 'No products yet') */
function emptyStateHtml(icon, message) {
  return `<span class="empty-icon">${icon}</span><p>${escapeHtml(message)}</p>`;
}

/* ---------------- Toast messages (success / error / info) ---------------- */

/**
 * Show a message in the corner that disappears after 3 seconds.
 * type: 'success' | 'error' | 'info'
 */
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;        // textContent (not innerHTML) = safe from XSS
  toast.setAttribute('role', 'status');
  container.appendChild(toast);

  setTimeout(() => toast.remove(), 3000);
}

/* ---------------- Generic modal (forms, details) ---------------- */

function openModal(title, bodyHtml) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal').classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

/* ---------------- Confirmation dialog ---------------- */

/**
 * Ask the user to confirm a destructive action.
 * Returns a Promise, so callers can write:
 *
 *   if (await confirmAction('Delete this product?')) { ...delete... }
 *
 * The Promise resolves to true (Yes) or false (No / closed).
 */
function confirmAction(message, title = 'Are you sure?', okLabel = 'Yes, continue') {
  return new Promise(resolve => {
    const modal = document.getElementById('confirm-modal');
    const okBtn = document.getElementById('confirm-ok');
    const cancelBtn = document.getElementById('confirm-cancel');

    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    okBtn.textContent = okLabel;
    modal.classList.remove('hidden');

    // Clean up listeners after answering, otherwise old listeners
    // would pile up and fire again the next time the dialog opens.
    function finish(answer) {
      modal.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(answer);
    }
    function onOk() { finish(true); }
    function onCancel() { finish(false); }

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}

/* ---------------- Form helpers ---------------- */

/** Show an error message under a form field and mark the input red. */
function setFieldError(fieldId, message) {
  const input = document.getElementById(fieldId);
  const errorEl = document.getElementById(`${fieldId}-error`);
  if (input) input.classList.toggle('invalid', Boolean(message));
  if (errorEl) errorEl.textContent = message || '';
}

/** Clear all field errors inside a form. */
function clearFormErrors(form) {
  form.querySelectorAll('.form-error').forEach(el => (el.textContent = ''));
  form.querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
}
