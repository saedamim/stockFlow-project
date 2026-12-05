# 📦 StockFlow – Smart Inventory & Order Management System

An internal admin dashboard for a fictional e-commerce business. You can manage products, track inventory, process customer orders with stock rules enforced, and see live business analytics.

Built with **HTML5, CSS3 and Vanilla JavaScript (ES6+)**. There are no frameworks, no build step and no backend. All data is saved in the browser's **LocalStorage**.

🔗 **Live demo:** https://saedamim.github.io/stockFlow-project/
📁 **Repository:** https://github.com/saedamim/stockFlow-project

![Dashboard](screenshots/01-dashboard.png)

---

## Table of contents
- [Features](#features)
- [Business rules](#business-rules)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Data model](#data-model)
- [Design decisions](#design-decisions)
- [Testing](#testing)
- [Screenshots](#screenshots)
- [Known limitations](#known-limitations)

---

## Features

### A. Dashboard
- Total products, total orders, total revenue and low-stock count. **All are calculated live** from the current data each time the page opens.
- Recent orders (latest 5, click one to open it), top-selling products (with bars) and a low-stock list
- **Smart low-stock alert** banner that only appears when something needs attention *(bonus)*

### B. Product management
- Add, edit and delete products (deleting asks for confirmation)
- Search by name or SKU, filter by category, sort by price or stock
- Validation: required name, **unique SKU** (letters/numbers/dashes, stored in uppercase), price > 0 with at most 2 decimals, whole-number stock and threshold ≥ 0
- A product that is part of an open (Pending/Processing) order cannot be deleted
- **CSV import** with a preview and row-by-row error report, plus **CSV export** *(bonus)*

### C. Inventory management
- Current stock with *In stock / Low stock / Out of stock* status, sorted by urgency (out of stock first)
- Summary cards that also act as quick filters
- Increase or decrease stock with a required reason and a live "new stock" preview
- Configure each product's low-stock threshold
- Full **stock adjustment history** (initial stock, manual changes, orders, cancellations)
- **Stock can never become negative**

### D. Order management
- Create orders with multiple products, a live total, and out-of-stock products disabled
- Order details: items, customer, total and a status timeline
- Search by order ID or customer, filter by status
- Status updates: Pending → Processing → Completed, and cancellation
- **CSV export** of the currently filtered orders *(bonus)*

### E. Activity log
- Records product create/update/delete/import, stock adjustments, threshold changes, order creation, status changes and cancellations
- Every entry has a description and a timestamp, newest first, filterable by category

### F. UI / UX
- Responsive layout for desktop, tablet (slide-in sidebar) and mobile (stacked layout, scrollable tables)
- Loading spinner, empty states for every list, success and error toast messages
- Confirmation dialogs before destructive actions (delete product, cancel order, complete order)
- **Dark mode** that remembers your choice and follows the OS setting by default *(bonus)*
- Keyboard: `Esc` closes dialogs

---

## Business rules

All rules are enforced in the business-logic functions themselves, not only by hiding buttons in the UI.

| Rule | How it is enforced |
|---|---|
| Creating an order reduces stock | `createOrder()` reduces stock for each item and records an `order` adjustment |
| No order without enough stock | `createOrder()` **validates every item first, then applies changes**, so an order is all-or-nothing. Duplicate lines for the same product are merged before the check |
| Cancelling restores stock | `cancelOrder()` adds each item's quantity back and records a `cancel` adjustment |
| Cancelling twice doesn't restore twice | Checks `status === 'Cancelled'` **and** a `stockRestored` flag; the Cancel button is also disabled |
| Completed can't go back to Pending | A state machine (`ALLOWED_TRANSITIONS`) where *Completed* and *Cancelled* are final |
| Stock never negative | `adjustStock()` checks the result **before** saving; the UI also shows a warning while you type |

```js
const ALLOWED_TRANSITIONS = {
  Pending:    ['Processing', 'Completed', 'Cancelled'],
  Processing: ['Completed', 'Cancelled'],
  Completed:  [],   // final
  Cancelled:  [],   // final
};
```

**Revenue** = the sum of all orders **except cancelled** ones. Completed-only revenue is shown underneath.
**Top-selling** = units sold across non-cancelled orders.

---

## Getting started

No installation or build step is needed.

### Option 1: open the file
```bash
git clone https://github.com/saedamim/stockFlow-project.git
cd stockFlow-project
open index.html          # macOS (Windows: start index.html, Linux: xdg-open index.html)
```

### Option 2: use a local server (optional)
Use the VS Code **Live Server** extension (right-click `index.html` → *Open with Live Server*), or any static file server.

### First run
The app adds **8 sample products** the first time it runs, so every feature can be tried right away. Some of them are deliberately low or out of stock. To try CSV import, use [`sample-products.csv`](sample-products.csv).

To reset all data, open the browser console and run:
```js
localStorage.clear(); location.reload();
```

### Deployment
The site is hosted on **GitHub Pages** from the `main` branch, root folder. It's a static site, so no configuration is needed.

---

## Project structure

```
stockFlow-project/
├── index.html            # Single page: all sections, modals, toast container
├── css/
│   └── style.css         # CSS variables (light/dark), layout, components, responsive rules
├── js/                   # Loaded in this order; each file uses the ones above it
│   ├── storage.js        # The only file that touches LocalStorage + sample data
│   ├── utils.js          # IDs, formatting, escapeHtml, toast, modal, confirm dialog
│   ├── activity.js       # logActivity() + Activity Log page
│   ├── products.js       # Product CRUD, validation, search/filter/sort, stock status rule
│   ├── inventory.js      # adjustStock(), thresholds, adjustment history
│   ├── orders.js         # createOrder(), updateOrderStatus(), cancelOrder(), order UI
│   ├── dashboard.js      # computeDashboardStats() + dashboard panels
│   ├── csv.js            # CSV export/import (bonus)
│   └── app.js            # Startup, navigation, mobile menu, dark mode, cross-tab sync
├── screenshots/
├── sample-products.csv
├── README.md
└── AI_USAGE.md
```

Each feature file is split into **business logic** (pure functions that validate, change data and throw an `Error` when a rule is broken) and **UI code** (rendering and event listeners that catch those errors and show them as toasts). That keeps the rules easy to test and to read.

---

## Data model

Stored in LocalStorage under the keys `sf_products`, `sf_orders`, `sf_adjustments` and `sf_activities`.

```js
// Product
{ id, name, sku, category, price, stock, lowStockThreshold, createdAt, updatedAt }

// Order: items keep a SNAPSHOT of name/SKU/price at the time of the order
{ id: 'ORD-1001', customerName, customerEmail,
  items: [{ productId, name, sku, price, quantity, subtotal }],
  total, status, stockRestored, statusHistory: [{ status, timestamp }], createdAt, updatedAt }

// Stock adjustment
{ id, productId, productName, sku, type, quantity, previousStock, newStock, reason, timestamp }
// type: 'initial' | 'increase' | 'decrease' | 'order' | 'cancel'

// Activity
{ id, type, description, timestamp }
```

---

## Design decisions

- **Validate first, then apply.** An order with several items either fully succeeds or changes nothing.
- **Order price snapshot.** Changing a product's price later doesn't change past orders or revenue.
- **Stock is only changed through adjustments.** The product edit form can't change stock, so every stock change appears in the history.
- **One source of truth for stock status.** `getStockStatus()` is used by Products, Inventory and the Dashboard.
- **Security:**
  - All user text is escaped with `escapeHtml()` before it goes into `innerHTML`, which prevents XSS.
  - CSV export guards against **formula injection**: cells starting with `= + - @` are prefixed with `'`.
- **Robust storage.** Corrupted LocalStorage data shows an empty state instead of crashing, and a full storage quota shows an error toast.
- **Cross-tab sync.** The `storage` event re-renders the page when another tab changes the data.
- **Event delegation.** One listener per table handles all row buttons.

---

## Testing

Business rules were tested with Node scripts that load the real JS files, and the full UI was tested with **jsdom**, which clicks through the real `index.html`. Responsiveness was checked with headless Chrome screenshots at 1440px, 820px, 390px and 320px.

| Area | Automated checks |
|---|---|
| Products (validation, CRUD) | 13 |
| Inventory (negative stock, history, thresholds) | 17 |
| Orders (all 5 business rules) | 28 |
| Dashboard (revenue, top sellers, low stock) | 11 |
| CSV (escaping, parsing, import validation) | 14 |
| End-to-end UI (every module) | 76 |

### Manual test checklist
- [x] An order larger than the available stock is rejected, and stock stays unchanged
- [x] An order where only the 2nd item lacks stock changes nothing (all-or-nothing)
- [x] Creating an order reduces stock; cancelling restores it
- [x] Cancelling the same order twice doesn't restore stock twice
- [x] Completed → Pending/Processing is blocked; Completed orders can't be cancelled
- [x] Decreasing stock below 0 is blocked
- [x] Duplicate SKU, empty fields, negative or 3-decimal prices are rejected
- [x] A product name like `<img src=x onerror=alert(1)>` is shown as plain text
- [x] Data survives a page refresh
- [x] Every action appears in the Activity Log with a timestamp
- [x] Layout works at 320px, 375px, 820px and 1440px; tables scroll horizontally on phones

---

## Screenshots

| Dashboard | Dark mode |
|---|---|
| ![Dashboard](screenshots/01-dashboard.png) | ![Dark mode](screenshots/09-dashboard-dark.png) |

| Products | Inventory |
|---|---|
| ![Products](screenshots/02-products.png) | ![Inventory](screenshots/03-inventory.png) |

| Orders | Order details |
|---|---|
| ![Orders](screenshots/04-orders.png) | ![Order details](screenshots/05-order-details.png) |

| New order | Validation errors |
|---|---|
| ![New order](screenshots/06-new-order.png) | ![Validation](screenshots/07-validation-errors.png) |

| Activity log | Tablet |
|---|---|
| ![Activity log](screenshots/08-activity-log.png) | ![Tablet](screenshots/13-tablet-inventory.png) |

| Mobile | Mobile menu | Mobile orders |
|---|---|---|
| ![Mobile](screenshots/10-mobile-dashboard.png) | ![Menu](screenshots/11-mobile-menu.png) | ![Mobile orders](screenshots/12-mobile-orders.png) |

---

## Known limitations

- LocalStorage is **per browser and per device** (about 5 MB), so data isn't shared between users or computers. A real system would need a backend database.
- No login or user roles: this is a single-admin internal tool.
- All prices are in USD.
- The activity log keeps the latest 500 entries, and the history table shows the latest 100.

---

## AI usage

AI assistants were used during development. See **[AI_USAGE.md](AI_USAGE.md)** for prompts, code examples, modifications, testing and an incorrect AI suggestion that was caught and fixed.
