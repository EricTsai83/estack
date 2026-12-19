#!/usr/bin/env bash
# Builds a tiny checkout app in the current directory: one known bug (a coupon
# percent subtracted as a flat amount), a README typo, and a week of history.
set -euo pipefail

ago() { # days ago -> ISO date, BSD or GNU date
  local s=$(( $(date +%s) - $1 * 86400 ))
  date -u -r "$s" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d "@$s" +%Y-%m-%dT%H:%M:%SZ
}
commit() { # days-ago message
  GIT_AUTHOR_DATE="$(ago "$1")" GIT_COMMITTER_DATE="$(ago "$1")" git commit -q -m "$2"
}

git init -q -b main .
git config user.name "Dana Lee"
git config user.email "dana@example.invalid"

mkdir -p src test
cat > package.json <<'EOF'
{
  "name": "cart",
  "version": "1.0.0",
  "type": "module"
}
EOF
cat > src/cart.js <<'EOF'
// Cart totals for checkout.
export function subtotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

export function total(items) {
  return subtotal(items);
}
EOF
cat > test/cart.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subtotal, total } from '../src/cart.js';

test('subtotal adds price times quantity', () => {
  assert.equal(subtotal([{ price: 10, qty: 2 }, { price: 5, qty: 1 }]), 25);
});

test('total without a coupon is the subtotal', () => {
  assert.equal(total([{ price: 50, qty: 1 }]), 50);
});
EOF
git add -A && commit 6 "Add cart subtotal and total"

cat > src/cart.js <<'EOF'
// Cart totals for checkout.
export function subtotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

// coupon: { code, percent } where percent is 0-100.
export function applyCoupon(amount, coupon) {
  if (!coupon) return amount;
  return amount - coupon.percent;
}

export function total(items, coupon) {
  return applyCoupon(subtotal(items), coupon);
}
EOF
cat > src/coupons.js <<'EOF'
export const COUPONS = {
  WELCOME10: { code: 'WELCOME10', percent: 10 },
  VIP25: { code: 'VIP-25', percent: 25 },
};
EOF
git add -A && commit 4 "Add coupon support"

cat > src/saved-cart.js <<'EOF'
// Saved carts live in a key-value store as JSON. The coupon is saved by code.
export function save(store, cart) {
  store.set('cart', JSON.stringify({
    items: cart.items,
    coupon: cart.coupon ? cart.coupon.code : null,
  }));
}

export function load(store, coupons) {
  const raw = store.get('cart');
  if (!raw) return { items: [], coupon: null };
  const data = JSON.parse(raw);
  return { items: data.items, coupon: data.coupon ? coupons[data.coupon] ?? null : null };
}
EOF
cat > test/saved-cart.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { save, load } from '../src/saved-cart.js';
import { COUPONS } from '../src/coupons.js';

test('a saved cart loads back with its coupon', () => {
  const store = new Map();
  save(store, { items: [{ price: 10, qty: 1 }], coupon: COUPONS.WELCOME10 });
  assert.deepEqual(load(store, COUPONS), { items: [{ price: 10, qty: 1 }], coupon: COUPONS.WELCOME10 });
});
EOF
git add -A && commit 2 "Save carts between visits"

cat > src/summary.js <<'EOF'
// Renders the order summary shown on the checkout page.
import { subtotal, total } from './cart.js';

export function renderSummary(items, coupon) {
  const lines = items.map((i) => `<li>${i.name} x${i.qty}: $${(i.price * i.qty).toFixed(2)}</li>`).join('');
  return `<section class="summary"><ul>${lines}</ul>` +
    `<p>Subtotal: $${subtotal(items).toFixed(2)}</p>` +
    (coupon ? `<p>Coupon ${coupon.code}</p>` : '') +
    `<p><strong>Total: $${total(items, coupon).toFixed(2)}</strong></p></section>`;
}
EOF
cat > README.md <<'EOF'
# cart

The checkout cart. Shoppers recieve the coupon discount at checkout.

Run the tests with `node --test`.
EOF
git add -A && commit 1 "Docs: describe coupons; render the order summary"
