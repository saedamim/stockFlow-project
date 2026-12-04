// activity.js — records important actions and shows them in the Activity Log.

// All activity types in one place. Their prefix (PRODUCT / INVENTORY / ORDER)
// is what the filter dropdown uses.
const ACTIVITY_TYPES = {
  PRODUCT_CREATED: 'PRODUCT_CREATED',
  PRODUCT_UPDATED: 'PRODUCT_UPDATED',
  PRODUCT_DELETED: 'PRODUCT_DELETED',
  PRODUCT_IMPORTED: 'PRODUCT_IMPORTED',
  INVENTORY_ADJUSTED: 'INVENTORY_ADJUSTED',
  INVENTORY_THRESHOLD: 'INVENTORY_THRESHOLD',
  ORDER_CREATED: 'ORDER_CREATED',
  ORDER_STATUS: 'ORDER_STATUS',
  ORDER_CANCELLED: 'ORDER_CANCELLED',
};

const ACTIVITY_ICONS = {
  PRODUCT: '🏷️',
  INVENTORY: '📦',
  ORDER: '🧾',
};

// Keep the log from growing forever and filling LocalStorage
const MAX_ACTIVITIES = 500;

/**
 * Add an entry to the activity log.
 * Every entry has a description and a timestamp (a requirement).
 * unshift() adds to the FRONT, so the newest entry is always first.
 */
function logActivity(type, description) {
  const activities = loadData(KEYS.activities);
  activities.unshift({
    id: generateId('act'),
    type,
    description,
    timestamp: new Date().toISOString(),
  });
  saveData(KEYS.activities, activities.slice(0, MAX_ACTIVITIES));
}

/** Draw the Activity Log page, applying the category filter. */
function renderActivityLog() {
  const filter = document.getElementById('activity-filter').value;   // 'all' | 'PRODUCT' | ...
  const list = document.getElementById('activity-list');
  const empty = document.getElementById('activity-empty');

  const activities = loadData(KEYS.activities)
    .filter(a => filter === 'all' || a.type.startsWith(filter));

  if (activities.length === 0) {
    list.innerHTML = '';
    empty.innerHTML = emptyStateHtml('🕒', 'No activity recorded yet.');
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = activities.map(a => {
    const category = a.type.split('_')[0];          // "ORDER_CREATED" → "ORDER"
    return `
      <li class="activity-item">
        <span class="activity-icon">${ACTIVITY_ICONS[category] || '•'}</span>
        <div>
          <div class="activity-desc">${escapeHtml(a.description)}</div>
          <div class="muted">${formatDate(a.timestamp)}</div>
        </div>
      </li>`;
  }).join('');
}

function initActivityLog() {
  document.getElementById('activity-filter').addEventListener('change', renderActivityLog);
}
