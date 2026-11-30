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
  simpleInput("Delivery city", "delivery_city", "text", "City"),
  simpleInput("Delivery state / province", "delivery_state", "text", "State / province"),
  simpleInput("Delivery postal code", "delivery_postal_code", "text", "Postal code"),
  simpleInput("Delivery country", "delivery_country", "text", "Country"),
  label("Shipping charge (₹)", "(0,j.jsx)(" + q + "input" + q + ",{type:" + q + "number" + q + ",min:" + q + "0" + q + ",step:" + q + "0.01" + q + ",value:l.shipping_charge??0,onChange:e=>h(" + q + "shipping_charge" + q + ",e.target.value)})"),
  "]:null})"
].join(",");
bundle = bundle.replace(deliveryAnchor, deliveryDue + "," + fields + orderStatus);
const formTranslations = JSON.parse(await readFile("scripts/form-translations.json", "utf8"));
const dictionaryAnchor = "}};function Zt(e,t){return!t||t===" + q + "en" + q + "?e:";
if (!bundle.includes(dictionaryAnchor)) throw new Error("Could not locate translation dictionary for form labels.");
bundle = bundle.replace(dictionaryAnchor, "}};Object.assign(Xt," + JSON.stringify(formTranslations) + ");function Zt(e,t){return!t||t===" + q + "en" + q + "?e:");
const countryProfiles = {
  IN:{name:"India",timezone:"Asia/Kolkata",locale:"en-IN"}, ID:{name:"Indonesia",timezone:"Asia/Jakarta",locale:"id-ID"},
  US:{name:"United States",timezone:"America/New_York",locale:"en-US"}, GB:{name:"United Kingdom",timezone:"Europe/London",locale:"en-GB"},
  MY:{name:"Malaysia",timezone:"Asia/Kuala_Lumpur",locale:"ms-MY"}, SG:{name:"Singapore",timezone:"Asia/Singapore",locale:"en-SG"}, AE:{name:"United Arab Emirates",timezone:"Asia/Dubai",locale:"ar-AE"},
  AU:{name:"Australia",timezone:"Australia/Sydney",locale:"en-AU"}, CA:{name:"Canada",timezone:"America/Toronto",locale:"en-CA"}, PK:{name:"Pakistan",timezone:"Asia/Karachi",locale:"ur-PK"},
  BD:{name:"Bangladesh",timezone:"Asia/Dhaka",locale:"bn-BD"}, PH:{name:"Philippines",timezone:"Asia/Manila",locale:"en-PH"}, JP:{name:"Japan",timezone:"Asia/Tokyo",locale:"ja-JP"}, CN:{name:"China",timezone:"Asia/Shanghai",locale:"zh-CN"},
  DE:{name:"Germany",timezone:"Europe/Berlin",locale:"de-DE"}, FR:{name:"France",timezone:"Europe/Paris",locale:"fr-FR"}, ES:{name:"Spain",timezone:"Europe/Madrid",locale:"es-ES"},
  BR:{name:"Brazil",timezone:"America/Sao_Paulo",locale:"pt-BR"}, ZA:{name:"South Africa",timezone:"Africa/Johannesburg",locale:"en-ZA"}, NG:{name:"Nigeria",timezone:"Africa/Lagos",locale:"en-NG"},
  MX:{name:"Mexico",timezone:"America/Mexico_City",locale:"es-MX"}, NP:{name:"Nepal",timezone:"Asia/Kathmandu",locale:"ne-NP"}
};
const countryOptions = Object.entries(countryProfiles).map(([code,profile])=>"(0,j.jsx)("+q+"option"+q+",{value:"+q+code+q+",children:"+q+profile.name+q+"})").join(",");
const countryControl = "(0,j.jsxs)("+q+"label"+q+",{children:["+q+"Country / region"+q+",(0,j.jsxs)("+q+"select"+q+",{value:l.country??"+q+"IN"+q+",onChange:e=>{let code=e.target.value,profile=window.__BP_COUNTRY_PROFILES__[code]||window.__BP_COUNTRY_PROFILES__.IN;u(state=>({...state,country:code,timezone:profile.timezone}));localStorage.setItem("+q+"bp-country"+q+",code);localStorage.setItem("+q+"bp-timezone"+q+",profile.timezone);localStorage.setItem("+q+"bp-locale"+q+",(l.language==="+q+"en"+q+"?profile.locale:({id:"+q+"id-ID"+q+",hi:"+q+"hi-IN"+q+",es:"+q+"es-ES"+q+",fr:"+q+"fr-FR"+q+",de:"+q+"de-DE"+q+",pt:"+q+"pt-BR"+q+",ar:"+q+"ar-AE"+q+",zh:"+q+"zh-CN"+q+",ja:"+q+"ja-JP"+q+",ko:"+q+"ko-KR"+q+",ms:"+q+"ms-MY"+q+"})[l.language]||profile.locale))},children:["+countryOptions+"]})]})"
const businessTaxField = "(0,j.jsxs)("+q+"label"+q+",{children:["+q+"Business tax registration ID (GSTIN / NPWP)"+q+",(0,j.jsx)("+q+"input"+q+",{value:l.tax_id??"+q+q+",onChange:e=>u(state=>({...state,tax_id:e.target.value})),placeholder:"+q+"Enter only if registered"+q+"})]})";
const currencyRowAnchor = "(0,j.jsxs)("+q+"div"+q+",{className:"+q+"settings-row"+q+",children:[(0,j.jsxs)("+q+"label"+q+",{children:["+q+"Currency"+q;
if (!bundle.includes(currencyRowAnchor)) throw new Error("Could not locate currency settings row for country selector.");
bundle = bundle.replace(currencyRowAnchor, countryControl + "," + businessTaxField + "," + currencyRowAnchor);
const currencyIdr = "(0,j.jsx)("+q+"option"+q+",{value:"+q+"IDR"+q+",children:"+q+"IDR (Rp)"+q+"})";
const moreCurrencies = [["EUR","EUR (€)"],["GBP","GBP (£)"],["MYR","MYR (RM)"],["SGD","SGD (S$)"],["AED","AED (د.إ)"],["AUD","AUD (A$)"],["CAD","CAD (C$)"],["PKR","PKR (Rs)"],["BDT","BDT (৳)"],["PHP","PHP (₱)"],["JPY","JPY (¥)"],["CNY","CNY (¥)"],["BRL","BRL (R$)"],["ZAR","ZAR (R)"],["NGN","NGN (₦)"],["MXN","MXN ($)"],["NPR","NPR (रु)"]];
const extraCurrencyOptions = moreCurrencies.map(([code,name])=>"(0,j.jsx)("+q+"option"+q+",{value:"+q+code+q+",children:"+q+name+q+"})").join(",");
if (bundle.includes(currencyIdr)) bundle = bundle.replace(currencyIdr,currencyIdr+","+extraCurrencyOptions);
const moneyFormat = "F=(e,t="+q+"INR"+q+")=>new Intl.NumberFormat((localStorage.getItem("+q+"bp-locale"+q+")||"+q+"en-IN"+q+"),{style:"+q+"currency"+q+",currency:t}).format(Number(e)||0)";
const oldMoneyFormat = "F=(e,t="+q+"INR"+q+")=>new Intl.NumberFormat("+q+"en-IN"+q+",{style:"+q+"currency"+q+",currency:t,maximumFractionDigits:t==="+q+"USD"+q+"?2:0}).format(Number(e)||0)";
if (bundle.includes(oldMoneyFormat)) bundle = replaceOnce(bundle,oldMoneyFormat,moneyFormat,"locale-aware money formatting");
const oldDateFormat = "nn=()=>new Date(Date.now()+330*60*1e3).toISOString().slice(0,10)";
const newDateFormat = "nn=()=>{let parts=new Intl.DateTimeFormat("+q+"en-CA"+q+",{timeZone:localStorage.getItem("+q+"bp-timezone"+q+")||"+q+"Asia/Kolkata"+q+",year:"+q+"numeric"+q+",month:"+q+"2-digit"+q+",day:"+q+"2-digit"+q+"}).formatToParts(new Date()),values={};parts.forEach(part=>{if(part.type!=="+q+"literal"+q+")values[part.type]=part.value});return values.year+"+q+"-"+q+"+values.month+"+q+"-"+q+"+values.day}";
if (bundle.includes(oldDateFormat)) bundle = replaceOnce(bundle,oldDateFormat,newDateFormat,"timezone-aware date default");
const settingsLoadAnchor = "ee(o.data),w(s.data);let c=";
const settingsLoadReplacement = "ee(o.data),w(s.data);localStorage.setItem("+q+"bp-country"+q+",o.data.country||"+q+"IN"+q+");localStorage.setItem("+q+"bp-timezone"+q+",o.data.timezone||(window.__BP_COUNTRY_PROFILES__[o.data.country||"+q+"IN"+q+"]||window.__BP_COUNTRY_PROFILES__.IN).timezone);let c=(typeof localStorage<"+q+"u"+q+"?localStorage.getItem("+q+"bp-language"+q+"):null)||o.data.language||"+q+"en"+q+";let profile=window.__BP_COUNTRY_PROFILES__[o.data.country||"+q+"IN"+q+"]||window.__BP_COUNTRY_PROFILES__.IN;localStorage.setItem("+q+"bp-locale"+q+",(c==="+q+"en"+q+"?profile.locale:({id:"+q+"id-ID"+q+",hi:"+q+"hi-IN"+q+",es:"+q+"es-ES"+q+",fr:"+q+"fr-FR"+q+",de:"+q+"de-DE"+q+",pt:"+q+"pt-BR"+q+",ar:"+q+"ar-AE"+q+",zh:"+q+"zh-CN"+q+",ja:"+q+"ja-JP"+q+",ko:"+q+"ko-KR"+q+",ms:"+q+"ms-MY"+q+"})[c]||profile.locale));"
if (bundle.includes(settingsLoadAnchor)) bundle = replaceOnce(bundle,settingsLoadAnchor,settingsLoadReplacement,"initialize country and locale settings");
const rtlAnchor = "document.documentElement.lang=e||"+q+"en"+q+";let t=t=>";
const rtlReplacement = "document.documentElement.lang=e||"+q+"en"+q+";document.documentElement.dir=e==="+q+"ar"+q+"?"+q+"rtl"+q+":"+q+"ltr"+q+";let t=t=>";
if (bundle.includes(rtlAnchor)) bundle = replaceOnce(bundle,rtlAnchor,rtlReplacement,"Arabic right-to-left page direction");
const localeOnChangeAnchor = "if(re(e),localStorage.setItem("+q+"bp-language"+q+",e),Ae)";
const localeOnChangeReplacement = "if(re(e),localStorage.setItem("+q+"bp-language"+q+",e),localStorage.setItem("+q+"bp-locale"+q+",(e==="+q+"en"+q+"?(window.__BP_COUNTRY_PROFILES__[localStorage.getItem("+q+"bp-country"+q+")||"+q+"IN"+q+"]||window.__BP_COUNTRY_PROFILES__.IN).locale:({id:"+q+"id-ID"+q+",hi:"+q+"hi-IN"+q+",es:"+q+"es-ES"+q+",fr:"+q+"fr-FR"+q+",de:"+q+"de-DE"+q+",pt:"+q+"pt-BR"+q+",ar:"+q+"ar-AE"+q+",zh:"+q+"zh-CN"+q+",ja:"+q+"ja-JP"+q+",ko:"+q+"ko-KR"+q+",ms:"+q+"ms-MY"+q+"})[e]||"+q+"en-US"+q+")),Ae)"
if (bundle.includes(localeOnChangeAnchor)) bundle = replaceOnce(bundle,localeOnChangeAnchor,localeOnChangeReplacement,"update number locale on language change");
// Language updates text only; country and currency settings remain separate from existing saved orders.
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
const structuredAddressNotes = "I("+q+"Address"+q+","+q+"address"+q+"),I("+q+"City"+q+","+q+"city"+q+"),I("+q+"State / Province"+q+","+q+"state"+q+"),I("+q+"Postal code"+q+","+q+"postal_code"+q+"),I("+q+"Country"+q+","+q+"country"+q+"),I("+q+"Tax registration ID"+q+","+q+"tax_id"+q+"),I("+q+"Notes"+q+","+q+"notes"+q+","+q+"textarea"+q+")";
if (bundle.split(addressNotes).length !== 3) throw new Error("Expected customer and supplier address forms.");
bundle = bundle.replaceAll(addressNotes, structuredAddressNotes);
const productSkuCategory = "I(" + q + "SKU / code" + q + "," + q + "sku" + q + "),I(" + q + "Category" + q;
const productCodes = "I(" + q + "SKU / code" + q + "," + q + "sku" + q + "),I(" + q + "Barcode" + q + "," + q + "barcode" + q + "),I(" + q + "Product tax code (HSN/SAC etc.)" + q + "," + q + "tax_code" + q + "),I(" + q + "Category" + q;
bundle = replaceOnce(bundle, productSkuCategory, productCodes, "product barcode and tax code fields");

// Supplier purchase form: supplier reference, payment due date, deposit and extra costs.
const purchaseExtras = [
  simpleInput("Supplier invoice / bill reference", "supplier_reference", "text", "Supplier invoice number"),
  label("Supplier payment due date", input("payment_due_date", "date", "l.payment_due_date??" + q + q, "")),
  label("Initial amount paid (new purchase only)", "(0,j.jsx)("+q+"input"+q+",{type:"+q+"number"+q+",min:"+q+"0"+q+",step:"+q+"0.01"+q+",value:l.paid_amount??0,disabled:!!l.id,onChange:e=>h("+q+"paid_amount"+q+",e.target.value)})"),
  label("Payment method", "(0,j.jsxs)(" + q + "select" + q + ",{value:l.payment_method??(localStorage.getItem(" + q + "bp-country" + q + ")===" + q + "ID" + q + "?" + q + "qris" + q + ":" + q + "cash" + q + "),onChange:e=>h(" + q + "payment_method" + q + ",e.target.value),children:[(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "cash" + q + ",children:" + q + "Cash" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "upi" + q + ",children:" + q + "UPI" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "qris" + q + ",children:" + q + "QRIS" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "bank" + q + ",children:" + q + "Bank transfer" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "card" + q + ",children:" + q + "Card" + q + "}),(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "other" + q + ",children:" + q + "Other" + q + "})]})"),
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


// Region-aware choices, returns, generic currency labels and complete invoice details.
const returnFieldsAnchor = "rn[e]??[];return(0,j.jsx)(";
if (!bundle.includes(returnFieldsAnchor)) throw new Error("Could not locate dynamic return form fields.");
const returnFieldsReplacement = "e===" + q + "returns" + q + "?rn.returns.map(field=>field.name===" + q + "order_id" + q + "?{...field,type:" + q + "select" + q + ",options:[{value:" + q + q + ",label:" + q + "Choose order" + q + "},...(i.orders??[]).map(order=>({value:order.id,label:(order.order_number||order.id)+" + q + " · " + q + "+(order.customer_name||" + q + q + ")}))]}:field.name===" + q + "product_name" + q + "?{...field,type:" + q + "select" + q + ",options:[{value:" + q + q + ",label:" + q + "Choose product" + q + "},...(i.products??[]).map(product=>({value:product.name,label:product.name}))]}:field):";
bundle = replaceOnce(bundle, returnFieldsAnchor, returnFieldsReplacement + returnFieldsAnchor, "return order and product selectors");

const upiOption = "(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "upi" + q + ",children:" + q + "UPI" + q + "})";
const qrisOption = "(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "qris" + q + ",children:" + q + "QRIS" + q + "})";
const cashOption = "(0,j.jsx)(" + q + "option" + q + ",{value:" + q + "cash" + q + ",children:" + q + "Cash" + q + "})";
if (bundle.includes(upiOption + "," + cashOption)) bundle = replaceOnce(bundle, upiOption + "," + cashOption, upiOption + "," + qrisOption + "," + cashOption, "QRIS advance payment option");
const paymentUpi = "{value:" + q + "upi" + q + ",label:" + q + "UPI" + q + "}";
const paymentBank = "{value:" + q + "bank" + q + ",label:" + q + "Bank transfer" + q + "}";
if (bundle.includes(paymentUpi + "," + paymentBank)) bundle = replaceOnce(bundle, paymentUpi + "," + paymentBank, paymentUpi + ",{value:" + q + "qris" + q + ",label:" + q + "QRIS" + q + "}," + paymentBank, "QRIS payment list option");

// Do not display rupee symbols on generic amount labels. Currency formatting uses the selected workspace currency.
for (const amountLabel of ["Purchase price (₹)","Selling price (₹)","Amount (₹)","Refund amount (₹)","Advance received (₹)","Shipping charge (₹)","Unit cost (₹)","Discount (₹)","Tax (₹)"]) {
  bundle = bundle.replaceAll(amountLabel, amountLabel.replace(" (₹)", ""));
}

// Include country-specific registration/contact details on printable invoices.
const sellerAddress = "r.address&&(0,j.jsx)(" + q + "small" + q + ",{children:r.address})";
if (bundle.includes(sellerAddress)) bundle = replaceOnce(bundle,sellerAddress,sellerAddress+",r.tax_id&&(0,j.jsx)(" + q + "small" + q + ",{children:" + q + "Tax ID: " + q + "+r.tax_id})","invoice seller tax registration");
const buyerDue = "(0,j.jsxs)(" + q + "small" + q + ",{children:[" + q + "Due date: " + q + ",e.due_date||" + q + "As agreed" + q + "]})";
const buyerDetails = buyerDue + ",e.customer_phone&&(0,j.jsx)(" + q + "small" + q + ",{children:e.customer_phone}),(e.delivery_address||e.customer_address)&&(0,j.jsx)(" + q + "small" + q + ",{children:e.delivery_address||e.customer_address}),e.payment_due_date&&(0,j.jsx)(" + q + "small" + q + ",{children:" + q + "Payment due: " + q + "+e.payment_due_date}),e.customer_tax_id&&(0,j.jsx)(" + q + "small" + q + ",{children:" + q + "Tax ID: " + q + "+e.customer_tax_id})";
if (bundle.includes(buyerDue)) bundle = replaceOnce(bundle,buyerDue,buyerDetails,"invoice buyer contact and tax details");
const invoiceTax = "Number(e.tax)>0&&(0,j.jsxs)(" + q + "div" + q + ",{className:" + q + "invoice-subtotal" + q + ",children:[(0,j.jsx)(" + q + "span" + q + ",{children:" + q + "Tax" + q + "}),(0,j.jsx)(" + q + "b" + q + ",{children:F(e.tax,n)})]}),";
const invoiceShipping = "Number(e.shipping_charge)>0&&(0,j.jsxs)(" + q + "div" + q + ",{className:" + q + "invoice-subtotal" + q + ",children:[(0,j.jsx)(" + q + "span" + q + ",{children:" + q + "Shipping charge" + q + "}),(0,j.jsx)(" + q + "b" + q + ",{children:F(e.shipping_charge,n)})]}),";
if (bundle.includes(invoiceTax)) bundle = replaceOnce(bundle,invoiceTax,invoiceShipping+invoiceTax,"invoice shipping amount");

if (!bundle.includes("QRIS") || !bundle.includes("Choose product") || !bundle.includes("Delivery postal code")) throw new Error("Regional form checks failed.");
const unsafeHomeAdd = "Te=e=>{ie({entity:e??(m===`home`||m===`insights`||m===`reports`||m===`activity`?`orders`:m)})}";
const safeHomeAdd = "Te=e=>{ie({entity:typeof e===`string`?e:(m===`home`||m===`insights`||m===`reports`||m===`activity`?`orders`:m)})}";
if (!bundle.includes(unsafeHomeAdd)) throw new Error("Could not locate Home add handler; refusing to leave the React-event save bug in place.");
bundle = bundle.replace(unsafeHomeAdd, safeHomeAdd);

const unsafeAddTitle = "`Add ${tn[e]?.toLowerCase()??e}`";
const safeAddTitle = "`Add ${typeof e===`string`?(tn[e]?.toLowerCase()??e):`record`}`";
if (!bundle.includes(unsafeAddTitle)) throw new Error("Could not locate record modal title; refusing an unsafe title fallback.");
bundle = bundle.replace(unsafeAddTitle, safeAddTitle);

const profileInjectionAnchor = "window.__BP_API_BASE_URL__=";
if (!bundle.includes(profileInjectionAnchor)) throw new Error("Could not locate local app bootstrap for country profiles.");
bundle = replaceOnce(bundle,profileInjectionAnchor,"window.__BP_COUNTRY_PROFILES__="+JSON.stringify(countryProfiles)+";"+profileInjectionAnchor,"country profile injection");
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