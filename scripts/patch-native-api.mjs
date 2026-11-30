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
const orderStatus = ",(0,j.jsxs)(" + q + "label" + q + ",{children:[" + q + "Order status" + q;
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