import { readFile, writeFile, copyFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

const htmlFile = "www/index.html";
let html = await readFile(htmlFile, "utf8");
await copyFile("scripts/offline-runtime.js", "www/offline-runtime.js");

const files = await readdir("www/assets");
const jsFiles = files.filter((name) => name.endsWith(".js"));
if (jsFiles.length !== 1) throw new Error("Expected exactly one Business Plan JavaScript bundle; found " + jsFiles.length);
const bundlePath = join("www/assets", jsFiles[0]);
let bundle = await readFile(bundlePath, "utf8");
const q = String.fromCharCode(96);

const deliveryDue = "(0,j.jsxs)(" + q + "label" + q + ",{children:[o?" + q + "Delivery due" + q + ":" + q + "Expected arrival" + q + ",(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "date" + q + ",value:l[o?" + q + "due_date" + q + ":" + q + "expected_date" + q + "]??" + q + q + ",onChange:e=>h(o?" + q + "due_date" + q + ":" + q + "expected_date" + q + ",e.target.value)})]})";
const orderStatus = ",(0,j.jsxs)(" + q + "label" + q + ",{children:[o?" + q + "Order status" + q + ":" + q + "Purchase status" + q + ",";
const deliveryAnchor = deliveryDue + orderStatus;
if (!bundle.includes(deliveryAnchor)) throw new Error("Could not locate the existing order form. Refusing to build an incomplete APK.");

const label = (name, control) => "(0,j.jsxs)(" + q + "label" + q + ",{children:[" + q + name + q + "," + control + "]})";
const input = (name, type, value, placeholder) =>
  "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + type + q + ",value:" + value + ",onChange:e=>h(" + q + name + q + ",e.target.value)" +
  (placeholder ? ",placeholder:" + q + placeholder + q : "") + "})";
const simpleInput = (labelText, name, type, placeholder) => label(labelText, input(name, type, "l." + name + "??" + q + q, placeholder));
const fields = [
  "(0,j.jsx)(j.Fragment,{children:o?[",
  label("Payment due date", input("payment_due_date", "date", "l.payment_due_date??" + q + q, "")),
  simpleInput("Recipient phone", "recipient_phone", "tel", "Phone number"),
  label("How to deliver", "(0,j.jsxs)(" + q + "select" + q + ",{value:l.delivery_method??" + q + "courier" + q + ",onChange:e=>h(" + q + "delivery_method" + q + ",e.target.value),children:[" +
    ["courier", "Courier", "local_delivery", "Local delivery", "pickup", "Customer pickup", "digital", "Digital / online", "self_delivery", "Self delivery", "other", "Other"].reduce((acc, value, index, arr) => {
      if (index % 2 !== 0) return acc;
      return acc + "(0,j.jsx)(" + q + "option" + q + ",{value:" + q + arr[index] + q + ",children:" + q + arr[index + 1] + q + "}),";
    }, "") + "]})"),
  simpleInput("Courier / delivery provider", "shipping_provider", "text", "Provider name"),
  simpleInput("Tracking / reference number", "tracking_number", "text", "Tracking number"),
  simpleInput("Tracking link", "tracking_url", "url", "https://..."),
  label("Delivery address", "(0,j.jsx)(" + q + "textarea" + q + ",{value:l.delivery_address??" + q + q + ",onChange:e=>h(" + q + "delivery_address" + q + ",e.target.value),rows:2,placeholder:" + q + "Full delivery address" + q + "})"),
  label("Shipping charge (₹)", "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "number" + q + ",min:" + q + "0" + q + ",step:" + q + "0.01" + q + ",value:l.shipping_charge??0,onChange:e=>h(" + q + "shipping_charge" + q + ",e.target.value)})"),
  "]:null})"
].join(",");
bundle = bundle.replace(deliveryAnchor, deliveryDue + "," + fields + orderStatus);
function replaceOnce(source, before, after, label) {
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(label + ": expected one match, found " + count);
  return source.replace(before, after);
}

// Keep saved order and purchase lines when opening an edit form.
const defaultStatus = "status:" + q + "new" + q + ",payment_method:" + q + "upi" + q;
bundle = replaceOnce(bundle, defaultStatus, "status:s?" + q + "ordered" + q + ":" + q + "new" + q + ",payment_method:(localStorage.getItem(" + q + "bp-country" + q + ")===" + q + "ID" + q + "?" + q + "qris" + q + ":" + q + "upi" + q + ")", "purchase default status");
const itemDefault = "...t??{},...o||s?{items:[{product_id:" + q + q + ",product_name:" + q + q + ",quantity:1,unit_price:0,unit_cost:0}]}:{}";
const preservedItems = "...t??{},...((o||s)?{items:Array.isArray(t?.items)?t.items:[{product_id:" + q + q + ",product_name:" + q + q + ",quantity:1,unit_price:0,unit_cost:0}]}:{})";
bundle = replaceOnce(bundle, itemDefault, preservedItems, "preserve saved order and purchase items");
const oldStatuses = "children:(o?[" + q + "new" + q + "," + q + "confirmed" + q + "," + q + "processing" + q + "," + q + "ready" + q + "," + q + "shipped" + q + "," + q + "delivered" + q + "]:[" + q + "ordered" + q + "," + q + "received" + q + "]).map";
const newStatuses = "children:(o?[" + q + "new" + q + "," + q + "confirmed" + q + "," + q + "processing" + q + "," + q + "ready" + q + "," + q + "shipped" + q + "," + q + "delivered" + q + "," + q + "cancelled" + q + "]:[" + q + "ordered" + q + "," + q + "received" + q + "]).map";
bundle = replaceOnce(bundle, oldStatuses, newStatuses, "cancelled order status");

// Add structured contact/address and local tax-reference fields without changing legacy data.
const addressNotes = "I(" + q + "Address" + q + "," + q + "address" + q + "),I(" + q + "Notes" + q + "," + q + "notes" + q + "," + q + "textarea" + q + ")";
const structuredAddressNotes = "I(" + q + "Address" + q + "," + q + "address" + q + "),I(" + q + "City" + q + "," + q + "city" + q + "),I(" + q + "State / Province" + q + "," + q + "state" + q + "),I(" + q + "Postal code" + q + "," + q + "postal_code" + q + "),I(" + q + "Country" + q + "," + q + "country" + q + "),I(" + q + "Tax registration ID" + q + "," + q + "tax_id" + q + "),I(" + q + "Notes" + q + "," + q + "notes" + q + "," + q + "textarea" + q + ")";
if (bundle.split(addressNotes).length !== 3) throw new Error("Expected customer and supplier address forms.");
bundle = bundle.replaceAll(addressNotes, structuredAddressNotes);
const productSkuCategory = "I(" + q + "SKU / code" + q + "," + q + "sku" + q + "),I(" + q + "Category" + q;
const productCodes = "I(" + q + "SKU / code" + q + "," + q + "sku" + q + "),I(" + q + "Barcode" + q + "," + q + "barcode" + q + "),I(" + q + "Product tax code (HSN/SAC etc.)" + q + "," + q + "tax_code" + q + "),I(" + q + "Category" + q;
bundle = replaceOnce(bundle, productSkuCategory, productCodes, "product barcode and tax code fields");

// Supplier purchase form: supplier reference, payment due date, deposit and extra costs.
const purchaseExtras = [
  simpleInput("Supplier invoice / bill reference", "supplier_reference", "text", "Supplier invoice number"),
  label("Supplier payment due date", input("payment_due_date", "date", "l.payment_due_date??" + q + q, "")),
  label("Amount paid now", "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "number" + q + ",min:" + q + "0" + q + ",step:" + q + "0.01" + q + ",value:l.paid_amount??0,onChange:e=>h(" + q + "paid_amount" + q + ",e.target.value)})"),
  label("Payment method", "(0,j.jsxs)(" + q + "select" + q + ",{value:l.payment_method??" + q + "cash" + q + ",onChange:e=>h(" + q + "payment_method" + q + ",e.target.value),children:[(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "cash" + q + ",children:" + q + "Cash" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "bank" + q + ",children:" + q + "Bank transfer" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "card" + q + ",children:" + q + "Card" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "other" + q + ",children:" + q + "Other" + q + "})]})"),
  label("Discount", "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "number" + q + ",min:" + q + "0" + q + ",step:" + q + "0.01" + q + ",value:l.discount??0,onChange:e=>h(" + q + "discount" + q + ",e.target.value)})"),
  label("Tax amount", "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "number" + q + ",min:" + q + "0" + q + ",step:" + q + "0.01" + q + ",value:l.tax??0,onChange:e=>h(" + q + "tax" + q + ",e.target.value)})"),
  label("Shipping / extra charges", "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "number" + q + ",min:" + q + "0" + q + ",step:" + q + "0.01" + q + ",value:l.shipping_charge??0,onChange:e=>h(" + q + "shipping_charge" + q + ",e.target.value)})")
].join(",");
const purchaseBranchAnchor = "]:null})" + orderStatus;
const purchaseBranch = "]:s?[" + purchaseExtras + "]:null})" + orderStatus;
bundle = replaceOnce(bundle, purchaseBranchAnchor, purchaseBranch, "purchase-specific form fields");

// Make custom items explicit: they do not change inventory unless an inventory product is selected.
bundle = bundle.replace("Or enter product name", "Non-stock item name (not tracked in inventory)");

// Do not advertise team invitations while secure staff sign-in is unavailable.
const staffCard = "staff:{title:" + q + "Team access" + q + ",subtitle:" + q + "Invite team members with role-based permissions." + q + ",add:" + q + "Add team member" + q;
const staffDisabled = "staff:{title:" + q + "Team access" + q + ",subtitle:" + q + "Secure staff sign-in is not available yet. Team invitations are temporarily disabled." + q + ",add:" + q + q;
bundle = replaceOnce(bundle, staffCard, staffDisabled, "disable incomplete staff invitations");

// Do not imply that a local recovery code transfers data to another phone.
const oldWorkspaceHelp = "Your browser stays connected for up to one year. To open this workspace on another device, use its Business ID and the Recovery Code you saved when creating it.";
const newWorkspaceHelp = "Business records are stored on this phone. To move them to another phone, download a backup here and restore it on the new device. Business ID and Recovery Code alone do not transfer records.";
bundle = replaceOnce(bundle, oldWorkspaceHelp, newWorkspaceHelp, "workspace transfer guidance");


const unsafeHomeAdd = "Te=e=>{ie({entity:e??(m===`home`||m===`insights`||m===`reports`||m===`activity`?`orders`:m)})}";
const safeHomeAdd = "Te=e=>{ie({entity:typeof e===`string`?e:(m===`home`||m===`insights`||m===`reports`||m===`activity`?`orders`:m)})}";
if (!bundle.includes(unsafeHomeAdd)) throw new Error("Could not locate Home add handler; refusing to leave the React-event save bug in place.");
bundle = bundle.replace(unsafeHomeAdd, safeHomeAdd);

const unsafeAddTitle = "`Add ${tn[e]?.toLowerCase()??e}`";
const safeAddTitle = "`Add ${typeof e===`string`?(tn[e]?.toLowerCase()??e):`record`}`";
if (!bundle.includes(unsafeAddTitle)) throw new Error("Could not locate record modal title; refusing an unsafe title fallback.");
bundle = bundle.replace(unsafeAddTitle, safeAddTitle);

const onlineLabel = "fe?" + q + "Connected" + q + ":" + q + "Offline · records need internet" + q;
bundle = bundle.replace(onlineLabel, "fe?" + q + "On-device data" + q + ":" + q + "On-device data" + q);
await writeFile(bundlePath, bundle, "utf8");

const cssFiles = files.filter((name) => name.endsWith(".css"));
if (cssFiles.length !== 1) throw new Error("Expected exactly one Business Plan stylesheet; found " + cssFiles.length);
const cssPath = join("www/assets", cssFiles[0]);
let css = await readFile(cssPath, "utf8");
const viewportFix = `
/* bp-mobile-overflow-guard */
html,body,#root{width:100%;max-width:100%;overflow-x:hidden}
.app-shell{width:100%;max-width:100vw;overflow-x:clip}
.main-area,.content-wrap,.dashboard-middle,.dashboard-lower,.reports-grid,.settings-layout,.metric-grid,.page-heading,.topbar,.topbar-left,.topbar-right,.records-panel,.record-modal,.record-form,.form-grid{min-width:0;max-width:100%}
.content-wrap{width:100%}
.heading-actions{max-width:100%;flex-wrap:wrap}
.table-scroll{width:100%;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain}
.record-modal{width:min(680px,calc(100vw - 16px))}
.form-grid>*{min-width:0}
.record-form input,.record-form select,.record-form textarea{min-width:0;max-width:100%}
`;
if (!css.includes("bp-mobile-overflow-guard")) css += viewportFix;
await writeFile(cssPath, css, "utf8");

html = html.replace(/<script[^>]*offline-runtime\.js[^>]*><\/script>\s*/g, "");
if (!html.includes("</head>")) throw new Error("www/index.html has no </head> tag.");
html = html.replace("</head>", '<script src="/offline-runtime.js"></script>\n</head>');
await writeFile(htmlFile, html, "utf8");

if (!bundle.includes("Payment due date") || !bundle.includes("Tracking / reference number") || !html.includes("offline-runtime.js")) {
  throw new Error("Offline build verification failed.");
}
console.log("Existing Business Plan bundle patched for local workspace data, orders, payments, reminders, inventory, expenses, reports, local backups, receipts and delivery tracking.");