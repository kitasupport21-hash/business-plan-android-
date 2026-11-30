import { readFile, writeFile } from "node:fs/promises";

const file = "www/index.html";
const apiOrigin = "https://business-plan.higgsfield.app";
const html = await readFile(file, "utf8");

if (html.includes("X-Business-Plan-Native")) {
  console.log("Native API bootstrap already present.");
  process.exit(0);
}

const bootstrap = `<script>
(function () {
  var apiOrigin = ${JSON.stringify(apiOrigin)};
  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    var parsed;
    try { parsed = new URL(rawUrl, window.location.href); }
    catch (_) { return nativeFetch(input, init); }
    if (parsed.origin !== apiOrigin || !parsed.pathname.startsWith("/api/")) {
      return nativeFetch(input, init);
    }
    var headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init && init.headers) new Headers(init.headers).forEach(function (value, key) {
      headers.set(key, value);
    });
    headers.set("X-Business-Plan-Native", "1");
    return nativeFetch(input, Object.assign({}, init || {}, { headers: headers }));
  };
})();
</script>`;

if (!html.includes("</head>")) throw new Error("www/index.html has no </head> tag.");
await writeFile(file, html.replace("</head>", bootstrap + "\n</head>"));
console.log("Native API transport bootstrap added.");
