# AI Usage – StockFlow

**Tool used:** Claude (Anthropic), through the Claude Code extension in VS Code.

## My approach

I used AI as a coding assistant, while keeping control of the plan, the review and the testing myself:

- **Planning:** I had a fixed deadline, so I split the task into small parts (setup → layout → products → inventory → orders → dashboard → bonus features → deployment → documentation) and finished them one at a time.
- **Understanding before accepting:** for every part, I asked for an explanation of *why* the code was written that way, and asked follow-up questions until I could explain it myself.
- **Testing:** I checked every part in the browser against the assignment's requirements before moving on (stock limits, cancelling twice, status rules, validation, mobile view).
- **UI decisions:** I reviewed the design and asked for changes where I didn't like the result (for example, the dropdowns and inputs).
- **Version control:** I committed and pushed each finished part myself, so the Git history shows the step-by-step progress.

---

## 1. Prompts used

These are the main prompts, summarized in English (the originals were partly written in Bengali).

| # | Prompt | Purpose |
|---|---|---|
| 1 | "Explain this assignment and suggest a step-by-step plan to complete it." | Understand the scope before writing any code |
| 2 | "Split the work into parts that I can finish by the deadline, and explain the code of each part, because I will need to explain it in the interview." | A time-boxed plan, and learning the code while building it |
| 3 | "Build the order module. Creating an order must reduce stock, an order must be rejected without enough stock, and cancelling must restore stock only once." | Implement the core business rules |
| 4 | "The dropdown design looks outdated. Make it more modern and a bit brighter." | UI improvement based on my own review |
| 5 | "Add CSV import and export, and explain how the CSV parsing works." | Bonus features |
| 6 | "Why are these screenshots and the sample product data included?" | Understanding project decisions before accepting them |

---

## 2. Examples of AI-generated code I used

### a) Two-phase order creation (`js/orders.js`)
```js
// PHASE 1 – VALIDATE everything. Nothing is changed yet.
for (const line of lines) {
  const product = products.find(p => p.id === line.productId);
  if (!product) throw new Error('A product in this order no longer exists.');
  if (product.stock < line.quantity) {
    throw new Error(`Insufficient stock for "${product.name}": requested ${line.quantity}, only ${product.stock} available.`);
  }
}
// PHASE 2 – APPLY: only reached if every item passed
```
**Why I kept it:** if stock were reduced inside the checking loop, a failure on the 2nd item would leave the 1st item's stock already reduced. Validating first makes an order all-or-nothing.

### b) Order status state machine (`js/orders.js`)
```js
const ALLOWED_TRANSITIONS = {
  Pending:    ['Processing', 'Completed', 'Cancelled'],
  Processing: ['Completed', 'Cancelled'],
  Completed:  [],
  Cancelled:  [],
};
```
**Why I kept it:** one object enforces "Completed cannot go back to Pending". Adding a new status later means changing data, not rewriting if/else logic.

### c) Double-cancel protection (`js/orders.js`)
```js
if (order.status === ORDER_STATUS.CANCELLED || order.stockRestored) {
  throw new Error(`Order ${order.id} is already cancelled. Stock was not restored again.`);
}
```

### d) XSS protection (`js/utils.js`)
```js
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
```
Every user-entered value goes through this before it is put into `innerHTML`.

---

## 3. Modifications made to AI-generated code

| What changed | Why |
|---|---|
| **Dropdown and input design** rebuilt after my review: custom arrow, brighter background, focus glow | The first version used the browser's default look, which looked outdated |
| **Price validation** changed from an exact comparison to a tolerance check | The original rejected valid prices like 19.99 (see section 5) |
| **Escape key handling** changed to close only the top dialog | The original closed the form behind the confirm dialog and left the dialog stuck |
| **Cross-tab sync** added (`storage` event listener) | With the app open in two tabs, one tab could show outdated stock |
| **Dashboard grid** changed to `minmax(min(300px, 100%), 1fr)` | Panels overflowed on 320px-wide phones |
| **Order popup table** CSS selector changed to `.table.order-items-table` | The Subtotal column was cut off (see section 5) |
| **"Review inventory" alert button** changed to show all products | The "low" filter hid out-of-stock products, which are the most urgent ones |
| **New-order draft** now drops products deleted in another tab | Prevented a crash when rendering the draft |

---

## 4. How the code was tested

1. **Manual testing after every part**, against the assignment's rules: ordering more than the available stock, cancelling the same order twice, trying Completed → Pending, decreasing stock below zero, invalid form input, and the phone/tablet layout in Chrome DevTools.
2. **Automated business-logic tests in Node.** The logic functions don't touch the DOM, so they can be tested directly: Products 13, Inventory 17, Orders 28, Dashboard 11, CSV 14 checks.
3. **End-to-end UI test with jsdom** (76 checks). It fills in forms, clicks buttons and confirms dialogs on the real `index.html`. It also checks that a product named `<img src=x onerror=alert(1)>` is shown as plain text, and that corrupted LocalStorage data doesn't crash the app.
4. **Responsive screenshots** at 1440px, 820px, 390px and 320px, which revealed two layout bugs.
5. **A final check on the live GitHub Pages site.**

The test scripts were kept outside the project, because the submission should only contain the plain HTML/CSS/JS app.

---

## 5. Incorrect AI suggestions and how they were handled

### Example 1: price validation rejected valid prices
The first version checked "at most 2 decimal places" like this:
```js
} else if (Math.round(data.price * 100) !== data.price * 100) {
```
**Problem:** in JavaScript, `19.99 * 100` is `1998.9999999999998`, not `1999`, so a valid price of **$19.99 was rejected**.
**Fix:** compare with a small tolerance:
```js
} else if (Math.abs(data.price * 100 - Math.round(data.price * 100)) > 1e-6) {
```
**Lesson:** never compare floating-point results with `===`.

### Example 2: a "fix" that made a layout bug worse
In the order details popup, the **Subtotal** column was cut off. The first suggested fix forced columns to shrink with `width: 1%`, and after re-checking, the column **disappeared completely**.
**Real cause:** CSS specificity. `.table { min-width: 640px }` and `.order-items-table { min-width: 0 }` have the same specificity, and `.table` came later in the file, so it won.
**Fix:** remove the workaround and use a more specific selector, `.table.order-items-table { min-width: 0; }`.
**Lesson:** a quick workaround can hide the real cause, so re-check after every fix.

### Example 3: the Escape key left a dialog stuck
The first Escape handler always closed the main modal. With the "Cancel order?" confirmation open on top of the order details, Escape closed the **details behind it** and left the confirmation on screen. It now closes only the top dialog, which counts as answering "No".

---

## What I learned
- Keeping business rules in functions that throw errors, separate from the UI code that displays them, makes the rules easier to test and harder to bypass.
- Validation must happen **before** any data is changed.
- User input must be escaped before it is used in HTML or exported to CSV.
- AI-generated code can look correct and still be wrong, so every part has to be reviewed and tested before it is accepted.
