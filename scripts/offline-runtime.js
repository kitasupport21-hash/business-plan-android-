(function () {
  "use strict";
  var DB_NAME = "business-plan-local";
  var DB_VERSION = 1;
  var ROOT_KEY = "root";
  var ENTITY_NAMES = ["customers", "suppliers", "products", "orders", "purchases", "payments", "expenses", "returns", "reminders", "stock", "staff", "activity"];
  var dbPromise = null;
  var writeQueue = Promise.resolve();
  var originalFetch = window.fetch.bind(window);

  function makeId(prefix) {
    var bytes = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return (prefix || "rec") + "-" + Array.from(bytes).map(function (v) { return v.toString(16).padStart(2, "0"); }).join("");
  }
  function code(length) {
    var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var bytes = new Uint8Array(length);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes).map(function (v) { return alphabet[v % alphabet.length]; }).join("");
  }
  function today() {
    try {
      var timezone = window.localStorage.getItem("bp-timezone") || "Asia/Kolkata";
      var parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      var values = {};
      parts.forEach(function (part) { if (part.type !== "literal") values[part.type] = part.value; });
      if (values.year && values.month && values.day) return values.year + "-" + values.month + "-" + values.day;
    } catch (_) {}
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function num(v) { var n = Number(v); return Number.isFinite(n) ? n : 0; }
  function freshWorkspace(name) {
    var user = { id: makeId("owner"), name: name || "Business Owner", email: "", role: "owner" };
    var data = {};
    ENTITY_NAMES.forEach(function (entity) { data[entity] = []; });
    data.receipts = {};
    return {
      id: makeId("BP"),
      recoveryCode: code(4) + "-" + code(4) + "-" + code(4),
      user: user,
      settings: { business_name: name || "My Business", owner_name: name || "Business Owner", currency: "INR", language: "en", country: "IN", timezone: "Asia/Kolkata", gst_enabled: false, invoice_prefix: "INV", notes: "" },
      data: data,
      counters: { orders: 0, purchases: 0 },
      createdAt: new Date().toISOString()
    };
  }
  function freshRoot() { return { activeWorkspaceId: null, workspaces: {} }; }
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error("This device does not support local database storage."));
      var req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains("state")) req.result.createObjectStore("state", { keyPath: "key" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("Local database could not be opened.")); };
      req.onblocked = function () { reject(new Error("Local database is busy. Close other Business Plan screens and try again.")); };
    });
    return dbPromise;
  }
  async function readRoot() {
    try {
      var db = await openDb();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction("state", "readonly");
        var req = tx.objectStore("state").get(ROOT_KEY);
        req.onsuccess = function () { resolve(req.result && req.result.value ? req.result.value : freshRoot()); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (error) {
      try {
        var raw = window.localStorage.getItem("bp-local-fallback");
        return raw ? JSON.parse(raw) : freshRoot();
      } catch (_) { throw error; }
    }
  }
  async function writeRoot(root) {
    try {
      var db = await openDb();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction("state", "readwrite");
        tx.objectStore("state").put({ key: ROOT_KEY, value: root });
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error || new Error("Could not save local records.")); };
      });
    } catch (error) {
      try { window.localStorage.setItem("bp-local-fallback", JSON.stringify(root)); }
      catch (_) { throw new Error("Phone storage is full or unavailable. Export a backup and free some space."); }
    }
  }
  function mutate(fn) {
    var task = writeQueue.then(async function () {
      var root = await readRoot();
      var result = await fn(root);
      await writeRoot(root);
      return result;
    });
    writeQueue = task.catch(function () {});
    return task;
  }
  function active(root) {
    return root.workspaces && root.activeWorkspaceId ? root.workspaces[root.activeWorkspaceId] || null : null;
  }
  function json(payload, status) {
    return new Response(JSON.stringify(payload), { status: status || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  }
  function fail(message, status) { return json({ error: message }, status || 400); }
  function list(ws, entity) { if (!ws.data[entity]) ws.data[entity] = []; return ws.data[entity]; }
  function log(ws, action, entity, details) {
    list(ws, "activity").unshift({ id: makeId("act"), created_at: new Date().toISOString(), actor_name: ws.user.name, action: action, entity: entity, details: details || "" });
  }
  function sum(values, fn) { return values.reduce(function (total, item) { return total + fn(item); }, 0); }
  function orderSubtotal(order) {
    return sum(order.items || [], function (item) { return num(item.quantity) * num(item.unit_price); });
  }
  function orderTotal(order) {
    return Math.max(0, orderSubtotal(order) - num(order.discount) + num(order.tax) + num(order.shipping_charge));
  }
  function purchaseSubtotal(purchase) {
    return sum(purchase.items || [], function (item) { return num(item.quantity) * num(item.unit_cost); });
  }
  function purchaseTotal(purchase) {
    return Math.max(0, purchaseSubtotal(purchase) - num(purchase.discount) + num(purchase.tax) + num(purchase.shipping_charge));
  }
  function addReminder(ws, title, kind, date, notes, linkedId) {
    if (!date) return;
    var reminders = list(ws, "reminders");
    var duplicate = reminders.some(function (r) { return !r.completed && r.kind === kind && r.due_date === date && r.linked_id === linkedId; });
    if (!duplicate) reminders.unshift({ id: makeId("rem"), title: title, kind: kind, due_date: date, notes: notes || "", linked_id: linkedId || "", completed: false, created_at: new Date().toISOString() });
  }
  function ensureCustomer(ws, order) {
    if (order.customer_id) return;
    var name = String(order.customer_name || "").trim();
    if (!name) return;
    var found = list(ws, "customers").find(function (c) {
      return String(c.name || "").trim().toLowerCase() === name.toLowerCase() && (!order.customer_phone || String(c.phone || "") === String(order.customer_phone));
    });
    if (found) { order.customer_id = found.id; return; }
    var customer = { id: makeId("cus"), name: name, phone: order.customer_phone || order.recipient_phone || "", email: order.customer_email || "", address: order.delivery_address || "", notes: "Added from customer order", created_at: new Date().toISOString() };
    list(ws, "customers").unshift(customer);
    order.customer_id = customer.id;
  }
  function ensureSupplier(ws, purchase) {
    if (purchase.supplier_id) return;
    var name = String(purchase.supplier_name || "").trim();
    if (!name) return;
    var found = list(ws, "suppliers").find(function (supplier) { return String(supplier.name || "").trim().toLowerCase() === name.toLowerCase(); });
    if (found) { purchase.supplier_id = found.id; return; }
    var supplier = { id: makeId("sup"), name: name, phone: purchase.supplier_phone || "", email: purchase.supplier_email || "", address: purchase.supplier_address || "", notes: "Added from supplier purchase", created_at: new Date().toISOString() };
    list(ws, "suppliers").unshift(supplier);
    purchase.supplier_id = supplier.id;
  }
  function findReturnProduct(ws, record) {
    if (record.product_id) {
      var byId = list(ws, "products").find(function (product) { return product.id === record.product_id; });
      if (byId) return byId;
    }
    var name = String(record.product_name || "").trim().toLowerCase();
    return name ? list(ws, "products").find(function (product) { return String(product.name || "").trim().toLowerCase() === name; }) : null;
  }
  function canReverseReturnStock(ws, record) {
    if (record.restock !== "yes") return true;
    var product = findReturnProduct(ws, record);
    return !product || num(product.stock_quantity) >= num(record.quantity);
  }
  function adjustReturnStock(ws, record, direction) {
    if (record.restock !== "yes") return;
    var product = findReturnProduct(ws, record);
    if (!product) return;
    var quantity = num(record.quantity);
    product.stock_quantity = num(product.stock_quantity) + quantity * direction;
    list(ws, "stock").unshift({ id: makeId("stk"), product_id: product.id, product_name: product.name, entry_type: direction > 0 ? "in" : "out", quantity: quantity, entry_date: record.return_date || today(), reference: record.id || "return", notes: direction > 0 ? "Stock received from customer return" : "Stock reversed because customer return changed" });
  }
  function makePayment(ws, values) {
    var payment = Object.assign({ id: makeId("pay"), payment_date: today(), method: "cash", reference: "", notes: "", created_at: new Date().toISOString() }, values);
    list(ws, "payments").unshift(payment);
    return payment;
  }
  function removeRelatedPayments(ws, type, id) {
    var payments = list(ws, "payments");
    ws.data.payments = payments.filter(function (payment) { return !(payment.related_type === type && payment.related_id === id); });
  }
  function updateOrderPayment(ws, payment, direction) {
    if (payment.related_type !== "order" || !payment.related_id) return;
    var order = list(ws, "orders").find(function (o) { return o.id === payment.related_id; });
    if (!order) return;
    var delta = num(payment.amount) * (payment.direction === "out" ? -1 : 1) * direction;
    order.paid_amount = Math.max(0, num(order.paid_amount) + delta);
    order.balance = Math.max(0, num(order.total_amount) - num(order.paid_amount));
  }
  function updatePurchasePayment(ws, payment, direction) {
    if (payment.related_type !== "purchase" || !payment.related_id) return;
    var purchase = list(ws, "purchases").find(function (p) { return p.id === payment.related_id; });
    if (!purchase) return;
    var delta = num(payment.amount) * (payment.direction === "in" ? -1 : 1) * direction;
    purchase.paid_amount = Math.max(0, num(purchase.paid_amount) + delta);
    purchase.balance = Math.max(0, num(purchase.total_amount) - num(purchase.paid_amount));
  }
  function validateLinkedPayment(ws, payment, previous) {
    var orderIds = {};
    var purchaseIds = {};
    [previous, payment].forEach(function (item) {
      if (!item) return;
      if (item.related_type === "order" && item.related_id) orderIds[item.related_id] = true;
      if (item.related_type === "purchase" && item.related_id) purchaseIds[item.related_id] = true;
    });
    var orderDelta = function (item) { return num(item.amount) * (item.direction === "out" ? -1 : 1); };
    var purchaseDelta = function (item) { return num(item.amount) * (item.direction === "in" ? -1 : 1); };
    var orderError = Object.keys(orderIds).some(function (id) {
      var order = list(ws, "orders").find(function (record) { return record.id === id; });
      if (!order) return false;
      var projected = num(order.paid_amount);
      if (previous && previous.related_type === "order" && previous.related_id === id) projected -= orderDelta(previous);
      if (payment && payment.related_type === "order" && payment.related_id === id) projected += orderDelta(payment);
      return projected < -0.000001 || projected > num(order.total_amount) + 0.000001;
    });
    if (orderError) return "Payment would make the linked order overpaid or create an invalid refund.";
    var purchaseError = Object.keys(purchaseIds).some(function (id) {
      var purchase = list(ws, "purchases").find(function (record) { return record.id === id; });
      if (!purchase) return false;
      var projected = num(purchase.paid_amount);
      if (previous && previous.related_type === "purchase" && previous.related_id === id) projected -= purchaseDelta(previous);
      if (payment && payment.related_type === "purchase" && payment.related_id === id) projected += purchaseDelta(payment);
      return projected < -0.000001 || projected > num(purchase.total_amount) + 0.000001;
    });
    if (purchaseError) return "Payment would overpay the linked supplier purchase or create an invalid reversal.";
    return "";
  }
  function canApplyOrderStock(ws, order, restoreOrder) {
    var required = {};
    (order.items || []).forEach(function (item) { if (item.product_id) required[item.product_id] = (required[item.product_id] || 0) + num(item.quantity); });
    if (restoreOrder && restoreOrder.stock_applied) (restoreOrder.items || []).forEach(function (item) { if (item.product_id) required[item.product_id] = (required[item.product_id] || 0) - num(item.quantity); });
    return Object.keys(required).every(function (productId) {
      var product = list(ws, "products").find(function (p) { return p.id === productId; });
      if (!product) return false;
      var need = required[productId];
      return need <= 0 || num(product.stock_quantity) >= need;
    });
  }
  function canReversePurchaseStock(ws, purchase) {
    var required = {};
    (purchase.items || []).forEach(function (item) { if (item.product_id) required[item.product_id] = (required[item.product_id] || 0) + num(item.quantity); });
    return Object.keys(required).every(function (productId) {
      var product = list(ws, "products").find(function (p) { return p.id === productId; });
      return product && num(product.stock_quantity) >= required[productId];
    });
  }
  function applyOrderStock(ws, order) {
    if (order.stock_applied) return;
    (order.items || []).forEach(function (item) {
      var product = list(ws, "products").find(function (p) { return p.id === item.product_id; });
      if (product) {
        product.stock_quantity = num(product.stock_quantity) - num(item.quantity);
        list(ws, "stock").unshift({ id: makeId("stk"), product_id: product.id, product_name: product.name, entry_type: "out", quantity: num(item.quantity), entry_date: today(), reference: order.order_number, notes: "Stock issued for delivered order" });
      }
    });
    order.stock_applied = true;
  }
  function reverseOrderStock(ws, order) {
    if (!order.stock_applied) return;
    (order.items || []).forEach(function (item) {
      var product = list(ws, "products").find(function (p) { return p.id === item.product_id; });
      if (product) {
        product.stock_quantity = num(product.stock_quantity) + num(item.quantity);
        list(ws, "stock").unshift({ id: makeId("stk"), product_id: product.id, product_name: product.name, entry_type: "in", quantity: num(item.quantity), entry_date: today(), reference: order.order_number, notes: "Stock restored because delivered order status changed" });
      }
    });
    order.stock_applied = false;
  }
  function applyPurchaseStock(ws, purchase) {
    if (purchase.stock_applied || purchase.status !== "received") return;
    (purchase.items || []).forEach(function (item) {
      var product = list(ws, "products").find(function (p) { return p.id === item.product_id; });
      if (product) {
        product.stock_quantity = num(product.stock_quantity) + num(item.quantity);
        list(ws, "stock").unshift({ id: makeId("stk"), product_id: product.id, product_name: product.name, entry_type: "in", quantity: num(item.quantity), entry_date: today(), unit_cost: num(item.unit_cost), reference: purchase.id, notes: "Stock received from supplier purchase" });
      }
    });
    purchase.stock_applied = true;
  }
  function reversePurchaseStock(ws, purchase) {
    if (!purchase.stock_applied) return;
    (purchase.items || []).forEach(function (item) {
      var product = list(ws, "products").find(function (p) { return p.id === item.product_id; });
      if (product) {
        product.stock_quantity = num(product.stock_quantity) - num(item.quantity);
        list(ws, "stock").unshift({ id: makeId("stk"), product_id: product.id, product_name: product.name, entry_type: "out", quantity: num(item.quantity), entry_date: today(), reference: purchase.id, notes: "Stock reversed because supplier purchase changed" });
      }
    });
    purchase.stock_applied = false;
  }
  function overview(ws) {
    var orders = list(ws, "orders");
    var purchases = list(ws, "purchases");
    var reminders = list(ws, "reminders");
    var products = list(ws, "products");
    var month = today().slice(0, 7);
    var delivered = orders.filter(function (o) { return o.status === "delivered"; });
    return {
      salesToday: sum(delivered.filter(function (o) { return o.order_date === today(); }), function (o) { return num(o.total_amount); }),
      salesMonth: sum(delivered.filter(function (o) { return String(o.order_date || "").slice(0, 7) === month; }), function (o) { return num(o.total_amount); }),
      sales: sum(delivered, function (o) { return num(o.total_amount); }),
      receivable: sum(orders, function (o) { return Math.max(0, num(o.total_amount) - num(o.paid_amount)); }),
      payable: sum(purchases, function (p) { return Math.max(0, num(p.total_amount) - num(p.paid_amount)); }),
      pendingOrders: orders.filter(function (o) { return !["delivered", "cancelled"].includes(o.status); }).length,
      lowStock: products.filter(function (p) { return num(p.stock_quantity) <= num(p.min_stock_quantity); }).length,
      overdue: reminders.filter(function (r) { return !r.completed && r.due_date && r.due_date < today(); }).length,
      customers: list(ws, "customers").length,
      suppliers: list(ws, "suppliers").length,
      totalOrders: orders.length,
      openReminders: reminders.filter(function (r) { return !r.completed; }).length,
      totalExpenses: sum(list(ws, "expenses"), function (e) { return num(e.amount); })
    };
  }
  function reports(ws) {
    var orders = list(ws, "orders");
    var delivered = orders.filter(function (o) { return o.status === "delivered"; });
    var sales = sum(delivered, function (o) { return num(o.total_amount); });
    var cost = sum(delivered, function (o) { return sum(o.items || [], function (item) { return num(item.quantity) * num(item.unit_cost); }); });
    var expenses = sum(list(ws, "expenses"), function (e) { return num(e.amount); });
    var byMonth = {};
    delivered.forEach(function (o) { var key = String(o.order_date || today()).slice(0, 7); byMonth[key] = (byMonth[key] || 0) + num(o.total_amount); });
    var monthly = Object.keys(byMonth).sort().slice(-6).map(function (month) { return { month: month, sales: byMonth[month] }; });
    var groups = {};
    list(ws, "expenses").forEach(function (e) { var key = e.category || "Other"; groups[key] = (groups[key] || 0) + num(e.amount); });
    var top = {};
    delivered.forEach(function (o) { (o.items || []).forEach(function (item) { var key = item.product_name || "Other"; if (!top[key]) top[key] = { quantity: 0, revenue: 0 }; top[key].quantity += num(item.quantity); top[key].revenue += num(item.quantity) * num(item.unit_price); }); });
    return { sales: sales, cost: cost, expenses: expenses, netProfit: sales - cost - expenses, monthly: monthly,
      expenseGroups: Object.keys(groups).map(function (category) { return { category: category, amount: groups[category] }; }),
      topProducts: Object.keys(top).map(function (name) { return { name: name, quantity: top[name].quantity, revenue: top[name].revenue }; }).sort(function (a, b) { return b.quantity - a.quantity; }).slice(0, 5) };
  }
  async function parseJsonBody(init) {
    if (!init || init.body == null || typeof init.body !== "string") return {};
    try { return JSON.parse(init.body); } catch (_) { return {}; }
  }
  async function handleAuth(method, init) {
    if (method === "GET") {
      var root = await readRoot();
      var ws = active(root);
      return json(ws ? { authenticated: true, user: ws.user } : { authenticated: false });
    }
    if (method !== "POST") return fail("Unsupported authentication request.", 405);
    var body = await parseJsonBody(init);
    if (body.action === "create_workspace") {
      return mutate(function (root) {
        var ws = freshWorkspace(String(body.name || "My Business").trim());
        root.workspaces[ws.id] = ws;
        root.activeWorkspaceId = ws.id;
        return json({ workspaceId: ws.id, recoveryCode: ws.recoveryCode, user: ws.user });
      });
    }
    if (body.action === "restore_workspace") {
      return mutate(function (root) {
        var ws = root.workspaces[String(body.workspace_id || "")];
        if (!ws || String(ws.recoveryCode || "").toUpperCase() !== String(body.recovery_code || "").toUpperCase()) {
          return json({ error: "This workspace is not stored on this phone, or the recovery details are incorrect. Create a workspace and restore your backup on this device." }, 404);
        }
        root.activeWorkspaceId = ws.id;
        return json({ user: ws.user, workspaceId: ws.id });
      });
    }
    if (body.action === "logout") return mutate(function (root) { root.activeWorkspaceId = null; return json({ success: true }); });
    return fail("Unknown authentication action.", 400);
  }
  async function handleBusiness(url, method, init) {
    var body = await parseJsonBody(init);
    var entity = url.searchParams.get("entity") || body.entity || "";
    var root = await readRoot();
    var ws = active(root);
    if (!ws) return fail("Create or restore a local workspace first.", 401);
    if (method === "GET") {
      if (entity === "overview") return json({ data: overview(ws) });
      if (entity === "settings") return json({ data: ws.settings });
      if (entity === "reports") return json({ data: reports(ws) });
      if (entity === "backup") return json({ workspaceId: ws.id, recoveryCode: ws.recoveryCode, settings: ws.settings, data: ws.data, createdAt: new Date().toISOString() });
      if (entity === "order_items") {
        var invoiceOrder = list(ws, "orders").find(function (order) { return order.id === url.searchParams.get("order_id"); });
        if (!invoiceOrder) return fail("Order not found for this invoice.", 404);
        var invoiceItems = (Array.isArray(invoiceOrder.items) ? invoiceOrder.items : []).map(function (item) {
          return Object.assign({}, item, { line_total: num(item.quantity) * num(item.unit_price) });
        });
        return json({ data: invoiceItems });
      }
      if (entity === "staff") return json({ data: [] });
      if (entity === "customers") return json({ data: list(ws, "customers").map(function (customer) {
        var orders = list(ws, "orders").filter(function (order) { return order.customer_id === customer.id || (!order.customer_id && String(order.customer_name || "").trim().toLowerCase() === String(customer.name || "").trim().toLowerCase()); });
        return Object.assign({}, customer, { order_count: orders.length, balance: sum(orders, function (order) { return Math.max(0, num(order.total_amount) - num(order.paid_amount)); }) });
      }) });
      if (entity === "suppliers") return json({ data: list(ws, "suppliers").map(function (supplier) {
        var purchases = list(ws, "purchases").filter(function (purchase) { return purchase.supplier_id === supplier.id || (!purchase.supplier_id && String(purchase.supplier_name || "").trim().toLowerCase() === String(supplier.name || "").trim().toLowerCase()); });
        return Object.assign({}, supplier, { purchase_count: purchases.length, balance: sum(purchases, function (purchase) { return Math.max(0, num(purchase.total_amount) - num(purchase.paid_amount)); }) });
      }) });
      if (entity === "orders") return json({ data: list(ws, "orders").map(function (order) {
        var customer = list(ws, "customers").find(function (record) { return record.id === order.customer_id || (!order.customer_id && String(record.name || "").trim().toLowerCase() === String(order.customer_name || "").trim().toLowerCase()); });
        return Object.assign({}, order, {
          customer_tax_id: order.customer_tax_id || (customer && customer.tax_id) || "",
          customer_phone: order.recipient_phone || order.customer_phone || (customer && customer.phone) || "",
          customer_address: order.customer_address || (customer && [customer.address, customer.city, customer.state, customer.postal_code, customer.country].filter(Boolean).join(", ")) || ""
        });
      }) });
      if (ENTITY_NAMES.includes(entity)) return json({ data: list(ws, entity) });
      return fail("Unknown Business Plan section: " + entity, 404);
    }
    if (method === "POST" && entity === "backup") {
      return mutate(function (current) {
        var currentWs = active(current);
        if (!currentWs) return json({ error: "No active workspace." }, 401);
        var incoming = body.data && body.data.data ? body.data.data : body.data || {};
        var count = 0;
        ENTITY_NAMES.forEach(function (name) {
          if (!Array.isArray(incoming[name])) return;
          var rows = list(currentWs, name);
          incoming[name].forEach(function (record) {
            if (!record || typeof record !== "object") return;
            if (!record.id) record.id = makeId(name.slice(0, 3));
            if (!rows.some(function (r) { return r.id === record.id; })) { rows.push(record); count++; }
          });
        });
        if (incoming.receipts && typeof incoming.receipts === "object") {
          if (!currentWs.data.receipts) currentWs.data.receipts = {};
          Object.keys(incoming.receipts).forEach(function (key) {
            if (!currentWs.data.receipts[key]) { currentWs.data.receipts[key] = incoming.receipts[key]; count++; }
          });
        }
        if (incoming.settings || (body.data && body.data.settings)) Object.assign(currentWs.settings, incoming.settings || body.data.settings);
        log(currentWs, "backup restored", "backup", count + " records checked");
        return json({ recordsChecked: count });
      });
    }
    if (method !== "POST" && method !== "PATCH" && method !== "DELETE") return fail("Unsupported Business Plan request.", 405);
    return mutate(function (current) {
      var currentWs = active(current);
      if (!currentWs) return json({ error: "No active workspace." }, 401);
      if (entity === "staff") return fail("Team access is unavailable until secure staff sign-in is implemented.", 501);
      if (entity === "settings") {
        if (method === "DELETE") return fail("Settings cannot be deleted.");
        Object.assign(currentWs.settings, body.data || {});
        log(currentWs, "updated", "settings", "Business settings changed");
        return json({ success: true, data: currentWs.settings });
      }
      if (!ENTITY_NAMES.includes(entity)) return json({ error: "Unknown Business Plan section: " + entity }, 404);
      var rows = list(currentWs, entity);
      if (method === "DELETE") {
        var target = rows.find(function (r) { return r.id === body.id; });
        if (!target) return json({ error: "Record not found." }, 404);
        if (entity === "payments") {
          updateOrderPayment(currentWs, target, -1);
          updatePurchasePayment(currentWs, target, -1);
        }
        if (entity === "orders") {
          reverseOrderStock(currentWs, target);
          removeRelatedPayments(currentWs, "order", target.id);
          currentWs.data.reminders = list(currentWs, "reminders").filter(function (reminder) { return reminder.linked_id !== target.id; });
        }
        if (entity === "purchases") {
          if (target.stock_applied && !canReversePurchaseStock(currentWs, target)) return json({ error: "This received purchase cannot be deleted because some of its stock has already been used. Reconcile inventory first." }, 422);
          reversePurchaseStock(currentWs, target);
          removeRelatedPayments(currentWs, "purchase", target.id);
          currentWs.data.reminders = list(currentWs, "reminders").filter(function (reminder) { return reminder.linked_id !== target.id; });
        }
        if (entity === "returns") {
          if (!canReverseReturnStock(currentWs, target)) return json({ error: "Returned stock has already been used. Reconcile inventory before deleting this return." }, 422);
          adjustReturnStock(currentWs, target, -1);
          removeRelatedPayments(currentWs, "return", target.id);
        }
        currentWs.data[entity] = rows.filter(function (r) { return r.id !== body.id; });
        log(currentWs, "deleted", entity, "Record " + body.id);
        return json({ success: true });
      }
      if (method === "PATCH") {
        var record = rows.find(function (r) { return r.id === body.id; });
        if (!record) return json({ error: "Record not found." }, 404);
        var patch = body.data && typeof body.data === "object" ? body.data : {};
        var nextRecord = Object.assign({}, record, patch);
        if (entity === "payments") {
          nextRecord.amount = num(nextRecord.amount);
          if (nextRecord.amount <= 0) return json({ error: "Payment amount must be greater than zero." }, 422);
          var paymentValidation = validateLinkedPayment(currentWs, nextRecord, record);
          if (paymentValidation) return fail(paymentValidation, 422);
        }
        if (entity === "orders") {
          var nextOrderTotal = orderTotal(nextRecord);
          if (nextOrderTotal < num(record.paid_amount)) return json({ error: "Order total cannot be lower than payments already received. Record a refund first." }, 422);
          var orderItemsChanged = Object.prototype.hasOwnProperty.call(patch, "items") && JSON.stringify(nextRecord.items || []) !== JSON.stringify(record.items || []);
          if (nextRecord.status === "delivered" && (!record.stock_applied || orderItemsChanged) && !canApplyOrderStock(currentWs, nextRecord, record.stock_applied ? record : null)) return json({ error: "Not enough stock to deliver this order. Receive or adjust inventory first." }, 422);
          if (record.stock_applied && (nextRecord.status !== "delivered" || orderItemsChanged)) reverseOrderStock(currentWs, record);
        }
        if (entity === "purchases") {
          var nextPurchaseTotal = purchaseTotal(nextRecord);
          if (nextPurchaseTotal < num(record.paid_amount)) return json({ error: "Purchase total cannot be lower than payments already made. Record a refund first." }, 422);
          var purchaseItemsChanged = Object.prototype.hasOwnProperty.call(patch, "items") && JSON.stringify(nextRecord.items || []) !== JSON.stringify(record.items || []);
          if (record.stock_applied && (nextRecord.status !== "received" || purchaseItemsChanged) && !canReversePurchaseStock(currentWs, record)) return json({ error: "This purchase stock has already been used. Reconcile inventory before changing or deleting this received purchase." }, 422);
          if (record.stock_applied && (nextRecord.status !== "received" || purchaseItemsChanged)) reversePurchaseStock(currentWs, record);
        }
        if (entity === "returns") {
          if (nextRecord.order_id) {
            var linkedOrder = list(currentWs, "orders").find(function (order) { return order.id === nextRecord.order_id || order.order_number === nextRecord.order_id; });
            if (!linkedOrder) return json({ error: "Choose an existing customer order for this return." }, 422);
            var returnedItem = (linkedOrder.items || []).find(function (item) {
              return (nextRecord.product_id && item.product_id === nextRecord.product_id) ||
                (!nextRecord.product_id && String(item.product_name || "").trim().toLowerCase() === String(nextRecord.product_name || "").trim().toLowerCase());
            });
            if (!returnedItem) return json({ error: "Choose a product that belongs to the selected customer order." }, 422);
            if (!nextRecord.product_id && returnedItem.product_id) nextRecord.product_id = returnedItem.product_id;
            if (!nextRecord.product_name) nextRecord.product_name = returnedItem.product_name || "";
            if (!nextRecord.customer_name) nextRecord.customer_name = linkedOrder.customer_name || "";
          }
          if (nextRecord.restock === "yes" && (num(nextRecord.quantity) <= 0 || !findReturnProduct(currentWs, nextRecord))) return json({ error: "Choose an existing product and a return quantity greater than zero." }, 422);
          var nextReturnProduct = findReturnProduct(currentWs, nextRecord);
          if (nextReturnProduct) nextRecord.product_id = nextReturnProduct.id;
          if (!canReverseReturnStock(currentWs, record)) return json({ error: "Returned stock has already been used. Reconcile inventory before editing this return." }, 422);
          adjustReturnStock(currentWs, record, -1);
          removeRelatedPayments(currentWs, "return", record.id);
        }
        if (entity === "products" && Object.prototype.hasOwnProperty.call(patch, "stock_quantity") && num(nextRecord.stock_quantity) < 0) return json({ error: "Stock quantity cannot be negative." }, 422);
        var oldProductStock = entity === "products" ? num(record.stock_quantity) : 0;
        if (entity === "payments") {
          updateOrderPayment(currentWs, record, -1);
          updatePurchasePayment(currentWs, record, -1);
        }
        Object.assign(record, patch);
        if (entity === "payments") {
          record.amount = num(record.amount);
          updateOrderPayment(currentWs, record, 1);
          updatePurchasePayment(currentWs, record, 1);
        }
        if (entity === "orders") {
          record.subtotal = orderSubtotal(record);
          record.total_amount = orderTotal(record);
          record.balance = Math.max(0, num(record.total_amount) - num(record.paid_amount));
          if (record.status === "delivered" && !record.stock_applied) applyOrderStock(currentWs, record);
        }
        if (entity === "purchases") {
          record.subtotal = purchaseSubtotal(record);
          record.total_amount = purchaseTotal(record);
          record.balance = Math.max(0, num(record.total_amount) - num(record.paid_amount));
          if (record.status === "received" && !record.stock_applied) applyPurchaseStock(currentWs, record);
        }
        if (entity === "products") {
          record.stock_quantity = num(record.stock_quantity);
          if (record.stock_quantity !== oldProductStock) list(currentWs, "stock").unshift({ id: makeId("stk"), product_id: record.id, product_name: record.name, entry_type: "adjustment", quantity: record.stock_quantity, entry_date: today(), reference: record.sku || record.id, notes: "Stock corrected from product details" });
        }
        if (entity === "returns") {
          record.quantity = num(record.quantity);
          var updatedReturnProduct = findReturnProduct(currentWs, record);
          if (updatedReturnProduct) record.product_id = updatedReturnProduct.id;
          adjustReturnStock(currentWs, record, 1);
          if (num(record.refund_amount) > 0 && record.resolution === "refund") makePayment(currentWs, { direction: "out", amount: num(record.refund_amount), payment_date: record.return_date || today(), method: "cash", party_name: record.customer_name, related_type: "return", related_id: record.id, notes: "Refund for returned item " + record.product_name });
        }
        log(currentWs, "updated", entity, "Record " + (record.order_number || record.name || record.id));
        return json({ success: true, data: record });
      }
      var data = Object.assign({}, body.data || {});
      data.id = makeId(entity.slice(0, 3));
      data.created_at = data.created_at || new Date().toISOString();
      if (entity === "orders") {
        currentWs.counters.orders = num(currentWs.counters.orders) + 1;
        data.order_number = data.order_number || ("ORD-" + new Date().getFullYear() + "-" + String(currentWs.counters.orders).padStart(4, "0"));
        data.order_date = data.order_date || today();
        data.status = data.status || "new";
        data.items = Array.isArray(data.items) ? data.items : [];
        data.subtotal = orderSubtotal(data);
        data.total_amount = orderTotal(data);
        data.paid_amount = Math.min(data.total_amount, Math.max(0, num(data.advance)));
        data.balance = Math.max(0, data.total_amount - data.paid_amount);
        data.delivery_method = data.delivery_method || "courier";
        if (data.items.some(function (item) { return num(item.quantity) <= 0 || num(item.unit_price) < 0 || num(item.unit_cost) < 0; })) return json({ error: "Each order item must have a positive quantity and non-negative prices." }, 422);
        if (data.status === "delivered" && !canApplyOrderStock(currentWs, data, null)) return json({ error: "Not enough stock to deliver this order. Receive or adjust inventory first." }, 422);
        ensureCustomer(currentWs, data);
        rows.unshift(data);
        if (data.status === "delivered") applyOrderStock(currentWs, data);
        if (data.paid_amount > 0) makePayment(currentWs, { direction: "in", amount: data.paid_amount, payment_date: data.order_date, method: data.payment_method || "cash", related_type: "order", related_id: data.id, party_name: data.customer_name, notes: "Advance received for " + data.order_number });
        if (data.due_date) addReminder(currentWs, "Deliver " + data.order_number + " to " + (data.customer_name || "customer"), "delivery", data.due_date, data.delivery_method + (data.shipping_provider ? " · " + data.shipping_provider : ""), data.id);
        if (data.payment_due_date && data.balance > 0) addReminder(currentWs, "Collect " + data.balance + " from " + (data.customer_name || "customer"), "payment", data.payment_due_date, "Payment due for " + data.order_number, data.id);
      } else if (entity === "purchases") {
        currentWs.counters.purchases = num(currentWs.counters.purchases) + 1;
        data.purchase_date = data.purchase_date || today();
        data.status = data.status || "ordered";
        data.items = Array.isArray(data.items) ? data.items : [];
        if (data.items.some(function (item) { return num(item.quantity) <= 0 || num(item.unit_cost) < 0; })) return json({ error: "Each purchase item must have a positive quantity and non-negative cost." }, 422);
        data.subtotal = purchaseSubtotal(data);
        data.total_amount = purchaseTotal(data);
        data.paid_amount = Math.min(data.total_amount, Math.max(0, num(data.paid_amount)));
        data.balance = Math.max(0, data.total_amount - data.paid_amount);
        ensureSupplier(currentWs, data);
        rows.unshift(data);
        if (data.paid_amount > 0) makePayment(currentWs, { direction: "out", amount: data.paid_amount, payment_date: data.purchase_date, method: data.payment_method || "cash", related_type: "purchase", related_id: data.id, party_name: data.supplier_name, notes: "Initial payment for purchase " + data.id });
        if (data.expected_date) addReminder(currentWs, "Expected supplier delivery from " + (data.supplier_name || "supplier"), "delivery", data.expected_date, "Purchase " + data.id, data.id);
        if (data.payment_due_date && data.balance > 0) addReminder(currentWs, "Pay " + data.balance + " to " + (data.supplier_name || "supplier"), "payment", data.payment_due_date, "Payment due for purchase " + data.id, data.id);
        applyPurchaseStock(currentWs, data);
      } else if (entity === "products") {
        data.stock_quantity = num(data.stock_quantity);
        if (data.stock_quantity < 0) return json({ error: "Stock quantity cannot be negative." }, 422);
        rows.unshift(data);
        if (data.stock_quantity > 0) list(currentWs, "stock").unshift({ id: makeId("stk"), product_id: data.id, product_name: data.name, entry_type: "in", quantity: data.stock_quantity, entry_date: today(), reference: data.sku || data.id, notes: "Opening stock when product was created" });
      } else if (entity === "payments") {
        data.payment_date = data.payment_date || today();
        data.direction = data.direction || "in";
        data.amount = num(data.amount);
        if (data.amount <= 0) return json({ error: "Payment amount must be greater than zero." }, 422);
        var paymentValidation = validateLinkedPayment(currentWs, data, null);
        if (paymentValidation) return fail(paymentValidation, 422);
        rows.unshift(data);
        updateOrderPayment(currentWs, data, 1);
        updatePurchasePayment(currentWs, data, 1);
      } else if (entity === "expenses") {
        data.expense_date = data.expense_date || today();
        data.amount = num(data.amount);
        rows.unshift(data);
      } else if (entity === "stock") {
        data.entry_date = data.entry_date || today();
        data.quantity = num(data.quantity);
        if (!["in", "out", "adjustment"].includes(data.entry_type) || data.quantity < 0 || (data.entry_type !== "adjustment" && data.quantity === 0)) {
          return json({ error: "Choose a valid stock movement and quantity." }, 422);
        }
        var product = list(currentWs, "products").find(function (p) { return p.id === data.product_id; });
        if (!product) return json({ error: "Choose an existing inventory product." }, 404);
        if (data.entry_type === "out" && num(product.stock_quantity) < data.quantity) return json({ error: "Not enough stock. Reduce the quantity or record a stock receipt first." }, 422);
        if (data.entry_type === "in") product.stock_quantity = num(product.stock_quantity) + data.quantity;
        else if (data.entry_type === "out") product.stock_quantity = num(product.stock_quantity) - data.quantity;
        else if (data.entry_type === "adjustment") product.stock_quantity = data.quantity;
        data.product_name = product.name;
        rows.unshift(data);
      } else if (entity === "returns") {
        data.return_date = data.return_date || today();
        data.quantity = num(data.quantity);
        if (data.order_id) {
          var linkedOrder = list(currentWs, "orders").find(function (order) { return order.id === data.order_id || order.order_number === data.order_id; });
          if (!linkedOrder) return json({ error: "Choose an existing customer order for this return." }, 422);
          if (!data.customer_name) data.customer_name = linkedOrder.customer_name || "";
          var returnedItem = (linkedOrder.items || []).find(function (item) {
            return (data.product_id && item.product_id === data.product_id) ||
              (!data.product_id && String(item.product_name || "").trim().toLowerCase() === String(data.product_name || "").trim().toLowerCase());
          });
          if (!returnedItem) return json({ error: "Choose a product that belongs to the selected customer order." }, 422);
          if (!data.product_id && returnedItem.product_id) data.product_id = returnedItem.product_id;
          if (!data.product_name) data.product_name = returnedItem.product_name || "";
        }
        if (data.restock === "yes" && (data.quantity <= 0 || !findReturnProduct(currentWs, data))) return json({ error: "Choose an existing product and a return quantity greater than zero." }, 422);
        var returnProduct = findReturnProduct(currentWs, data);
        if (returnProduct) data.product_id = returnProduct.id;
        rows.unshift(data);
        adjustReturnStock(currentWs, data, 1);
        if (num(data.refund_amount) > 0 && data.resolution === "refund") makePayment(currentWs, { direction: "out", amount: num(data.refund_amount), payment_date: data.return_date, method: "cash", party_name: data.customer_name, related_type: "return", related_id: data.id, notes: "Refund for returned item " + data.product_name });
      } else {
        rows.unshift(data);
      }
      log(currentWs, "created", entity, data.order_number || data.name || data.title || data.party_name || data.id);
      return json({ success: true, data: data });
    });
  }
  async function handleUpload(init) {
    var form = init && init.body;
    var file = form && typeof form.get === "function" ? form.get("file") : null;
    if (!file || typeof file.arrayBuffer !== "function") return fail("Choose a receipt file first.");
    if (file.size > 8 * 1024 * 1024) return fail("Receipt file must be 8 MB or smaller.");
    var buffer = new Uint8Array(await file.arrayBuffer());
    var binary = "";
    for (var i = 0; i < buffer.length; i += 32768) binary += String.fromCharCode.apply(null, buffer.subarray(i, Math.min(i + 32768, buffer.length)));
    var key = makeId("receipt");
    var record = { name: file.name || "receipt", type: file.type || "application/octet-stream", data: window.btoa(binary), size: file.size };
    await mutate(function (root) {
      var ws = active(root);
      if (!ws) return;
      if (!ws.data.receipts) ws.data.receipts = {};
      ws.data.receipts[key] = record;
    });
    return json({ receipt_key: key });
  }
  async function handleReceipt(url) {
    var root = await readRoot();
    var ws = active(root);
    var key = url.searchParams.get("key") || "";
    var item = ws && ws.data.receipts ? ws.data.receipts[key] : null;
    if (!item) return fail("Receipt not found on this phone.", 404);
    var binary = window.atob(item.data);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    var safeName = String(item.name).replace(/["\\]/g, "");
    return new Response(bytes, { status: 200, headers: { "Content-Type": item.type, "Content-Disposition": "inline; filename=\"" + safeName + "\"" } });
  }
  async function route(url, init) {
    var method = String((init && init.method) || "GET").toUpperCase();
    if (url.pathname === "/api/auth") return handleAuth(method, init);
    if (url.pathname === "/api/business") return handleBusiness(url, method, init);
    if (url.pathname === "/api/upload" && method === "POST") return handleUpload(init);
    if (url.pathname === "/api/receipt" && method === "GET") return handleReceipt(url);
    return fail("This local feature is not available.", 404);
  }
  window.__BP_OFFLINE_MODE__ = true;
  window.__BP_API_BASE_URL__ = "";
  window.fetch = function (input, init) {
    var raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    var url;
    try { url = new URL(raw, window.location.href); }
    catch (_) { return originalFetch(input, init); }
    if (!url.pathname.startsWith("/api/")) return originalFetch(input, init);
    return route(url, init || {}).catch(function (error) {
      return fail(error && error.message ? error.message : "Local operation failed. Please try again.", 500);
    });
  };
  console.info("Business Plan is running in offline-first local mode.");
})();