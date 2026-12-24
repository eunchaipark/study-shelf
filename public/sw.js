// 서재 — app-shell service worker.
// Precaches the shell (page, scripts, styles, icons, vendor libraries) so the
// reader still opens offline; book content itself lives in IndexedDB, not here.
// A template: vite.config.js fills in the version and the built files.
const SHELL_CACHE = "seojae-shell-v__VERSION__-__BUILD__";
// The Firebase SDK and the typefaces come from other addresses and are kept
// from one version to the next: thrown away with every deploy, they left the
// first offline launch after it without sync and in a stand-in font.
const SDK_CACHE = "seojae-sdk";
const FONT_CACHE = "seojae-fonts";
// What another app shared with this one, until the page takes it in.
const SHARED_CACHE = "seojae-shared";
const CURRENT_CACHES = [SHELL_CACHE, SDK_CACHE, FONT_CACHE, SHARED_CACHE];

// The scripts and styles this build made, by names that change with their
// content. The page names the first of them, and those the rest.
const BUILD_FILES = [/* __BUILD_FILES__ */];
const SHELL_URLS = [
  "./",
  "./index.html",
  ...BUILD_FILES,
  "./manifest.json",
  "./vendor/marked.min.js",
  "./vendor/purify.min.js",
  "./vendor/highlight.min.js",
  "./vendor/jszip/jszip.min.js",
  "./vendor/katex/katex.min.css",
  "./vendor/katex/katex.min.js",
  "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-32.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(
        // cache:"reload" bypasses the browser's own HTTP cache for each
        // fetch — same reasoning as handleNavigation below: GitHub Pages
        // sends Cache-Control: max-age=600 on every file, so a plain
        // cache.addAll() could precache stale copies for up to 10 minutes
        // after a deploy instead of what was just pushed.
        // a missing file fails the install rather than being cached as a 404
        SHELL_URLS.map((url) => fetch(url, { cache: "reload" }).then(async (res) => {
          if (!res.ok) throw new Error("shell asset " + url + " -> " + res.status);
          // While a deploy spreads, this file and the page can come from
          // different builds. A page kept beside scripts it doesn't ask for
          // would open to nothing offline: fail, and install on a later visit.
          if (url === "./" || url === "./index.html") {
            const asks = (await res.clone().text()).match(/\.\/assets\/[\w.-]+/g) || [];
            if (!asks.length || !asks.every((f) => BUILD_FILES.includes(f))) throw new Error("the page is from another build");
          }
          return cache.put(url, res);
        }))
      ))
      .then(() => self.skipWaiting())
  );
});

// The shell that was in use before this one stays until the next: this can
// happen between a page that came from there and its scripts, and without a
// connection that page then opened to nothing. An install that broke off, or
// was never used, leaves a shell as well, so each is marked as its worker takes
// over. Up to version 90 none was, and the oldest is the one in use; up to 85
// they had no build in their name, and are not wanted back (see withoutScripts
// in index.html).
const MARK = "./in-charge";
async function shellBefore(names) {
  let last = null, since = -1;
  for (const n of names.filter((n) => /^seojae-shell-v\d+-/.test(n))) {
    const mark = await (await caches.open(n)).match(MARK), at = mark ? Number(await mark.text()) : 0;
    if (at > since) { last = n; since = at; }
  }
  return last;
}
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((n) => !CURRENT_CACHES.includes(n)), last = await shellBefore(old);
    await Promise.all(old.filter((n) => n !== last).map((n) => caches.delete(n)));
    await (await caches.open(SHELL_CACHE)).put(MARK, new Response(String(Date.now()))).catch(() => {});
    await self.clients.claim();
  })());
});

function isFontRequest(url) {
  return url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com" ||
    (url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/npm/pretendard@")) ||
    (url.hostname === "hangeul.pstatic.net" && url.pathname.startsWith("/hangeul_static/webfont/"));
}

// The SDK's own files, so that sync still starts offline. What Firestore
// sends and receives (firestore.googleapis.com) is live data and is left alone.
function isFirebaseSdkRequest(url) {
  return url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
}

// Both have their version in the address: one URL is one file for good, and a
// copy of it is used without asking again. The stylesheets that list the fonts
// can change, so a cached one is used at once and refreshed behind it. They
// must be fetched in CORS mode (the page's <link>s say crossorigin): a no-cors
// answer is opaque, can't be told apart from a failure, and was never being
// stored at all.
async function handleKept(request, url, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const sheet = url.hostname === "fonts.googleapis.com" || url.pathname.endsWith(".css");
  if (cached && !sheet) return cached;
  const network = fetch(request)
    .then((res) => { if (res && res.ok) cache.put(request, res.clone()); return res; })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

// Cache-first for same-origin shell assets, with a network fallback that
// backfills the cache (covers files added after the last SW install). A page of
// the version before gets its scripts from the shell they came with: their
// names change with what is in them, so one found is the right one.
async function handleShellRequest(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = (await cache.match(request)) || (request.url.includes("/assets/") && (await caches.match(request)));
  if (cached) return cached;
  try {
    const res = await fetch(request, { cache: "reload" });
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    return Response.error();
  }
}

// Network-first for navigations so users get the newest shell when online,
// falling back to the cached shell when offline. cache:"reload" bypasses the
// *browser's own* HTTP cache for this fetch — GitHub Pages serves index.html
// with Cache-Control: max-age=600, so without this, "network-first" could
// still silently hand back a stale copy for up to 10 minutes after a deploy.
// The network gets a few seconds; on a weak signal, waiting on it left the
// app blank until the request finally gave up. Past that the cached shell
// opens, and the page's own update check finds the newer one in the
// background when it lands.
const NAV_TIMEOUT_MS = 3500;
async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = cache.match("./index.html");
  // The page is only ever cached by an install, together with the scripts and
  // styles it names. Stored from here, a newer page could sit in the cache
  // without them, and the next launch offline would open to nothing.
  const network = fetch(request, { cache: "reload" });
  network.catch(() => {});
  try {
    const res = await Promise.race([
      network,
      new Promise((_, reject) => setTimeout(() => reject(new Error("nav timeout")), NAV_TIMEOUT_MS)),
    ]);
    if (res && res.ok) return res;
    return (await cached) || res;
  } catch (e) {
    return (await cached) || (await cache.match(request)) || Response.error();
  }
}

// Only the app's own page is answered from the shell. Any other page in scope
// goes to the network as if there were no worker.
function isAppShellNavigation(url) {
  const base = new URL("./", self.location.href).pathname;
  return url.origin === self.location.origin &&
    (url.pathname === base || url.pathname === base + "index.html");
}

// Files shared from another app arrive as a form sent to the page (see
// share_target in manifest.json). They are put aside, and the page opened to
// take them in. Words on their own become a note.
async function takeShared(request) {
  try {
    const form = await request.formData();
    const files = form.getAll("files").filter((f) => f && f.size);
    const words = [form.get("text"), form.get("url")].filter(Boolean).join("\n\n").trim();
    if (!files.length && words) {
      const name = String(form.get("title") || words).trim().split("\n")[0].replace(/[\\/:*?"<>|#]/g, " ").trim().slice(0, 40) || "note";
      files.push(new File([words], name + ".md", { type: "text/markdown" }));
    }
    // under one name for all that came together
    const cache = await caches.open(SHARED_CACHE), at = Date.now();
    await Promise.all(files.map((file, i) => cache.put("./shared/" + at + "-" + i, new Response(file, {
      headers: { "content-type": file.type || "application/octet-stream", "x-name": encodeURIComponent(file.name) },
    }))));
  } catch (e) {}   // the page finds nothing, and says so
  return Response.redirect("./index.html?shared", 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === "POST" && url.searchParams.has("share") && isAppShellNavigation(url)) {
    event.respondWith(takeShared(request));
    return;
  }
  if (request.method !== "GET") return;

  // The page compares this file with the version it was built with, and the
  // install file is downloaded on purpose. Either one stuck in the shell
  // cache would keep offering an old version, or keep a copy that was never
  // asked for.
  if (url.origin === self.location.origin &&
      (url.pathname.endsWith("/version.json") || url.pathname.includes("/downloads/"))) {
    return;
  }

  if (request.mode === "navigate") {
    // other pages go to the network as if there were no worker
    if (isAppShellNavigation(url)) event.respondWith(handleNavigation(request));
    return;
  }
  if (isFirebaseSdkRequest(url)) {
    event.respondWith(handleKept(request, url, SDK_CACHE));
    return;
  }
  if (isFontRequest(url)) {
    event.respondWith(handleKept(request, url, FONT_CACHE));
    return;
  }
  if (url.origin === self.location.origin) {
    event.respondWith(handleShellRequest(request));
  }
});
