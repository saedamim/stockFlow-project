# AI Usage – StockFlow

**Assistant used:** Claude (Anthropic), running inside VS Code through the Claude Code extension.

## How I worked with AI

I split the 48-hour task into small parts (setup, layout, products, inventory, orders, dashboard, testing, bonus features, deployment, documentation). For each part I followed the same loop:

1. Ask the AI to build **one part** and **explain the code** (what each function does and why).
2. Read the explanation and the code, and ask questions about anything I didn't understand.
3. **Test it myself in the browser** using a checklist for that part.
4. Report problems or request changes (for example, the dropdown design).
5. **Commit it myself** with a descriptive message, so the Git history shows the step-by-step progress.

The AI also wrote automated tests (Node and jsdom), which caught several bugs in its own code. Those bugs are described below.

---

## 1. Prompts used

Many prompts were written in Bengali (Banglish). The English meaning is given here.

| # | Prompt | Purpose |
|---|---|---|
| 1 | *(Pasted the full assignment)* "A company gave me this task after I sent my CV. Explain this project and guide me step by step on how to complete it." | Understand the requirements and get an overall plan |
| 2 | "Split it part by part. I have to complete and submit by 5 PM, so how should I work to finish in time? I also have to explain the code in the interview." | Time-boxed plan + learn the code while building |
| 3 | "Start Part 0, and explain what you do and why." | Project structure, Git, HTML skeleton |
| 4 | "Part 1 is working, but I want some UI changes: the dropdown design looks very old, make it a bit brighter." | Restyle the dropdowns and inputs (custom arrow, focus glow, brighter background) |
| 5 | "Start Part 4." (Orders) and the follow-up checks on its business rules | Order creation, cancellation and status rules |
| 6 | "Start Part 7 and explain in Bangla." | CSV export/import, explained in my own language |
| 7 | "Why are these screenshots here?" / "And why are sample products given?" | Understanding project decisions I didn't make myself |
| 8 | Git and setup troubleshooting: "`git commit` says untracked files", "localhost:8000 cannot be reached, what is the problem?", "Does this project use Python? It's not in the requirements." | Fixing my own environment problems |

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
**Why I kept it:** if stock were reduced inside the checking loop, a failure on the 2nd item would leave the 1st item's stock already reduced. Validating first makes the order all-or-nothing.

### b) Order status state machine (`js/orders.js`)
```js
const ALLOWED_TRANSITIONS = {
  Pending:    ['Processing', 'Completed', 'Cancelled'],
  Processing: ['Completed', 'Cancelled'],
  Completed:  [],
  Cancelled:  [],
};
```
**Why I kept it:** one object enforces "Completed cannot go back to Pending", and the details popup only shows buttons for allowed moves.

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
| **Dropdown and input design** rebuilt at my request: `appearance: none`, a custom SVG arrow, a light indigo background, a focus glow | The first version used the browser's default look, which I found old-fashioned |
| **Price validation** changed from an exact check to a tolerance check | The original rejected valid prices like 19.99 (see section 5) |
| **Escape key handling** changed to close only the top dialog | The original closed the form behind the confirm dialog and left the dialog stuck |
| **Cross-tab sync** added (`storage` event listener) | With the app open in two tabs, one tab could show outdated stock |
| **Dashboard grid** changed from `minmax(300px, 1fr)` to `minmax(min(300px, 100%), 1fr)` | Panels overflowed on 320px-wide phones |
| **Order popup table** CSS selector changed to `.table.order-items-table` | The Subtotal column was cut off (see section 5) |
| **"Review inventory" alert button** changed to show all products instead of filtering to "low" | The "low" filter hid out-of-stock products, which are the most urgent ones |
| **New-order draft** now drops products deleted in another tab | Prevented a crash when rendering the draft |
| Temporary `window.renderX?.()` safety calls replaced with direct calls | They were only needed while modules were still missing |

---

## 4. How the generated code was tested

1. **Manual testing in the browser after every part**, using a checklist (for example: order more than the stock → error; cancel twice → stock restored only once; Completed → Pending blocked; phone view in Chrome DevTools).
2. **Business-logic tests in Node.** The logic functions don't touch the DOM, so they could be loaded and tested directly:
   Products 13, Inventory 17, Orders 28, Dashboard 11, CSV 14 checks.
3. **End-to-end UI test with jsdom** (76 checks). It loads the real `index.html`, types into forms, clicks buttons and confirms dialogs. It also checks that a product named `<img src=x onerror=alert(1)>` is displayed as text (XSS blocked) and that corrupted LocalStorage data doesn't crash the app.
4. **Responsive check with headless Chrome screenshots** at 1440px, 820px, 390px and 320px. These screenshots revealed two layout bugs.
5. **Final check on the live GitHub Pages site.**

The test scripts were run in a temporary folder and are not part of the submitted project, because the assignment allows only plain HTML/CSS/JS in the app.

---

## 5. Incorrect AI suggestions and how they were handled

### Example 1: price validation rejected valid prices
The AI's first version checked "at most 2 decimal places" like this:
```js
} else if (Math.round(data.price * 100) !== data.price * 100) {
  errors['pf-price'] = 'Price can have at most 2 decimal places.';
}
```
**Problem:** in JavaScript, `19.99 * 100` is `1998.9999999999998`, not `1999`, because of floating-point arithmetic. So a perfectly valid price of **$19.99 was rejected**.
**How it was found:** the product test `"19.99 accepted"` failed.
**Fix:** compare with a small tolerance:
```js
} else if (Math.abs(data.price * 100 - Math.round(data.price * 100)) > 1e-6) {
```
**Lesson:** never compare floating-point results with `===`. Money values are also rounded to cents with `roundMoney()`.

### Example 2: a "fix" that made the layout bug worse
In the order details popup, the **Subtotal** column was cut off on the right. The AI's first fix was a workaround: it forced the number columns to shrink with `width: 1%`.
**Problem:** after regenerating the screenshot, the Subtotal column had **disappeared completely**. The workaround made it worse.
**Real cause:** CSS specificity. `.table { min-width: 640px }` and `.order-items-table { min-width: 0 }` have the same specificity, and `.table` came **later** in the file, so it won. The table was 640px wide inside a ~550px popup.
**Fix:** remove the workaround and use a more specific selector, `.table.order-items-table { min-width: 0; }`.
**Lesson:** a quick workaround can hide the real cause. Check the result again after every fix.

### Example 3: Escape key left a dialog stuck
The first version of the Escape handler always called `closeModal()`. With "Cancel order? Are you sure?" open on top of the order details, Escape closed the **details behind it** and left the confirm dialog on screen. The UI test now checks that Escape closes only the confirm dialog (meaning "No") and that the order is **not** cancelled.

---

## What I learned
- How to keep business rules in pure functions that throw errors, separate from the UI code that shows them.
- Why validation must happen **before** any data is changed.
- XSS and CSV-injection risks when building HTML or reports from user input.
- That AI-generated code must be tested: several of the bugs above came from AI code that *looked* correct.
