// ArtzFolio Scan-Pick-Pack - Service Worker
// Phase 4, Gap 2 - Offline mode / installable PWA.
//
// WHAT THIS DOES AND DOES NOT DO: this only caches the static app shell
// (this file's own origin - index.html, manifest.json, icon.svg) so the App
// can be installed and can at least LOAD its UI with no network at all.
// It deliberately does NOT cache or intercept any Supabase request
// (supabase.co) - live data is never served stale from a cache; every read
// still genuinely tries the network first and fails openly if there is
// none. Real offline WRITE support (queuing a MOVE action while offline,
// flushing it on reconnect) lives entirely in index.html's own JS
// (IndexedDB-backed write queue) - this service worker's only job is
// keeping the app shell itself loadable.
// v3 (2026-09-18): cache name bumped from v2 so that the 'activate' handler
// below deletes the old shell cache outright. Fetch here is already
// network-first, so an online phone picks up a deploy on its next load
// regardless. The bump matters for a phone that was OFFLINE across the
// deploy: without it, that phone could keep serving the previously cached
// App v83 shell - which has no two-factor sign-in step in it - until it
// happened to fetch index.html successfully again. Changing the name
// guarantees the old shell is discarded the moment this worker activates.
// v4 (2026-09-18): bumped again for App v85. Same reason as v3 - a phone that
// was offline across this deploy must not keep serving v84, which still has
// the broken Reverse authorisation in it.
// v5 (2026-09-18): bumped for App v86. An offline phone must not keep serving
// v85, which still has the bin-field bug and the staff-visible 2FA panel.
// v6 (2026-09-18): bumped for App v87.
// v7 (2026-09-18): bumped for App v88. An offline phone must not keep
// serving v87, which has no camera scan on the Live Stock filter and no
// visible drop-down arrow on the Product Type box.
// v8 (2026-09-18): bumped for App v89. An offline phone must not keep
// serving v88, which says nothing when an Admin closes or reverses the
// batch the operator is working in.
// v10 (2026-09-18): bumped for App v91. An offline phone must not keep
// serving v90, whose self-service two-factor screens read a wrong PIN as a
// thrown error rather than the plain refusal the database now sends, and
// which does not say who is asking on the four administrative calls.
// v9 (2026-09-18): bumped for App v90. An offline phone must not keep
// serving v89, which does not send its device code at sign-in and so
// would not be stopped by a block.
// v11 (2026-09-19): bumped for App v92. An offline phone must not keep
// serving v91, which has no Transfer action and still calls its own MOVE
// tab "MOVE" rather than "Actions".
// v12 (2026-09-19): bumped for App v93. An offline phone must not keep
// serving v92, whose Transfer From-Bin field offered every warehouse bin
// instead of only the ones the scanned SKU actually has stock in.
// v13 (2026-09-24): bumped for App v94. An offline phone must not keep
// serving v93, which lets switched-off SKUs be scanned in, forgets the screen
// when Android kills the app in the background, and types the Live Stock
// search in lower case.
// v14 (2026-09-24): bumped for App v95 (Manage Listings for Admin/Supervisor,
// PIN-checked listing on/off and add; staff told to ask an Admin). v13 / App v94
// were built and tested but never deployed - v95 supersedes them.
// v15 (2026-09-26): bumped for App v96 (DATABASE tab, product card on every scan,
// bin pick lists, PICK that can deduct only once, stock reservations and the bulk
// pick sheet). An offline phone must not keep serving v95, whose PICK screen can
// take the same slip out of stock twice.
// v18 (2026-09-28): bumped for App v99 (sales channel required on Dispatch Out,
// Amazon dispatch checked against the printed order, bulk pick template).
// v19 (2026-09-28): bumped for App v100 (plus / minus buttons on quantity boxes).
// v20 (2026-09-28): bumped for App v101 (scanner overhaul). Also keeps the
// WebAssembly barcode decoder (zxing_reader_3.1.4.js / .wasm) for offline
// use - best effort: a missing file never stops the app shell installing.
// v21 (2026-09-29): bumped for App v102 (pick flow, Held stock in plain words).
// v22 (2026-09-29): bumped for App v103 (Reserved stock tile and screen).
// v23 (2026-09-29): bumped for App v104 (Reserved stock released in one database call).
// v24 (2026-09-29): bumped for App v105 (v104 with both answer shapes of the one-call release).
// v25 (2026-10-02): bumped for App v106 (suggestions, auto bin lookup, stock history filters, void).
// v26 (2026-10-02): bumped for App v107 (Void everywhere + PICK > Reserved & held stock).
// v27 (2026-10-03): bumped for App v108 (inner lists scroll both ways; pull-to-refresh made reliable).
// v29 (2026-10-03): bumped for App v110 (Stock Search, held-unit lock, one-sheet Void, clearer log, double-scan guard, release reason, stock health check).
// v30 (2026-10-03): bumped for App v111 (review fixes: bin-search names/ASIN, plain held-check messages, double-scan 15 s + remember, health card 'current', safer buttons and CSV).
// v36 (2026-10-12): bumped for App v117 (Quick Add pricing, Fix-It Centre, bulk GST, tax panel).
// v38 (2026-10-13): cache name bumped for App v121 (CRM, production, raw materials); nothing else changed.
// v37 (2026-10-12): bumped for App v118 (Raw Materials tab, database step M15).
// v35 (2026-10-12): bumped for App v116 (Database search suggestions, % display, 3-minute listing hold, copy buttons, refreshed Guide).
// v33 (2026-10-08): bumped for App v114 (smart search, narrow-down buttons, clearer DASH screens).
// v32 (2026-10-07): bumped for App v113 (review fixes: SKU link double-fire, stable export columns, Back button closes the SKU page, no units_2025 dependency, stable sales paging).
// v31 (2026-10-07): bumped for App v112 (DASH analytics: Sales / Inventory / Forecast / Production, SKU page, richer inventory export).
// v56 (2026-10-18): cache name bumped for App v139.
// v56 (2026-10-18, service-worker test lane, proven by sw_test.mjs against a GitHub-Pages-like host that sends
// Cache-Control: max-age=600): five fixes, cache name unchanged.
//  1. Shell fetches now revalidate (cache:'no-cache'). Before, fetch(event.request) was answered from the browser's
//     HTTP cache for up to 10 minutes, so "network-first" still showed the PREVIOUS deploy after a normal visit.
//  2. Install pre-cache uses cache:'reload' for the same reason - addAll() could store the previous deploy's index.html
//     in the brand-new cache.
//  3. Only a 200 'basic' response is stored. A 503/404 from the host during a deploy used to overwrite the good shell
//     and then be served offline.
//  4. A request carrying an Authorization header, or a PostgREST/auth/functions/storage path, is never touched.
//  5. cache.put is kept alive with waitUntil and its failure is swallowed.
// v57 (2026-10-19): cache name bumped because App v139 now carries the Content-Security-Policy meta (v56 was never deployed; same logic as v56).
// v57 (2026-10-20, review F-07): only the shell files and the optional zxing files are stored, each under its exact path with no query string; lookups ignore the query string.
// Before, every distinct URL (each ?rm=...&id=N or ?crm=...&id=N link opened online) stored another full copy of the 2.2 MB page and the cache had no cap.
// v58 (2026-10-23): cache name bumped for App v145 (new bottom menu, one sign-in PIN, guide fixes).
// v63 (2026-11-01): cache name bumped for App v187 (Admin Panel v2.51 unchanged); nothing else changed.
// v64 (2026-11-01): cache name bumped for App v188 (Admin Panel v2.52); nothing else changed.
// v65 (2026-11-02): cache name bumped for App v189 (Admin Panel v2.53); nothing else changed.
// v66 (2026-11-02): cache name bumped for App v190 (Admin Panel v2.54); nothing else changed.
// v67 (2026-11-02): cache name bumped for App v191 (Admin Panel v2.55); nothing else changed.
// v68 (2026-11-02): cache name bumped for App v192 (Admin Panel v2.55); nothing else changed.
// v69 (2026-11-03): cache name bumped for App v193 (Admin Panel v2.55); nothing else changed.
// v70 (2026-11-03): cache name bumped for App v194 (Admin Panel v2.55); nothing else changed.
// v71 (2026-11-03): cache name bumped for App v195 (Admin Panel v2.55); nothing else changed.
// v72 (2026-11-03): cache name bumped for App v196 (Admin Panel v2.55); nothing else changed.
// v73 (2026-11-03): cache name bumped for App v197 (Admin Panel v2.55); nothing else changed.
// v74 (2026-11-03): cache name bumped for App v198 (Admin Panel v2.55); nothing else changed.
// v75 (2026-11-03): cache name bumped for App v199 (Admin Panel v2.55); nothing else changed.
// v76 (2026-11-03): cache name bumped for App v200 (Admin Panel v2.55); nothing else changed.
// v77 (2026-11-03): cache name bumped for App v201 (Admin Panel v2.55); nothing else changed.
// v77 (2026-11-03): cache name bumped for App v202 (Admin Panel v2.55); nothing else changed.
// v77 (2026-11-03): cache name bumped for App v203 (Admin Panel v2.55); nothing else changed.
// v77 (2026-11-03): cache name bumped for App v204 (Admin Panel v2.55); nothing else changed.
// v77 (2026-11-03): cache name bumped for App v205 (Admin Panel v2.55); nothing else changed.
// v77 (2026-11-03): cache name bumped for App v206 (Admin Panel v2.55); nothing else changed.
// v83 (2026-11-05): cache name bumped for App v207 (Admin Panel v2.57). NEW: a 'message' handler - when the page posts {type:'SKIP_WAITING'} the waiting worker calls self.skipWaiting() so an open tab can move to the new build on demand. Fetch stays network-first with cache:'no-cache'; no stale shell.
// v86 (2026-11-12, RC31): cache name bumped for App v228 (server token, names, Today, Stock, More, Sales). Nothing else changed.
// v90 (2026-11-13, RC34b): cache name bumped for App v231b (RC34b: X2 and X4M v2 files, X6 Vendors cards, X7 dashboard selling value and full titles; every new screen is behind a flag that is OFF). Nothing else changed.
// v91 (2026-11-14, RC34c): cache name bumped for App v231c (RC34c: X7 v3, X8 Overview and filter sheet, X13 dashboard tables, X9 Labels, X10 Chats and Proof Bank, X11 Bulk Center part 2, X12 control limits; every new screen is behind a flag that is OFF). Nothing else changed.
// v92 (2026-11-14, RC34e): cache name bumped for App v231e (RC34e = the ONE-PIN fix: stock correction / Remove lost / Add found reuse the signed-in session; token-safe PIN check). Nothing else changed.
// v93 (2026-11-14, RC34f): cache name bumped for App v231f (RC34f = T3 honest errors: three plain messages for no internet / PIN not accepted / no permission; sign-in rules screen retries 3 times silently). Nothing else changed.
// v94 (2026-11-14, RC34g): cache name bumped for App v231g (RC34g = fixes from the independent review of v231f: no internet is decided by error shape only, finished sentences pass through, LOCKED / PIN_NEEDED beat a bare 403, PIN check says No internet only for a real network failure). Nothing else changed.
// v95 (2026-11-14, RC34h): cache name bumped for App v231h (RC34h = fixes from the second review: one classifier for plain messages, whole-message network match, locked / PIN beat 403 in any wording, never a blank or thrown message, plain text for server unreachable / slow database). Nothing else changed.
// v96 (2026-11-14, RC34i): cache name bumped for App v231i (RC34i = fixes from the third review: plain-word wrong / needed PIN and locked texts beat a 403 in any wording, locked / PIN-needed say so plainly, details and hint read the same everywhere, no raw tokens or blank text, bounded input). Nothing else changed.
// v97 (2026-11-14, RC34j): cache name bumped for App v231j (RC34j = error messages classified by structure only: our own codes, HTTP status, SQLSTATE, error type; a real server sentence is shown as written; no word guessing). Nothing else changed.
// v98 (2026-11-14, RC34k): cache name bumped for App v231k (RC34k = fifth review fixes: timeouts and aborts read plainly, a write timeout says no answer in time, sign-in rules check first try 10 s, sentences with internals are never shown, 401 = sign in again, one text function). Nothing else changed.
// v99 (2026-11-14, RC34l): cache name bumped for App v231l (RC34l = sixth review fixes: the leak guard now hides only real internals (database boilerplate, secrets, stack traces), ordinary server sentences are shown as written again; the neutral line warns to check before saving again). Nothing else changed.
// v100 (2026-11-14, RC34m): cache name bumped for App v231m (RC34m = seventh review fixes: no raw permission text in the row-mover / extra screens, long SKU and pick-slip references are shown, more internal database phrases are mapped). Nothing else changed.
// v101 (2026-11-15, RC41): cache name bumped for App v232h (RC41 = trusted phone 30 days + typed PIN for money/approvals/undo/cancel/merge + task sizes + person prefs + delete test accounts). Nothing else changed.
// v102 (2026-11-15, RC41): cache name bumped for App v232l (RC41 = trusted phone 30 days + typed PIN for money/approvals/undo/cancel/merge + task sizes + person prefs + delete test accounts). Nothing else changed.
// v103 (2026-11-17, v42a): cache name bumped for App v233a (v42a = Dashboard rebuild, screens clean-up, Chats + FAQ (v232m..r), made-to-order scan flow (MTO v2), staff stock access (ACC42)). Nothing else changed.
// v104 (2026-11-18, v42b): cache name bumped for App v233d (v42b = numbers fix (RC42t) + Folio design system ds1/ds1b (RC42u) on v233a; Admin v2.89b). Nothing else changed.
// v105 (2026-11-18, v42c): cache name bumped for App v233g (v42c = v233f (Wave 2 + REVIEW_v233e fixes) + SEC45 app version gate; Admin v2.89b unchanged). Nothing else changed.
// v106 (2026-11-19, v42d): cache name bumped for App v233j (v42d = v233h simple screens + fulfil UI (FUL46/47) + raw materials UI (RM50 v1.1); Admin v2.89b unchanged). Nothing else changed.
// v107 (2026-11-19, v42e): cache name bumped for App v233n (v42e e_rc2 = v233n (lean + help pages) + Admin v2.92a (Shops and couriers)). Nothing else changed.
// v108 (2026-11-19, v42g): cache name bumped for App v233p (v42g = v233p (SEC scan #1: SRI + pinned CSP) + Admin v2.92d). Nothing else changed.
// v109 (2026-11-19, v42h3): cache name bumped for App v233t (v42h3 = v233t (frame-buster + planned unfiltered Stock count + stale-only forecast line below the list) + Admin v2.92f). Nothing else changed.
// v110 (2026-11-21, v43a): cache name bumped for App v234b4 (v43a = v234b4 (Labels in 3 plain steps + made-to-order that finishes) + Admin v2.92f). Nothing else changed.
// v111 (2026-11-21, v43b): cache name bumped for App v234c3 (v43b = v234c3 (v234b4 + the v234c series fixes, incl. Search everything at text 130 pct) + Admin v2.92f). Nothing else changed.
// v112 (2026-11-22, v43c2): cache name bumped for App v234d3 (v43c2 = v234d3 (v234c3 + the v234d series fixes) + Admin v2.93c (Label design)). Nothing else changed.
// v113 (2026-11-28, v43d): cache name bumped for App v234f4 (v43d = v234f4 (v234d3 + DB3 server reads + SALES1 + the B2 button, hidden while its flag is off) + Admin v2.93c unchanged). Nothing else changed.
// v114 (2026-11-28, v43e): cache name bumped for App v234g2 (v43e = v234g2 (v234f4 + Labels: honest PDF words, a number box for each product, words on the icon buttons) + Admin v2.93c unchanged). Nothing else changed.
// v115 (2026-11-28, v43f): cache name bumped for App v234g3 (v43f = v234g3 (v234g2 + phone code with the saved sign-in, the server selling value, the More badge fits) + Admin v2.93c unchanged). Nothing else changed.
// v116 (2026-11-28, v43g): cache name bumped for App v234g5 (v43g = v234g5 (v234g3 + the TO MAKE card on top with no keyboard pop, every pending bill read, neater Orders waiting list) + Admin v2.93c unchanged). Nothing else changed.
// v117 (2026-11-28, v43h): cache name bumped for App v234g6 (v43h = v234g6 (v234g5 + the top camera button back on Orders, the pick steps at the top with a camera button, Close this bill for bills that could not be read) + Admin v2.93c unchanged). Nothing else changed.
// v118 (2026-11-28, v43i): cache name bumped for App v234g7 (v43i = v234g7 (v234g6 + Close this bill only for lines with no product, Refresh reads the older Overview cards fresh, the MRP missing card and listings opened with the session sign-in when the server allows it, neater Orders and Stock) + Admin v2.93c unchanged). Nothing else changed.
// v119 (2026-11-28, v43j): cache name bumped for App v234g8 (v43j = v234g8 (v234g7 + order-type colour lines on the pick and make cards, 3-step markers, plain step-aware scan errors, every printed code format read, a question before any stray made-piece save, What can I scan) + Admin v2.93c unchanged). Nothing else changed.
// v120 (2026-11-28, v43k): cache name bumped for App v234g9 (v43k = v234g9 (v234g8 + the reason back in the made-piece question, a product that also waits to be picked in the same order is not counted as made, printable A4 bin stickers BIN:code) + Admin v2.93c unchanged). Nothing else changed.
// v121 (2026-11-28, v43l): cache name bumped for App v234g10 (v43l = v234g10 (v234g9 + a plain line when a scanned product also waits to be picked in that order: scan the pick slip, or open the order card / scan its TO MAKE code) + Admin v2.93c unchanged). Nothing else changed.
// v124 (2026-11-28, v234h3): cache name bumped for App v234h3 (v234h3 = v234h2 + review fixes (CSV formula guard, every Stock filter and sort back, import preview rows); v234h2 = v234h1 (scroll, product card) + UX rescue part 2 (Today / Stock / Dashboard simplified, one list toolbar, one scan, Arial only) + review C1 C2 L1-L4 + Admin v2.93c unchanged). Nothing else changed.
// v126 (2026-11-28, v234h5): cache name bumped for App v234h5 (v234h5 = v234h4 + table boxes no longer trap the page (>= 96 px to drag, swipes chain at the box ends); v234h4 = v234h3 + founder phone check (6 dashboard tabs in front, SKU / ASIN / order no. wrap, frozen table headings, camera in the Orders scan box, order-number copy, desktop 1200 px); v234h3 = v234h2 + review fixes (CSV formula guard, every Stock filter and sort back, import preview rows); v234h2 = v234h1 (scroll, product card) + UX rescue part 2 (Today / Stock / Dashboard simplified, one list toolbar, one scan, Arial only) + review C1 C2 L1-L4 + Admin v2.93c unchanged). Nothing else changed.
// v127 (2026-12-03): for App v234h6 (v234h6 = v234h5 + security fixes: sign-in ends at app open after 30 days (staff) / 7 days (Admin, Supervisor), CDN decoder spare is integrity-checked, scan log escaping; SW v127 opens offline on hosts that redirect index.html). Changed here: cache name; the app page is fetched as ./ and redirected answers are copied (B1).
// v128 (2026-12-03): for App v234h7 (v234h7 = v234h6 + APP27-2: undo one stock spreadsheet upload, full product + SKU + ASIN on order lists, table search / columns / export). Changed here: cache name only.
// v129 (2026-12-03): for App v234h9 (v234h9 = v234h7 + ORD27: source badge, What is waiting and why, one-tap close and undo). Changed here: cache name only.
// v130 (2026-12-03): for App v234h10 (v234h10 = v234h9 + AUTH3 stage 2: owner can pair a device; unpaired devices behave as before). Changed here: cache name only.
// v131 (2026-12-03): for App v234h11 (v234h11 = v234h10 + Chats screen for managers, hidden until the database lane is on; nothing sends). Changed here: cache name only.
// v132 (2026-12-04): for App v234h13 (v234h13 = v234h11 + sign-in lasts 7 days for new sign-ins + pairing box in front of the sign-in box). Changed here: cache name only.
// v133 (2026-12-04): for App v234h14 (v234h14 = v234h13 + one stock search at a time, clearer order card, paired-device token renewal). Changed here: cache name only.
// v135 (2026-12-04): for App v234h16 (v234h16 = v234h14 + stock filters applied again when the stock status arrives). Changed here: cache name only.
// v137 (2026-12-05): for App v234h18 (v234h18 = v234h16 + phone pairing from the office PC (v44b)). Changed here: cache name only.
// v140 (2026-12-05): for App v234h20 (v234h20 = v234h18 + own-warehouse order lists, seller settings and Direct PO number (v45c)). Changed here: cache name only.
// v141 (2026-12-05): for App v234h21 (v234h21 = v234h20 + stock count, quantity, shared ASIN and pick message fixes (v45d)). Changed here: cache name and the 5xx fallback.
// v142 (2026-12-05): for App v234h22 (v234h22 = v234h21 + screen clean-up release 1 (v45e)). Changed here: cache name only.
// v143 (2026-12-05): for App v234h23 (v234h23 = v234h22 + screen clean-up release 2 (v45f)). Changed here: cache name only.
// v144 (2026-12-05): for App v234h24 (v234h24 = v234h23 + safety and wording fixes (v45g)). Changed here: cache name only.
// v145 (2026-12-05): for App v234h25 (v234h25 = v234h24 + pairing button wording (v45h, connections)). Changed here: cache name only.
// v146 (2026-12-05): for App v234h26 (v234h26 = v234h25 + Today full width, short status block (v45i)). Changed here: cache name only.
// v147 (2026-12-05): for App v234h27 (v234h27 = v234h26 + late-order sheet and plain count definitions (v45j)). Changed here: cache name only.
// v148 (2026-12-05): for App v234h30 (v234h30 = v234h27 + screen clean-up (v45k)). Changed here: cache name only.
// v150 (2026-12-05): for App v234h33 (v234h33 = v234h30 + second screen clean-up and late-bill panel (v45m)). Changed here: cache name only.
// v151 (2026-12-05): for App v234h35 (v234h35 = v234h33 + simple Stock screen (v45n)). Changed here: cache name only.
// v152 (2026-12-05): for App v234h37 (v234h37 = v234h35 + Stock note and table width (v45p)). Changed here: cache name only.
// v153 (2026-12-05): for App v234h38 (v234h38 = v234h37 + Shopify Pick and Make (v45q)). Changed here: cache name only.
// v154 (2026-12-05): for App v234h39 (v234h39 = v234h38 + Stock shows Loading (v45r)). Changed here: cache name only.
// v155 (2026-12-05): for App v234h40 (v234h40 = v234h39 + Back button, instant update, exact order IDs, Needs attention (v46a)). Changed here: cache name only.
// v156 (2026-12-05): for App v234h41 (v234h41 = v234h40 + Copy on reprints only, feed lines list, plain help cards, small fixes (v47b)). Changed here: cache name; a page load waits at most 4 s before the saved page (N-23).
// v157 (2026-12-05): for App v234h42 (v234h42 = v234h41 + link a held-back Shopify item in the app (v47c)). Changed here: cache name only.
// v158 (2026-12-05): for App v234h43 (v234h43 = v234h42 + Shopify line sent by hand counts as a sale (v47d)). Changed here: cache name only.
// v159 (2026-12-05): for App v234h44 (v234h44 = v234h43 + Shopify link confirm box names the product (v47e)). Changed here: cache name only.
// v160 (2026-12-05): for App v234h45 (v234h45 = v234h44 + sorted dashboard reads, MRP card back-off 10 min (v47f)). Changed here: cache name only.
// v161 (2026-12-05): for App v234h46 (v234h46 = v234h45 + Amazon-cancelled orders: blocking pop-up (v47g)). Changed here: cache name only.
const CACHE_NAME = 'artzfolio-oms-shell-v161';
const OPTIONAL_FILES = ['./zxing_reader_3.1.4.js', './zxing_reader_3.1.4.wasm'];
const SHELL_FILES = ['./index.html', './manifest.json', './icon.svg'];

// v127: Cloudflare Pages answers /index.html with a 308 to the folder root. A "redirected" response may not be handed to a page
// load, so the app page is fetched as './' (kept under the key './index.html') and any redirected answer is copied into a plain one.
function fetchPathFor(key) { return key === './index.html' ? './' : key; }
function plainCopy(r) {
  if (!r.redirected) return Promise.resolve(r);
  return r.blob().then(function (body) { return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers }); });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(SHELL_FILES.map(function (f) {
        return fetch(new Request(fetchPathFor(f), { cache: 'reload' })).then(function (r) { if (!r.ok) throw new Error('shell file ' + f + ' ' + r.status); return plainCopy(r).then(function (c) { return cache.put(f, c); }); });
      })).then(function () {
        return Promise.all(OPTIONAL_FILES.map(function (f) {
          return fetch(new Request(f, { cache: 'reload' })).then(function (r) { if (r.ok) return plainCopy(r).then(function (c) { return cache.put(f, c); }); }).catch(function () {});
        }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

// v83: lets the page ask a waiting worker to take over now (page sends registration.waiting.postMessage({type:'SKIP_WAITING'})).
self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.filter(function (n) { return n !== CACHE_NAME; }).map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// The cache key for a URL, or null when it is not one of the files this worker keeps. The app page itself (the folder root or index.html, with or without a query) is kept as './index.html'.
function cacheKeyFor(url) {
  var p;
  try { p = new URL(url).pathname; } catch (e) { return null; }
  var scopePath = new URL('./', self.location.href).pathname;
  if (p === scopePath || p === scopePath + 'index.html') return './index.html';
  var all = SHELL_FILES.concat(OPTIONAL_FILES);
  for (var i = 0; i < all.length; i++) { if (new URL(all[i], self.location.href).pathname === p) return all[i]; }
  return null;
}

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;   // v51: only reads are kept in the cache
  var url = event.request.url;
  // Never intercept Supabase (or any cross-origin) traffic - always real network.
  if (url.indexOf(location.origin) !== 0) return;
  if (url.indexOf('supabase.co') !== -1) return;
  if (event.request.headers.has('authorization')) return;   // 2026-10-18: never touch an authenticated request
  if (/\/(rest|auth|functions|storage|realtime)\/v1\//.test(url)) return;

  // App shell: network-first (so a real deploy is picked up immediately on
  // the next successful load) with a cache fallback for genuinely offline.
  var net = fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (resp) {
      // v127: a page load that the host redirected is passed to the browser as a redirect, so the address stays right.
      if (resp.redirected && event.request.mode === 'navigate' && resp.url && resp.url !== url) return Response.redirect(resp.url, 302);
      var key = cacheKeyFor(url);
      if (key && resp && resp.status === 200 && resp.type === 'basic' && (!resp.redirected || cacheKeyFor(resp.url) === key)) {
        var copy = resp.clone();
        event.waitUntil(plainCopy(copy).then(function (c) { return caches.open(CACHE_NAME).then(function (cache) { return cache.put(key, c); }); }).catch(function () {}));
      }
      // v141: a server error (5xx) never replaces a saved copy - the saved file is used when there is one.
      if (key && resp.status >= 500) return caches.match(key, { ignoreSearch: true }).then(function (saved) { return saved || plainCopy(resp); });
      return plainCopy(resp);
    }).catch(function () {
      var key2 = cacheKeyFor(url);
      return caches.match(key2 || event.request, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        // v20: only pages fall back to the app shell - a missing script or
        // .wasm must fail plainly, never come back as the HTML page.
        if (/\.(js|wasm)(\?|$)/.test(url)) return Response.error();
        return caches.match('./index.html', { ignoreSearch: true });
      });
    });
  // N-23: a page load never waits more than 4 s for a signal that neither answers nor fails; with no saved page it waits for the network.
  event.waitUntil(net.catch(function () {}));
  event.respondWith(event.request.mode !== 'navigate' || !cacheKeyFor(url) ? net : new Promise(function (done, fail) {
    var timer = setTimeout(function () { caches.match(cacheKeyFor(url), { ignoreSearch: true }).then(function (saved) { if (saved) done(saved); }); }, 4000);
    net.then(function (r) { clearTimeout(timer); done(r); }, function (e) { clearTimeout(timer); fail(e); });
  }));
});
