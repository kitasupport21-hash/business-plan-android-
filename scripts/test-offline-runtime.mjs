import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const source = await readFile("scripts/offline-runtime.js", "utf8");
const stored = new Map();
const db = {
  objectStoreNames: { contains: () => stored.has("__created") },
  createObjectStore: () => stored.set("__created", true),
  transaction: () => {
    const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
    tx.objectStore = () => ({
      get(key) {
        const request = { result: undefined, onsuccess: null, onerror: null };
        queueMicrotask(() => { request.result = stored.get(key); request.onsuccess?.(); });
        return request;
      },
      put(row) {
        const request = {};
        queueMicrotask(() => { stored.set(row.key, row); tx.oncomplete?.(); request.onsuccess?.(); });
        return request;
      }
    });
    return tx;
  }
};
const indexedDB = {
  open() {
    const request = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null };
    queueMicrotask(() => { request.onupgradeneeded?.(); request.onsuccess?.(); });
    return request;
  }
};
const localStorage = { values: {}, getItem(key) { return this.values[key] ?? null; }, setItem(key, value) { this.values[key] = value; } };
const window = { indexedDB, localStorage, crypto: webcrypto, location: { href: "https://localhost/" }, fetch: globalThis.fetch, atob, btoa };
vm.runInNewContext(source, {
  window, URL, Response, Uint8Array, Array, Number, String, Math, Date, Promise, Object, JSON, console, atob, btoa
});

async function api(path, method = "GET", data) {
  const response = await window.fetch("https://localhost" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  let payload = {};
  try { payload = await response.json(); } catch {}
  return { status: response.status, ...payload };
}

const checks = [];
function check(name, condition) {
  assert.equal(Boolean(condition), true, name);
  checks.push(name);
}

const created = await api("/api/auth", "POST", { action: "create_workspace", name: "Automated QA Shop" });
check("workspace creation", created.status === 200 && created.workspaceId);
const productResult = await api("/api/business?entity=products", "POST", {
  data: { name: "Pen", sku: "PEN-1", stock_quantity: 10, cost_price: 5, selling_price: 10 }
});
const productId = productResult.data.id;
check("product creation and opening-stock ledger", productResult.status === 200 && (await api("/api/business?entity=stock")).data.some(row => row.notes === "Opening stock when product was created"));

const customerResult = await api("/api/business?entity=customers", "POST", {
  data: { name: "QA Customer", phone: "+62-812-0000", email: "qa@example.test", address: "Jl. Merdeka 1", city: "Jakarta", state: "DKI Jakarta", postal_code: "10110", country: "Indonesia", tax_id: "NPWP-TEST-001" }
});
const orderResult = await api("/api/business?entity=orders", "POST", {
  data: { customer_id: customerResult.data.id, customer_name: "QA Customer", recipient_phone: "+62-812-0000", delivery_address: "Jl. Merdeka 1", items: [{ product_id: productId, product_name: "Pen", quantity: 3, unit_price: 10, unit_cost: 5 }] }
});
const orderId = orderResult.data.id;
check("order subtotal and total calculation", orderResult.status === 200 && orderResult.data.subtotal === 30 && orderResult.data.total_amount === 30);
const paymentResult = await api("/api/business?entity=payments", "POST", {
  data: { direction: "in", amount: 5, related_type: "order", related_id: orderId, party_name: "QA Customer" }
});
const paymentId = paymentResult.data.id;
const overpayment = await api("/api/business?entity=payments", "POST", {
  data: { direction: "in", amount: 26, related_type: "order", related_id: orderId }
});
check("overpayment is rejected", overpayment.status === 422);
const beforeInvalidEdit = await api("/api/business?entity=orders");
const invalidPaymentEdit = await api("/api/business?entity=payments", "PATCH", { id: paymentId, data: { amount: 0 } });
const afterInvalidEdit = await api("/api/business?entity=orders");
check("invalid payment edit rejected without corrupting order balance", invalidPaymentEdit.status === 422 && beforeInvalidEdit.data[0].paid_amount === afterInvalidEdit.data[0].paid_amount);
const validPaymentEdit = await api("/api/business?entity=payments", "PATCH", { id: paymentId, data: { amount: 7 } });
check("valid payment edit updates linked order", validPaymentEdit.status === 200 && (await api("/api/business?entity=orders")).data[0].paid_amount === 7);

const editedOrder = await api("/api/business?entity=orders", "PATCH", {
  id: orderId, data: { items: [{ product_id: productId, product_name: "Pen", quantity: 4, unit_price: 10, unit_cost: 5 }] }
});
check("order edit recalculates total", editedOrder.status === 200 && editedOrder.data.total_amount === 40);
const delivered = await api("/api/business?entity=orders", "PATCH", { id: orderId, data: { status: "delivered" } });
check("delivered order deducts inventory", delivered.status === 200 && (await api("/api/business?entity=products")).data[0].stock_quantity === 6);
const deliveredEdit = await api("/api/business?entity=orders", "PATCH", {
  id: orderId, data: { items: [{ product_id: productId, product_name: "Pen", quantity: 5, unit_price: 10, unit_cost: 5 }] }
});
check("delivered order item edit reconciles inventory", deliveredEdit.status === 200 && (await api("/api/business?entity=products")).data[0].stock_quantity === 5);
const undelivered = await api("/api/business?entity=orders", "PATCH", { id: orderId, data: { status: "new" } });
check("changing delivery status restores inventory", undelivered.status === 200 && (await api("/api/business?entity=products")).data[0].stock_quantity === 10);
const invoice = await api("/api/business?entity=order_items&order_id=" + encodeURIComponent(orderId));
check("invoice line-items include calculated line totals", invoice.status === 200 && invoice.data[0].quantity === 5 && invoice.data[0].line_total === 50);
const invoiceOrder = await api("/api/business?entity=orders");
check("invoice order includes linked customer tax ID and contact/address details", invoiceOrder.status === 200 && invoiceOrder.data[0].customer_tax_id === "NPWP-TEST-001" && invoiceOrder.data[0].customer_phone === "+62-812-0000" && invoiceOrder.data[0].customer_address.includes("Jakarta"));

const invalidReturn = await api("/api/business?entity=returns", "POST", {
  data: { order_id: orderId, product_name: "Not in order", quantity: 1, restock: "yes", resolution: "exchange" }
});
check("return form rejects products not in selected order", invalidReturn.status === 422);
const invalidReturnOrder = await api("/api/business?entity=returns", "POST", {
  data: { order_id: "missing-order", product_name: "Pen", quantity: 1, restock: "yes", resolution: "exchange" }
});
check("return form rejects an unknown order", invalidReturnOrder.status === 422);
const returnResult = await api("/api/business?entity=returns", "POST", {
  data: { order_id: orderId, product_id: productId, product_name: "Pen", quantity: 1, restock: "yes", resolution: "exchange" }
});
check("return adds inventory and stock history", returnResult.status === 200 && (await api("/api/business?entity=stock")).data.some(row => row.notes === "Stock received from customer return"));
const returnDelete = await api("/api/business?entity=returns", "DELETE", { id: returnResult.data.id });
check("deleting return reverses its stock entry", returnDelete.status === 200 && (await api("/api/business?entity=products")).data[0].stock_quantity === 10);

const purchaseResult = await api("/api/business?entity=purchases", "POST", {
  data: { supplier_name: "QA Supplier", items: [{ product_id: productId, product_name: "Pen", quantity: 4, unit_cost: 5 }], discount: 2, tax: 1, shipping_charge: 2, payment_due_date: "2026-12-05", status: "received" }
});
const purchaseId = purchaseResult.data.id;
check("received purchase calculates adjusted total and adds stock", purchaseResult.status === 200 && purchaseResult.data.subtotal === 20 && purchaseResult.data.total_amount === 21 && (await api("/api/business?entity=products")).data[0].stock_quantity === 14);
const supplierPayment = await api("/api/business?entity=payments", "POST", {
  data: { direction: "out", amount: 5, related_type: "purchase", related_id: purchaseId, party_name: "QA Supplier" }
});
check("supplier payment links to purchase", supplierPayment.status === 200 && (await api("/api/business?entity=purchases")).data[0].paid_amount === 5);
const supplierOverpayment = await api("/api/business?entity=payments", "POST", {
  data: { direction: "out", amount: 17, related_type: "purchase", related_id: purchaseId }
});
check("supplier overpayment is rejected", supplierOverpayment.status === 422);
const purchaseStatus = await api("/api/business?entity=purchases", "PATCH", { id: purchaseId, data: { status: "ordered" } });
check("changing received purchase status reverses stock", purchaseStatus.status === 200 && (await api("/api/business?entity=products")).data[0].stock_quantity === 10);
const purchaseReminders = await api("/api/business?entity=reminders");
check("supplier payment due date creates a reminder", purchaseReminders.status === 200 && purchaseReminders.data.some(reminder => reminder.linked_id === purchaseId && reminder.kind === "payment" && reminder.due_date === "2026-12-05"));

const invalidStockOut = await api("/api/business?entity=stock", "POST", {
  data: { product_id: productId, entry_type: "out", quantity: 999 }
});
check("stock cannot become negative", invalidStockOut.status === 422);
const customerSummary = await api("/api/business?entity=customers");
const supplierSummary = await api("/api/business?entity=suppliers");
check("customer order count and balance are derived", customerSummary.status === 200 && customerSummary.data.some(customer => customer.name === "QA Customer" && customer.order_count === 1 && customer.balance === 43));
check("supplier purchase balance is derived", supplierSummary.status === 200 && supplierSummary.data.some(supplier => supplier.name === "QA Supplier" && supplier.purchase_count === 1 && supplier.balance === 16));
const staff = await api("/api/business?entity=staff");
const staffPost = await api("/api/business?entity=staff", "POST", { data: { name: "Unsafe staff" } });
check("unsafe staff access is disabled", staff.status === 200 && staff.data.length === 0 && staffPost.status === 501);

// Receipt upload + backup/restore verification.
const file = { name: "receipt.txt", type: "text/plain", size: 7, arrayBuffer: async () => new TextEncoder().encode("receipt").buffer };
const uploadResponse = await window.fetch("https://localhost/api/upload", { method: "POST", body: { get: key => key === "file" ? file : null } });
const upload = await uploadResponse.json();
check("receipt upload", uploadResponse.status === 200 && upload.receipt_key);
const backup = await api("/api/business?entity=backup");
const secondWorkspace = await api("/api/auth", "POST", { action: "create_workspace", name: "Restore QA" });
const restored = await api("/api/business?entity=backup", "POST", { data: backup });
const restoredBackup = await api("/api/business?entity=backup");
check("backup restore includes receipts and records", restored.status === 200 && restoredBackup.data.receipts?.[upload.receipt_key] && restoredBackup.data.orders?.length === 1);

console.log("Offline runtime regression tests passed: " + checks.length);
for (const name of checks) console.log("PASS " + name);
