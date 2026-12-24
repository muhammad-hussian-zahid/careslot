# QA Test Report — Plug Agent

**Target:** https://plugagent.brandlocus.xyz/
**Tested by:** Senior SQA Engineer (automated browser session)
**Date:** 2026-11-14
**Environment:** Real Google Chrome driven via Playwright 1.49.1 (headless), Windows 10, viewports 375 / 768 / 1366 / 1920 px
**Account used:** Standard user `muhammadhussainzahid5@gmail.com` (credentials unchanged; nothing deleted; no payment data entered)

**Application identified:** "Plug Agent" — a Next.js app (App Router, React Server Actions) behind Cloudflare, with authentication delegated to a Zitadel identity provider at `zitadel.brandlocus.xyz` and Auth.js (NextAuth) session cookies. The site footer self-describes as *"Fictional data · Product-vision prototype · Not production"*.

> **Note on scope:** the working folder is the `careslot` repository, whose routes (`/doctors`, `/appointments`, `/register`…) do **not** exist on this deployment. All findings below come from black-box testing of the live `plugagent.brandlocus.xyz` deployment only — no source code was used to derive them.

---

## Area 1 — Public (logged-out) surface, routing, HTTP headers, SEO

### What was tested
- Direct navigation to `/`, `/login`, `/signup`, `/forgot-password`, `/robots.txt`, `/sitemap.xml`, plus eight non-existent / foreign paths (`/dashboard`, `/doctors`, `/appointments`, `/doctor`, `/admin`, `/register`, `/nonexistent-abc-123`).
- Redirect behaviour of protected routes while unauthenticated.
- 404 handling, both unauthenticated and authenticated.
- Response headers, meta tags, document title, `lang`, favicon, canonical, Open Graph.
- Console and network error capture on every page.

### What works correctly
- **Access control holds.** Every protected route tested returns a `307` to `/login?callbackUrl=…` and then renders the sign-in gate. No protected content leaked in any response body.
- `/login`, `/signup` and `/forgot-password` render complete, correctly-labelled forms. Email inputs use `type="email"`, passwords use `type="password"` with `autocomplete="username"` / `current-password`, and every visible field has a real `<label>` association.
- Unique, descriptive `<title>` per page (`Sign in · Plug Agent`, `Create your account · Plug Agent`, `Reset your password · Plug Agent`).
- `<html lang="en">` is set; favicon present; `theme-color` and `color-scheme: light dark` declared; a working theme toggle is present on public pages.
- **Zero console errors and zero failed requests** across all eleven logged-out page loads.
- Cross-links between the three auth pages are all present and resolve (`Sign in` ⇄ `Create an account` ⇄ `Forgot your password?`), and `authRequest` state is correctly propagated into the `/signup` link.
- Session cookies are issued with hardened prefixes and flags: `__Secure-authjs.session-token` and `__Host-authjs.csrf-token`, all `HttpOnly`, `Secure`, `SameSite=Lax`.

### Bugs

---
**ID:** BUG-001
**Title:** No HTTP security headers on any response (no CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy)
**Category:** Security / Configuration
**Severity:** Medium
**URL:** https://plugagent.brandlocus.xyz/ , /login , /signup
**Steps to Reproduce:**
1. Run `curl -sI https://plugagent.brandlocus.xyz/login`
2. Inspect the response headers for the standard protective headers.
**Expected:** An app that handles credentials sends at least `Strict-Transport-Security`, a `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and clickjacking protection (`X-Frame-Options` or CSP `frame-ancestors`).
**Actual:** None of these headers are present on any tested response. The login page is therefore framable, and there is no HSTS pin or script-source restriction.
**Evidence:**
```
$ curl -sI https://plugagent.brandlocus.xyz/login | grep -iE "strict-transport|content-security|x-frame|x-content-type|referrer-policy|permissions-policy"
(no output — none present)

Full header set on /login:
HTTP/1.1 200 OK
Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate
x-powered-by: Next.js
cf-cache-status: DYNAMIC
Server: cloudflare
```
**Suggested Fix:** Add the headers in `next.config.ts` via the `headers()` option (or at the Cloudflare edge). Minimum set: `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and a CSP with `frame-ancestors 'none'`.

---
**ID:** BUG-002
**Title:** Authenticated 404 page is the unstyled Next.js default — no app shell, no navigation, no way back
**Category:** Functional / UX
**Severity:** Medium
**URL:** https://plugagent.brandlocus.xyz/nonexistent-abc-123 (also /admin, /dashboard while signed in)
**Steps to Reproduce:**
1. Sign in as the standard user.
2. Navigate to any URL that does not exist, e.g. `/dashboard`.
**Expected:** A branded 404 inside the normal application shell (sidebar/nav retained) with a link back to Home, consistent with the rest of the product.
**Actual:** A bare white Next.js framework default page containing only `404` and `This page could not be found.`. The page title degrades to the generic `Plug Agent`, the sidebar and all navigation are gone, and there is no link to return — the user is stranded and must edit the URL manually. Two `404` console errors are logged per visit.
**Evidence:**
```
[IN ] /dashboard -> 404 /dashboard | title="Plug Agent" | h1=["404"] | text="404 / This page could not be found."
[IN ] /admin     -> 404 /admin     | title="Plug Agent" | h1=["404"] | text="404 / This page could not be found."
console error: "Failed to load resource: the server responded with a status of 404 ()"
```
Screenshot: `shots/in__dashboard.png`
**Suggested Fix:** Add an App Router `not-found.tsx` that renders inside the authenticated layout, with a descriptive title (`Page not found · Plug Agent`) and a primary action back to `/`.

---
**ID:** BUG-003
**Title:** `/login` and `/signup` remain fully accessible while already authenticated instead of redirecting to the workspace
**Category:** Functional / UX
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/login
**Steps to Reproduce:**
1. Sign in successfully and confirm `/` renders the workspace.
2. In the same session, navigate to `/login`.
**Expected:** An authenticated user is redirected to `/` (or the callback URL); showing a sign-in form to a signed-in user is confusing and invites a redundant re-authentication.
**Actual:** `/login` returns `200` and renders the full sign-in form with a fresh `authRequest` ID, with no indication that a valid session already exists.
**Evidence:** `[IN ] /login -> 200 /login?authRequest=V2_399566961379377155 | title="Sign in · Plug Agent" | h1=["Sign in"]` — requested with the valid `__Secure-authjs.session-token` cookie attached.
**Suggested Fix:** In the `/login` and `/signup` route handlers, check for an existing session server-side and `redirect('/')` when one is present.

---
**ID:** BUG-004
**Title:** SEO metadata incomplete — no canonical URL, no Open Graph/Twitter card tags, no sitemap, and a generic description reused on every page
**Category:** SEO
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/login , /signup , /forgot-password , /sitemap.xml
**Steps to Reproduce:**
1. Load each public page and enumerate `<meta>` and `<link rel=canonical>`.
2. Request `/sitemap.xml`.
**Expected:** Each indexable page carries a canonical URL, a page-specific `description`, and Open Graph / Twitter tags so shared links render a card. `robots.txt` should reference a reachable sitemap.
**Actual:** No `<link rel="canonical">` on any page. No `og:*` or `twitter:*` tags at all, so a shared link produces no preview. The `description` is identical on all three public pages and describes the product generically ("Cloud AI agents with their own computer…") rather than the page. `/sitemap.xml` is not a sitemap — it `307`s into the login gate — and `robots.txt` (Cloudflare-managed) declares no `Sitemap:` line while still publishing `Allow: /`.
**Evidence:**
```
Meta tags found on /login:
{ viewport, next-size-adjust, theme-color, color-scheme, description,
  mobile-web-app-capable, apple-mobile-web-app-title, apple-mobile-web-app-status-bar-style }
canonical: null       og:*: absent       twitter:*: absent

$ curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}" /sitemap.xml
307 -> https://plugagent.brandlocus.xyz/login?callbackUrl=%2Fsitemap.xml
```
**Suggested Fix:** Export `metadata` (or `generateMetadata`) per route with `alternates.canonical`, a page-specific `description`, and an `openGraph` / `twitter` block including an image. Add `app/sitemap.ts` listing the public routes and reference it from `robots.txt`.

---
**ID:** BUG-005
**Title:** `x-powered-by: Next.js` header discloses the framework
**Category:** Security (information disclosure)
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/login
**Steps to Reproduce:** `curl -sI https://plugagent.brandlocus.xyz/login | grep -i x-powered-by`
**Expected:** No unnecessary technology-fingerprinting headers.
**Actual:** `x-powered-by: Next.js` is returned, narrowing down which framework and CVE classes an attacker should try.
**Evidence:** `x-powered-by: Next.js`
**Suggested Fix:** Set `poweredByHeader: false` in `next.config.ts`.

### Observations (Area 1)
- **OBS-01 — Unauthenticated users never see a 404.** Every unknown path (`/doctors`, `/register`, `/nonexistent-abc-123`) redirects to the login gate with `200`, so a logged-out visitor cannot distinguish "this page needs sign-in" from "this page does not exist". This is defensible as a privacy choice (it prevents route enumeration), but it does mean broken public links look like login prompts.
- **OBS-02 — The whole product is gated, yet `robots.txt` publishes `Allow: /`.** Nothing is crawlable because all content requires auth, so the Cloudflare-managed `Allow: /` plus AI-crawler block list has no practical effect on indexable content.
- **OBS-03 — Public page load is slow for a login screen.** The `/login` gate took 3.7–6.6 s to reach network-idle on a warm connection, with TTFB measured at 981 ms. See Area 8.
- **OBS-04 — Self-declared prototype.** Every public page footer reads *"Fictional data · Product-vision prototype · Not production"*, which tempers the severity of data-level issues reported later in this document.

---

## Area 2 — Authenticated navigation, global shell and interactive controls

### What was tested
- Full authenticated crawl: 17 distinct pages discovered and loaded (`/`, `/workspaces`, `/outcomes`, `/spaces`, `/library`, `/chat`, `/chat?agent=…`, `/agents`, `/agents/new`, `/agents/{id}`, `/skills`, `/jobs`, `/routines`, `/notifications`, `/tools`, `/settings`, `/settings/notifications`).
- Every sidebar navigation item clicked with the mouse and activated with the keyboard; active-state (`aria-current`) verified on arrival.
- Sidebar collapse/expand, theme toggle (4 cycles), notification bell popover, workspace switcher, account menu, skip link.
- Page titles, heading structure and landmark structure on every page.
- Console, page-error, failed-request and HTTP≥400 capture throughout.

### What works correctly
- **All 17 authenticated pages returned HTTP 200 with zero console errors, zero uncaught page errors, zero failed requests and zero HTTP 4xx/5xx** across the whole crawl. This is a notably clean result.
- 10 of 11 sidebar links navigate correctly and set `aria-current` on the active item: Workspaces, Outcomes, Spaces & Threads, Library, Chat, Agents, Skills, Jobs, Routines, Notifications, plus Home.
- Sidebar collapse works and is reversible: width `248px → 64px → 248px`, with the control's accessible name correctly switching `Collapse sidebar` ⇄ `Expand sidebar`.
- Theme toggle works in both directions and persists: `light → dark → light`, stored in `localStorage.theme`, survives reload, and the accessible name updates correctly (`Theme follows your system. Switch theme` → `Switch to light mode`).
- Notification bell opens a proper popover with a correct empty state ("All caught up… Your agents will ping you here when they finish or need you.") and a `View all notifications` link.
- Account menu (`aria-label="Open account menu"`) contains Settings, Account security and **Sign out**; the workspace switcher is a separate control offering `Manage workspaces`. Menu items use the standard `role="menuitem"` + roving-tabindex pattern.
- A working `Skip to content` skip link is present on every authenticated page, targeting `#main-content`.
- All icon-only buttons carry `aria-label` (`Notifications`, `Collapse sidebar`, `Open navigation`, `Add files`, `Start this task`, `Open account menu`…), and all 16 notification toggles are proper `role="switch"` controls with `aria-checked` and descriptive names.

### Bugs

---
**ID:** BUG-006
**Title:** "Tools" sidebar link opens a "Connect apps" modal instead of navigating, leaving the real `/tools` page unreachable from the UI
**Category:** Functional / Navigation
**Severity:** High
**URL:** https://plugagent.brandlocus.xyz/ (sidebar → CONNECTED → Tools) vs https://plugagent.brandlocus.xyz/tools
**Steps to Reproduce:**
1. Sign in and land on `/`.
2. In the sidebar, under the **CONNECTED** heading, click **Tools**.
3. Observe the URL and what renders.
4. Now type `https://plugagent.brandlocus.xyz/tools` directly into the address bar and compare.
**Expected:** Clicking a navigation item whose markup is `<a href="/tools">` navigates to `/tools` and renders the Tools page, consistently with the other ten sidebar links.
**Actual:** The click is intercepted: **no navigation event fires at all**, the URL stays wherever the user was, and a modal titled **"Connect apps"** (`aria-labelledby="connect-apps-title"`, `aria-modal="true"`, 52 buttons) opens instead. Keyboard activation (focus + `Enter`) behaves the same way. The genuinely different `/tools` page — heading "Tools", *"Control which connected apps agents can use in hussain"* — exists and renders fine on direct URL entry, but **nothing in the UI links to it**, so a user can never reach it by clicking. Conversely, a user who middle-clicks or opens the same item in a new tab gets the `/tools` page rather than the modal, so the same control produces two different destinations.
**Evidence:**
```
from /       : pre={"url":"/","h1":"Good afternoon, Hussain"}
               post={"url":"/","h1":"Good afternoon, Hussain","dialogs":1} navEvents=[]
from /agents : pre={"url":"/agents","h1":"Agents"}
               post={"url":"/agents","h1":"Agents","dialogs":1} navEvents=[]

Control sample — every other nav link fires a navigation:
  after Skills click url: /skills  navEvents=["/skills"]
  /workspaces -> /workspaces OK   /outcomes -> /outcomes OK   /spaces -> /spaces OK
  /library -> /library OK         /chat -> /chat OK           /agents -> /agents OK
  /jobs -> /jobs OK               /routines -> /routines OK   /notifications -> /notifications OK

Modal that opens instead:
  heading "Connect apps", aria-labelledby="connect-apps-title", aria-modal="true"
  "Connecting an app makes it available to every agent in hussain automatically."

Direct /tools page (unreachable by clicking):
  h1 "Tools" — "Control which connected apps agents can use in hussain."
```
Screenshots: `shots/tools_dialog.png`, `shots/app__tools.png`
**Suggested Fix:** Decide which surface is canonical. Either (a) make the sidebar item navigate to `/tools` and move "Connect apps" to a button on that page, or (b) if the modal is intended, render the trigger as a `<button>` rather than an `<a href="/tools">` and either delete the orphaned `/tools` route or link to it from the modal. Note the modal does correctly close on `Escape`.

---
**ID:** BUG-007
**Title:** Six authenticated pages fall back to the generic document title "Plug Agent"
**Category:** UI / SEO / Usability
**Severity:** Low
**URL:** /workspaces, /outcomes, /spaces, /library, /skills, /routines
**Steps to Reproduce:**
1. Sign in and visit each of the six routes above.
2. Read the browser tab / `document.title`.
**Expected:** A page-specific title matching the pattern already used elsewhere in the product (`Chat · Plug Agent`, `Agents · Plug Agent`, `Jobs · Plug Agent`, `Tools · Plug Agent`, `Settings · Plug Agent`).
**Actual:** All six render `document.title === "Plug Agent"`, even though each has a correct, distinct `<h1>`. With several tabs open, or in browser history and bookmarks, these six pages are indistinguishable from one another.
**Evidence:**
```
PATH          | TITLE                   | H1
/workspaces   | "Plug Agent"            | ["Workspaces"]
/outcomes     | "Plug Agent"            | ["Outcomes"]
/spaces       | "Plug Agent"            | ["General"]
/library      | "Plug Agent"            | ["Workspace Library"]
/skills       | "Plug Agent"            | ["Skills"]
/routines     | "Plug Agent"            | ["Routines"]
--- for contrast, pages that are correct ---
/chat         | "Chat · Plug Agent"     | ["Chats", "What can Copywriter do for you?"]
/jobs         | "Jobs · Plug Agent"     | ["Job runs"]
/settings     | "Settings · Plug Agent" | ["Settings"]
```
**Suggested Fix:** Add an exported `metadata = { title: '…' }` to each of the six route segments, matching the existing `"<Page> · Plug Agent"` convention.

---
**ID:** BUG-008
**Title:** `/workspaces` and `/spaces` render two `<main>` landmarks, one of them nested
**Category:** Accessibility / HTML validity
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/workspaces , https://plugagent.brandlocus.xyz/spaces
**Steps to Reproduce:**
1. Sign in, open `/workspaces`.
2. Run axe-core, or count `document.querySelectorAll('main').length`.
**Expected:** Exactly one top-level `<main>` landmark per page (WCAG 1.3.1 / ARIA landmark practice), as on the other 15 pages.
**Actual:** Two `<main>` elements exist, and the second is nested inside the page shell rather than being top level. axe-core reports three distinct moderate violations: `landmark-no-duplicate-main`, `landmark-main-is-top-level` and `landmark-unique`. Screen-reader users navigating by landmark get two competing "main" regions.
**Evidence:**
```
axe-core on /workspaces:
 [moderate] landmark-no-duplicate-main — 1 node
     <main id="main-content" tabindex="-1" class="flex min-w-0 flex-1 flex-col …">
 [moderate] landmark-main-is-top-level — 1 node
     <main class="min-w-0 flex-1 overflow-y-auto">
 [moderate] landmark-unique — 2 nodes  (<aside …> and <main id="main-content" …>)

Landmark counts per page: /workspaces main=2 , /spaces main=2 , all 15 other pages main=1
```
**Suggested Fix:** Change the inner `<main class="min-w-0 flex-1 overflow-y-auto">` on these two routes to a `<div>` or `<section>`, keeping the single shell-level `<main id="main-content">`.

---
**ID:** BUG-009
**Title:** `/chat` contains two `<h1>` elements
**Category:** Accessibility / Semantics
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/chat
**Steps to Reproduce:**
1. Sign in, open `/chat`.
2. Enumerate `document.querySelectorAll('h1')`.
**Expected:** One `<h1>` naming the page, with the conversation pane's prompt as an `<h2>` or lower.
**Actual:** Two `<h1>`s are present — `"Chats"` (the list pane) and `"What can Copywriter do for you?"` (the conversation pane) — so the page has no single unambiguous title for assistive technology. Every other page in the app has exactly one.
**Evidence:** `/chat` → `h1 = ["Chats", "What can Copywriter do for you?"]` (also on `/chat?agent=f059a604-…`). All 15 other pages return exactly one `<h1>`.
**Suggested Fix:** Keep one `<h1>` for the route and demote the other heading to `<h2>`.

---
**ID:** BUG-010
**Title:** Low-contrast text throughout the app shell fails WCAG 2.1 AA (1.4.3) — 75 elements on every page
**Category:** Accessibility (contrast)
**Severity:** Medium
**URL:** All 15 authenticated pages tested
**Steps to Reproduce:**
1. Sign in and open any page.
2. Run axe-core with the `wcag2aa` tag, or sample the sidebar's small uppercase labels and the account email with a contrast checker.
**Expected:** Body and small text meets at least 4.5:1 against its background (WCAG 2.1 AA, 1.4.3).
**Actual:** `color-contrast` is the **only** axe rule that fails anywhere in the app, but it fails on all 15 pages — 75 element instances. Because the worst offenders live in the persistent sidebar, they are present on every screen. Measured ratios run from **3.73:1 to 4.39:1**, all below the 4.5:1 threshold, and the affected text is small (9.5–12.5 px), which compounds the problem.
**Evidence:**
```
ratio | foreground | background | size   | sample text                        | scope
3.73  | #6b7280    | #15161c    | 10px   | "muhammadhussainzahid5@gmail.com"  | sidebar account block, every page
3.82  | #737377    | #15161c    | 9.5px  | "hussain" (workspace slug)         | sidebar, every page
3.99  | #6b7280    | #0c0e14    | 10px   | "WORKSPACE" / "CONNECTED"          | sidebar section labels, every page
4.38  | #6b7280    | #f1f4f8    | 11px   | "No chats yet" / "0 conversations" | /chat
4.39  | #6b7280    | #f3f4f6    | 11-12px| "Ready", "1 agents", "0 tools"     | /, /workspaces, /chat
```
Per-page violation counts: `/chat` 9, `/workspaces` 8, `/` 6, `/agents/new` 6, `/agents` 5, `/tools` 5, and 4 each on `/outcomes`, `/spaces`, `/library`, `/skills`, `/jobs`, `/routines`, `/notifications`, `/settings`, `/settings/notifications`.
**Suggested Fix:** These trace to a small number of design tokens — `--sidebar-text-subtle`, `--text-muted`, `--text-subtle` and the `text-white/40` utility. Darkening the light-theme muted tokens from `#6b7280` to roughly `#55606f`, and lightening the sidebar tokens to about `#8b93a1`, fixes nearly all 75 instances at once. Increasing the 9.5–10 px sizes to 11 px+ would also help legibility.

### Observations (Area 2)
- **OBS-05 — Once the theme is set manually, "follow system" cannot be restored from the UI.** The toggle starts as `Theme follows your system. Switch theme` with `localStorage.theme` unset, but after the first click it becomes a strict two-state light/dark switch (`Switch to light mode` ⇄ `Switch to dark mode`). There is no third state to hand control back to the OS setting short of clearing site data.
- **OBS-06 — Search inputs are labelled only by placeholder.** The search fields on `/tools`, `/outcomes`, `/library` and `/skills` have no `<label>`, `aria-label` or `aria-labelledby` — only a `placeholder` (e.g. `Search 1,000+ apps…`). axe does not flag this because placeholder supplies a fallback accessible name, but the visible label vanishes as soon as the user types, and placeholder-only labelling is discouraged (WCAG 3.3.2). A visually-hidden `<label>` would resolve it.
- **OBS-07 — `/spaces` shows the space name as the page `<h1>`.** The sidebar item reads "Spaces & Threads" but the page's `<h1>` is `"General"` (the name of the default space), so the heading does not identify the section the user navigated to.
- **OBS-08 — An authenticated page never reaches network idle.** `/` keeps an `EventSource` open to `/api/backend/notifications/stream?client_id=…` indefinitely (still pending after 20 s, 0 other requests in a 27 s window). This is correct behaviour for live notifications, but it means `networkidle`-style waits never resolve — relevant to anyone writing synthetic monitoring or E2E tests against this app, and the reason several timings in this report were measured to `domcontentloaded` instead.

---

## Area 3 — Forms, input validation and create flows

### What was tested
- `/agents/new` (full-page form: Name, Role, Model select, Instructions): empty submit, whitespace-only, 5 000-character input, special characters, XSS payloads, double-click submit, valid submit.
- Inline create forms opened from `New outcome`, `New routine`, `New item`, `New workspace`, `New thread`, plus the `New Skill` modal.
- `/settings` profile form: `maxlength`, required, whitespace-only, empty; `Upload picture` file input; `Change email` control (opened, never submitted).
- Chat composer: empty-send guard, real message round-trip.
- Public forms: login, signup, forgot-password (covered in Area 7 for the auth-specific cases).
- Stored-XSS verification by rendering saved values back across three separate surfaces.

### What works correctly
- **HTML5 required validation works on every form tested.** Empty submit on `/agents/new`, `/login`, `/signup` and `/forgot-password` is blocked client-side with native messages (`Please fill out this field.`) and focus moves to the first invalid field.
- **Email fields validate format natively:** `not-an-email` → *"Please include an '@' in the email address."*
- **Several create buttons are correctly disabled while the form is empty** — `Save workspace`, `Create item` (library), `Create Outcome` and `Start thread` all ship a disabled submit state rather than allowing a doomed request.
- **`/settings` is the strongest-validated form in the app:** `givenName`/`familyName` carry `maxlength="64"` (typing 200 characters truncates to exactly 64), are `required`, and `Save name` stays **disabled for both empty and whitespace-only** values.
- **Double-click submit is safely guarded.** A rapid double-click on `Create agent` produced exactly one agent (1 occurrence in the list), and a double-click on `Sign in` fired exactly one auth POST.
- **Stored XSS is correctly prevented.** An agent saved with the name `<img src=x onerror="document.title=…">XSSPROBE` and role `<b>bold</b> & "quoted" <svg onload=alert(1)>` was persisted verbatim (HTTP 201) and then rendered as **inert text** on every surface it reappeared on — the `/agents` list, the `/spaces` agent picker, and the `/chat` composer placeholder and `aria-label`. No `img[src=x]` or `svg[onload]` node was ever created, `document.title` was unchanged, and no JS dialog fired.
  ```
  hasImgX: false | hasSvgOnload: false | title: "Agents · Plug Agent"
  rendered as text: <img src=x onerror="document.title=String.fromCharCode(88,83,83)">XSSPROBE
  VERDICT: escaped correctly
  ```
- Chat composer disables **Send** while empty and enables it once text is entered; the full round-trip works (`POST /api/backend/chat/sessions` → 201, assistant replied "OK" in ~3 s, URL updated to `/chat/{id}`), with zero console errors.
- The profile picture input is properly constrained: `accept="image/jpeg,image/png,image/webp,image/gif"`, `multiple=false`, and labelled `Choose a profile picture`.
- 5 000-character input caused **no layout breakage anywhere** — no horizontal overflow on `/agents/new` or `/login`.

### Bugs

---
**ID:** BUG-011
**Title:** Raw backend (Pydantic) validation strings are shown to the user verbatim, repeated and without field names
**Category:** Usability / Error handling
**Severity:** Medium
**URL:** https://plugagent.brandlocus.xyz/agents/new
**Steps to Reproduce:**
1. Sign in and open `/agents/new`.
2. Enter a single space in **Name**, **Role** and **Instructions** (spaces satisfy the HTML5 `required` check).
3. Click **Create agent**.
**Expected:** A human-readable error attached to each offending field, e.g. *"Name can't be blank"* next to the Name input.
**Actual:** The API returns `422` with a structured Pydantic error that **does name each field** (`loc: ["body","name"]`, `["body","role"]`, `["body","system_prompt"]`), but the UI discards that information and concatenates the raw `msg` strings into one toast: *"Agent was not saved — String should have at least 1 character; String should have at least 1 character; String should have at least 1 character."* The same sentence appears three times, no field is identified, and the wording is internal validator language rather than product language. No field is marked `aria-invalid`, so screen-reader and keyboard users get no per-field signal either.
**Evidence:**
```
POST /api/backend/agents -> 422
{"detail":[
 {"type":"string_too_short","loc":["body","name"],         "msg":"String should have at least 1 character","ctx":{"min_length":1}},
 {"type":"string_too_short","loc":["body","role"],         "msg":"String should have at least 1 character","ctx":{"min_length":1}},
 {"type":"string_too_short","loc":["body","system_prompt"],"msg":"String should have at least 1 character","ctx":{"min_length":1}}]}

UI toast shown to the user:
"Agent was not saved

String should have at least 1 character; String should have at least 1 character; String should have at least 1 character"

aria-invalid elements on the page after submit: 0
```
Screenshot: `shots/form_agent_whitespace_err.png`
**Suggested Fix:** Map `detail[].loc` to the corresponding form field and render a friendly message inline per field, setting `aria-invalid="true"` and linking the message with `aria-describedby`. Keep a single generic toast for unmapped errors, and de-duplicate identical messages.

---
**ID:** BUG-012
**Title:** Agent form has no client-side length limit — the server's 100-character cap is only revealed after submitting, and the error does not say which field
**Category:** Functional / Usability / Validation
**Severity:** Medium
**URL:** https://plugagent.brandlocus.xyz/agents/new
**Steps to Reproduce:**
1. Open `/agents/new`.
2. Paste 3 000 characters into **Name**, fill Role and Instructions normally.
3. Click **Create agent**.
**Expected:** Either a `maxlength` on the input (as `/settings` already does with `maxlength="64"`), or a visible character counter and limit hint, so the limit is known before submitting.
**Actual:** All three fields accept 5 000 characters with no `maxlength` attribute (`maxLength` reports `-1`), no counter and no hint. On submit, the server rejects with `422 "String should have at most 100 characters"`, surfaced as *"Agent was not saved — String should have at most 100 characters"* — which never states that it is the **Name** field or that the cap is 100. The user must guess which of the three fields was too long.
**Evidence:**
```
Field attributes on /agents/new:
  Name         maxLength=-1 (none)  required=true
  Role         maxLength=-1 (none)  required=true
  Instructions maxLength=-1 (none)  required=true
Accepted input lengths in-browser: Name 5000, Role 5000, Instructions 5000  (no truncation)

POST /api/backend/agents -> 422
{"detail":[{"type":"string_too_long","loc":["body","name"],
  "msg":"String should have at most 100 characters","input":"LLLL…"}]}

UI toast: "Agent was not saved — String should have at most 100 characters"

Contrast with /settings, which does it correctly:
  givenName  maxLength=64  -> typing 200 chars yields value length 64
```
**Suggested Fix:** Add `maxLength={100}` to Name (and the matching server limits to Role/Instructions) and show a `n/100` counter as the limit is approached. Also apply the `loc`→field mapping from BUG-011 so the message names the field.

---
**ID:** BUG-013
**Title:** Whitespace-only values pass client validation on the agent form, causing an avoidable failed round-trip
**Category:** Validation
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/agents/new
**Steps to Reproduce:**
1. Open `/agents/new`, type a single space into Name, Role and Instructions.
2. Click **Create agent**.
**Expected:** Values are trimmed before validation, so the form blocks submission locally — the behaviour `/settings` already implements (its `Save name` button stays disabled for whitespace-only input).
**Actual:** HTML5 `required` is satisfied by whitespace, the request is sent, and the server rejects it with `422`. Two `422` console errors are logged. The product therefore has two different standards for the same problem: `/settings` prevents it client-side, `/agents/new` does not.
**Evidence:**
```
/agents/new: whitespace-only submit -> POST /api/backend/agents 422
  console: "Failed to load resource: the server responded with a status of 422 ()"  (x2)
/settings  : whitespace-only givenName -> "Save name" button: {"disabled":true}  (no request sent)
```
**Suggested Fix:** Trim on change/blur, or validate with `.trim().length > 0` before enabling the submit button.

---
**ID:** BUG-014
**Title:** Inline create forms do not move focus to their first field on `/outcomes`, `/routines` and `/library`
**Category:** Accessibility / Usability
**Severity:** Low
**URL:** /outcomes, /routines, /library
**Steps to Reproduce:**
1. Open `/outcomes` and click **New outcome**.
2. Observe where keyboard focus is (`document.activeElement`).
3. Compare with `/spaces` → **New thread** and `/workspaces` → **New workspace**.
**Expected:** Revealing a form moves focus to its first input, so a keyboard user can start typing immediately — the behaviour the product already has on `/spaces` and `/workspaces`.
**Actual:** On `/outcomes`, `/routines` and `/library` the newly revealed form appears (inputs go from 1→6, 0→7 and 1→5 respectively) but focus stays on the trigger button. A keyboard user must Tab blindly into a form that appeared somewhere below them.
**Evidence:**
```
/outcomes   New outcome    -> inputs 1 -> 6 | focus after open: BUTTON        <-- not moved
/routines   New routine    -> inputs 0 -> 7 | focus after open: BUTTON        <-- not moved
/library    New item       -> inputs 1 -> 5 | focus after open: BUTTON        <-- not moved
/spaces     New thread     -> inputs 2 -> 4 | focus: INPUT "Build and verify the checkout webhook"   (correct)
/workspaces New workspace  -> inputs 0 -> 2 | focus: INPUT "Engineering & Core Platform"             (correct)
```
**Suggested Fix:** Call `.focus()` on the first field when the form expands, as the `/spaces` and `/workspaces` implementations do.

### Observations (Area 3)
- **OBS-09 — "New chat" produces no visible feedback.** On `/chat` with 0 conversations, clicking **New chat** changes nothing measurable (body text length identical at 763 characters before and after, no new input, no URL change, focus lands on a `DIV`). This is defensible — the user is already looking at an empty new chat — but the button gives no confirmation that it did anything.
- **OBS-10 — The model `<select>` on `/agents/new` is a hidden native element behind a custom combobox** (`aria-hidden="true"`, `tabindex="-1"`, 1×1 px, 15 options). This is a standard pattern and axe raises no violation; noting it only because it makes the native control invisible to simple automation.
- **OBS-11 — Test data created during this run was intentionally left in place** (per the instruction not to delete anything). Please clean up when convenient:
  - Agent **"QA Test Agent 959285"** — role *"QA validation probe - safe to delete"*
  - Agent named with the XSS probe string **`<img src=x onerror="document.title=…">XSSPROBE`** — role *`<b>bold</b> & "quoted" <svg onload=alert(1)>`*
  - One chat session at **`/chat/08850f53-b461-4dea-a000-7bc06e218f27`** containing the message *"QA smoke test: reply with the single word OK."*
  - Workspace agent count consequently moved from 1 to 3. No skills, outcomes, routines, library items or workspaces were created; no account details were changed.

---

## Area 4 — Responsive layout (375 / 768 / 1366 / 1920 px)

### What was tested
Nine pages (`/`, `/chat`, `/agents`, `/workspaces`, `/outcomes`, `/jobs`, `/settings`, `/tools`, `/login`) rendered at all four required viewports — 36 page/viewport combinations — each checked for horizontal overflow, overflowing elements, sidebar vs hamburger behaviour, touch-target size and heading integrity, with full-page screenshots captured for each (`shots/rsp_<width>_<page>.png`). The mobile drawer was then exercised at 375 px.

### What works correctly
- **No horizontal overflow at any viewport on any page.** `scrollWidth` equalled `clientWidth` in all 36 combinations (375/375, 768/768, 1366/1366, 1920/1920) — zero overflowing elements found.
- Breakpoint behaviour is correct and consistent: at **375 px** the sidebar is hidden and a hamburger (`aria-label="Open navigation"`, `aria-controls="mobile-sidebar"`) appears; at **768 px and above** the persistent sidebar is shown and the hamburger is gone.
- **The mobile drawer is well built:** it opens to 288 px, exposes all 12 navigation links, sets `aria-expanded="true"`, locks background scroll (`body { overflow: hidden }`), closes automatically after navigating, and closes on **Escape**.
- All headings render correctly at every width; no clipped or truncated `<h1>` was observed.
- The authenticated pages correctly use the full width at 1920 px without stretched or stranded content.

### Bugs

---
**ID:** BUG-015
**Title:** Mobile drawer does not move focus into itself, and the hamburger's accessible name stays "Open navigation" while it is open
**Category:** Accessibility
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/ at 375 px
**Steps to Reproduce:**
1. Load the site at 375 px wide, signed in.
2. Activate the hamburger (`aria-label="Open navigation"`).
3. Inspect `document.activeElement` and re-read the button's `aria-label`.
**Expected:** Focus moves into the drawer (first link or close control) so keyboard/screen-reader users land in the menu they just opened, and the toggle's name flips to "Close navigation" to describe its current action.
**Actual:** The drawer opens correctly and sets `aria-expanded="true"`, but focus remains outside it, and the `aria-label` is still `Open navigation` — so a screen-reader user hears "Open navigation, expanded" and is given no indication that activating it again closes the menu.
**Evidence:**
```
{ "drawerPresent": true, "drawerW": 288, "expanded": "true",
  "hLabel": "Open navigation",        <-- unchanged while open
  "focusInDrawer": false,             <-- focus never entered the drawer
  "bodyScrollLock": "hidden" }
```
Screenshot: `shots/mobile_drawer.png`
**Suggested Fix:** Move focus to the first focusable element in `#mobile-sidebar` on open, restore it to the toggle on close, and swap the label to `Close navigation` while `aria-expanded="true"`.

---
**ID:** BUG-016
**Title:** Several text links fall below the 24 × 24 px minimum target size on mobile
**Category:** Accessibility (WCAG 2.5.8) / Usability
**Severity:** Low
**URL:** `/` , `/agents` , `/jobs` , `/login` at 375 px
**Steps to Reproduce:**
1. Load each page at 375 px.
2. Measure the bounding boxes of inline links.
**Expected:** Interactive targets are at least 24 × 24 px (WCAG 2.2 AA, 2.5.8), ideally ~44 px for primary mobile actions.
**Actual:** Several frequently-used links are only 15–21 px tall. The two most important are on the login page, where `Forgot your password?` is 15 px and `Create an account` is 16 px tall — both are primary paths for a user who cannot get in. The in-app `Manage` links on `/agents` are 17 px tall and repeat once per agent row.
**Evidence:**
```
/login   : A 126x15 "Forgot your password?"   A 110x16 "Create an account"
/agents  : A  76x17 "Manage" (x3)             A 139x21 "Plug Agent home"
/        : A  43x18 "View all"                A  40x18 "All jobs"
/jobs    : A  92x20 "Open routines"
```
**Suggested Fix:** Add vertical padding (e.g. `py-2`) or an invisible expanded hit area to these inline links so each target reaches at least 24 px, prioritising the two on `/login`.

### Observations (Area 4)
- **OBS-12 — 768 px shows the full desktop sidebar.** At tablet width the 248 px sidebar is pinned open, leaving ~520 px for content. Nothing overflows, but on a portrait tablet the content column is narrow; a collapsed-by-default sidebar at this breakpoint would give more room.
- **OBS-13 — `/login` renders a decorative `<aside>` panel at ≥1366 px** (the "Outcome / Decision / Record" marketing column). It is purely presentational and caused no layout issues at any width.

---

## Area 5 — Accessibility (keyboard, focus, semantics, contrast)

### What was tested
- axe-core 4.10.2 (WCAG 2.0/2.1 A + AA rule sets) on 15 authenticated pages, plus targeted runs of `label`, `button-name`, `link-name`, `select-name`, `landmark-*`, `heading-order`, `region`, `duplicate-id`, `aria-*` and `autocomplete-valid`.
- Manual keyboard sweep: tab order on `/login` and on the authenticated shell (14 stops), skip-link activation, focus-indicator measurement on key controls, `Enter` activation of links and buttons, `Escape` on modals and the mobile drawer, and focus behaviour when a modal opens.
- Accessible-name computation via Chrome's accessibility tree for all icon buttons, switches and comboboxes.

### What works correctly
- **axe-core found only one failing rule across the entire authenticated app** — `color-contrast` (reported as BUG-010). There were **zero** violations of `label`, `button-name`, `link-name`, `select-name`, `aria-*`, `heading-order`, `region`, `duplicate-id` or `autocomplete-valid`, and **zero** "incomplete" results needing review.
- **Focus indicators are excellent and consistent:** every control measured carried a `solid 2px rgb(77, 124, 15)` outline — sidebar links, icon buttons, the account menu, form fields and the skip link all showed it. No control was found without a visible focus indicator.
- **The skip link works end to end:** it is the first Tab stop, is visible when focused, and `Enter` moves real focus to `#main-content` (`activeElement` becomes `main-content`).
- **Tab order is logical** in the app shell (skip link → logo → collapse → workspace switcher → the eleven nav links) and on `/login`, where the email field is `autofocus`ed and the order then follows the visual layout exactly.
- **All icon-only controls have accessible names** (`Notifications`, `Collapse sidebar` / `Expand sidebar`, `Open navigation`, `Open account menu`, `Add files`, `Start this task`, `Show password`, `Refresh devices`, and six `Use #… as the PlugBot accent` swatches).
- **All 16 notification toggles are correct `role="switch"` controls** with accurate `aria-checked` state and meaningful names ("Push for Approvals, questions & connections", "Pause push during quiet hours", "Count in the tab title"…).
- Menus use the proper `role="menuitem"` + roving-`tabindex` pattern; `Escape` closes both the modal and the mobile drawer; `<html lang="en">` is set on every page.

### Bugs

---
**ID:** BUG-017
**Title:** Modal dialog (`aria-modal="true"`) does not move focus into itself and does not trap it — the first two Tab stops land on background content
**Category:** Accessibility (WCAG 2.4.3 focus order)
**Severity:** Medium
**URL:** https://plugagent.brandlocus.xyz/skills (the **New Skill** / "Create a procedural skill" modal)
**Steps to Reproduce:**
1. Sign in and open `/skills`.
2. Focus the **New Skill** button and press `Enter` (mouse click behaves identically).
3. Inspect `document.activeElement`, then press `Tab` repeatedly and track whether focus is inside the dialog.
**Expected:** When a dialog with `aria-modal="true"` opens, focus moves into it (first field or close button) and is trapped until dismissed, so a keyboard or screen-reader user cannot interact with the obscured page behind it.
**Actual:** Focus stays on the trigger button outside the dialog. Tabbing then walks through **background** controls first — the page's search input, then the page's `Create Skill` button — and only reaches the dialog on the third Tab. Because the modal visually covers the page, a keyboard user is typing into controls they cannot see. The same pattern appears on the "Connect apps" modal and the mobile drawer (BUG-015).
**Evidence:**
```
dialog opened via Enter:
  {"open":true,"focusInDialog":false,"active":"BUTTON New Skill"}

Tab sequence immediately after the modal opens:
  1. OUT:INPUT/Search skills, trigger      <-- background page
  2. OUT:BUTTON/Create Skill               <-- background page
  3. IN :BUTTON/Close create skill
  4. IN :INPUT/postgres-optimizer
  5. IN :INPUT/Run when the user repo
```
Screenshot: `shots/dlg__skills.png`
**Suggested Fix:** Use the focus-management behaviour the dialog primitive already provides (e.g. Radix `Dialog.Content` handles `onOpenAutoFocus` and trapping), or implement it manually: focus the first field on open, cycle Tab/Shift+Tab within the dialog, and return focus to the trigger on close. Note `Escape` already closes correctly.

### Observations (Area 5)
- **OBS-14 — Contrast is the single systemic accessibility defect.** All 75 axe failures reduce to about four design tokens (`--sidebar-text-subtle`, `--text-muted`, `--text-subtle`, `text-white/40`); fixing those values resolves the issue app-wide. Details and measured ratios are in BUG-010.
- **OBS-15 — The "Sign out" menu item is a `<div role="menuitem" tabindex="-1">`.** This is the standard roving-tabindex menu pattern rather than a defect — axe raises nothing, and it is reachable and operable by keyboard within the open menu — but a `<button>` inside the menu item would be more robust if the menu primitive is ever replaced.
- **OBS-16 — Nothing in the app depends on colour alone** among the states observed (agent status, job status and notification toggles all carry text labels alongside any colour), so no 1.4.1 issue was found.

---

## Area 6 — Performance

### What was tested
Navigation Timing, Paint Timing and LCP captured on eight pages (`/login`, `/`, `/chat`, `/agents`, `/workspaces`, `/jobs`, `/tools`, `/settings`); five repeated warm loads of `/` to separate connection cost from server cost; Cloudflare `server-timing` inspection; client-side soft-navigation timings; direct API latency; and `cache-control` / compression on static assets.

### What works correctly
- **Static asset caching and compression are correctly configured.** Every `_next/static` asset returns `cache-control: public, max-age=31536000, immutable` with `cf-cache-status: HIT` and `gzip` or `zstd` encoding (fonts served as pre-compressed `woff2`).
- **Payloads are reasonable for an app of this complexity:** 293–444 KB transferred per page (871–1372 KB decoded), of which 207–358 KB is JavaScript.
- **Soft (client-side) navigations are quick:** 545 ms–1109 ms to change route within the shell.
- Cloudflare edge overhead is negligible — `server-timing: cfEdge;dur=2`.
- No layout-shift problems or long-task stalls were observed; no page failed to become interactive.

### Bugs

---
**ID:** BUG-018
**Title:** Origin server takes ~1.0–1.1 s to render every authenticated page, pushing first-load FCP/LCP to 2.9–4.1 s
**Category:** Performance
**Severity:** Medium
**URL:** All authenticated routes (measured on `/`, `/chat`, `/agents`, `/workspaces`, `/jobs`, `/tools`, `/settings`)
**Steps to Reproduce:**
1. Sign in, then load any authenticated page with DevTools timing (or read `performance.getEntriesByType('navigation')`).
2. Reload four more times on the same warm connection and compare.
3. Read the `server-timing` response header.
**Expected:** LCP under 2.5 s (Core Web Vitals "good") and a server response under ~500 ms. Because every page is `cache-control: private, no-cache, no-store`, this cost is paid on **every** full navigation — nothing is cacheable.
**Actual:** First load of each page produced **TTFB 2.6–3.4 s and FCP/LCP 2.9–4.1 s**. Warm repeat loads settle at **TTFB ≈1.06–1.11 s** (one outlier at 1.83 s), and `server-timing` attributes essentially all of it to the origin: **`cfOrigin;dur=1067`** against `cfEdge;dur=2`. So roughly one second per navigation is origin render time, not network or edge. Each backend call adds a further 430–515 ms, and three of them are made per page.
**Evidence:**
```
First loads (cold connection):
  /login       TTFB 1312ms | FCP 1472ms | LCP 1472ms | 22 reqs |   2KB
  /            TTFB 3430ms | FCP 4076ms | LCP 4076ms | 42 reqs | 306KB
  /chat        TTFB 2767ms | FCP 3124ms | LCP 3124ms | 51 reqs | 444KB
  /agents      TTFB 2616ms | FCP 2924ms | LCP 2924ms | 45 reqs | 301KB
  /workspaces  TTFB 2620ms | FCP 2836ms | LCP 3804ms | 47 reqs | 321KB
  /jobs        TTFB 2727ms | FCP 3052ms | LCP 3052ms | 41 reqs | 293KB
  /tools       TTFB 2680ms | FCP 2960ms | LCP 2960ms | 70 reqs | 298KB
  /settings    TTFB 2704ms | FCP 2992ms | LCP 2992ms | 47 reqs | 326KB

Five warm loads of / (connection already established):
  run1 TTFB 3350ms (requestStart 2175ms - included connection setup)
  run2 TTFB 1110ms | run3 TTFB 1104ms | run4 TTFB 1831ms | run5 TTFB 1059ms

server-timing: cfCacheStatus;desc="DYNAMIC", cfEdge;dur=2, cfOrigin;dur=1067
cache-control: private, no-cache, no-store, max-age=0, must-revalidate

Individual API latency (warm, client-side fetch):
  /api/auth/session        200 in 432ms
  /api/backend/agents      200 in 506ms
  /api/backend/workspaces  200 in 514ms
```
**Suggested Fix:** Profile the server render — the ~1 s origin time with three 430–515 ms backend calls per page suggests sequential awaits during SSR. Parallelise the backend calls, move non-critical data behind `Suspense` so first paint is not blocked, and cache the slow per-request lookups (`config`, `preferences`, which appear on every page). The 70 requests on `/tools` are also worth consolidating.

### Observations (Area 6)
- **OBS-17 — Sign-out takes ~10.9 s.** Clicking **Sign out** to landing on `/logout/success` measured 10 887 ms. It completes correctly and clears the session, but with no progress indication for ten seconds it reads as a hang. Login is far quicker (click → off `/login` in 3.4–3.7 s).
- **OBS-18 — No skeleton/loading placeholders were detected.** With all `/api/backend/**` responses delayed by 3 s artificially, `/jobs` showed `0` elements matching `animate-pulse`/`skeleton`/`aria-busy`. Because the data is server-rendered, the delay lands in TTFB instead — the user sees the previous page or a blank document rather than a loading state. This is consistent with BUG-018 and is the main reason the slow TTFB is felt as sluggishness.
- **OBS-19 — The `/login` document transfers only ~2 KB but decodes to 616 KB**, i.e. compression is working very effectively on the public pages.

---

## Area 7 — Authentication, session security, API and network error handling

### What was tested
- Login negative cases: empty submit, malformed email, non-existent account, correct email with wrong password (one attempt, to avoid lockout), SQL/XSS injection strings, 5 000-character input, double-click submit.
- Forgot-password: empty, malformed, and a non-existent address.
- Signup client-side validation and password policy (no account was created).
- Sign out, session invalidation, and back-button behaviour afterwards.
- Unauthenticated access to five API endpoints; a tampered session cookie; an injected `500`; full offline operation; and a 3-second artificial API delay.

### What works correctly
- **Login does not leak account existence.** A non-existent address and the real address with a wrong password produce the *identical* message: *"Could not sign you in — That email address or password is not correct."*
- **Injection attempts are rejected safely.** `' OR '1'='1'--@x.com` with a `<script>` password left the user on `/login`, executed no script (`window.__x` null, no JS dialog) and produced no auth bypass.
- **5 000-character credentials** were handled gracefully — rejected, no layout overflow, no error page.
- **Double-click on Sign in fired exactly one authentication POST** and logged in once.
- **Signup validation is solid:** four `required` fields, `minlength="8"` on the password, and a live requirements counter ("0 of 4 password requirements met").
- **Every protected API endpoint rejects unauthenticated requests** with `401` and a clean, non-leaky message — and no user data appeared in any unauthenticated response.
  ```
  /api/backend/agents              -> 401 {"detail":"Your session has ended. Sign in again."}
  /api/backend/workspaces          -> 401 {"detail":"Your session has ended. Sign in again."}
  /api/backend/chat/sessions       -> 401 {"detail":"Your session has ended. Sign in again."}
  /api/backend/notifications/stream-> 401 {"detail":"Your session has ended. Sign in again."}
  /api/auth/session                -> 200 null        (NextAuth's normal "no session" response)
  ```
- **A tampered session cookie is rejected** — `/` with a forged `__Secure-authjs.session-token` redirects to the login gate and serves no app content.
- **Sign out is correct and complete:** it lands on a dedicated `/logout/success` page ("You are signed out"), the session cookie is **cleared**, `/agents` afterwards redirects to the login gate, and pressing **Back** shows the login page with **no cached private content** (no email address, agent names or greeting visible).
- Session cookies use hardened prefixes and flags throughout (`__Secure-`/`__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`).

### Bugs

---
**ID:** BUG-019
**Title:** Password-reset form discloses whether an email address has an account (user enumeration), contradicting the login form's own generic message
**Category:** Security (information disclosure)
**Severity:** Medium
**URL:** https://plugagent.brandlocus.xyz/forgot-password
**Steps to Reproduce:**
1. Open `/forgot-password` while logged out.
2. Enter an address that has no account, e.g. `qa-no-such-user-9281@example.com`.
3. Click **Send reset link** and read the response.
**Expected:** A neutral confirmation regardless of whether the account exists — e.g. *"If an account exists for that address, we've sent a reset link"* — which is exactly the discretion the **login** form already applies.
**Actual:** The page replies *"Could not send the link — We could not find an account for that email address. Check the spelling, or create an account instead."* This turns the reset form into a free oracle for testing whether any email address is registered, which supports targeted phishing and credential-stuffing. The inconsistency is notable: the login form was deliberately written to avoid this, so the protection is simply missing on this one form.
**Evidence:**
```
/forgot-password with qa-no-such-user-9281@example.com:
  "Could not send the link
   We could not find an account for that email address. Check the spelling, or create an account instead."

/login with the same non-existent address:
  "That email address or password is not correct."     <-- correctly generic
/login with the real address + wrong password:
  "That email address or password is not correct."     <-- identical, no enumeration
```
Screenshot: `shots/forgot_nouser.png`
**Suggested Fix:** Always return the same neutral success state from `/forgot-password` and send the email only when the account exists. If the "create an account instead" hint is valuable for usability, accept the trade-off explicitly, or at minimum rate-limit the endpoint per IP.

---
**ID:** BUG-020
**Title:** Losing connectivity replaces the app with the browser's native error page — no offline state, no retry, no app shell
**Category:** Error handling / UX
**Severity:** Low
**URL:** https://plugagent.brandlocus.xyz/agents (any in-app navigation while offline)
**Steps to Reproduce:**
1. Sign in and open `/agents`.
2. Disconnect the network (or set the browser offline).
3. Click **New agent**.
**Expected:** The app keeps its shell and shows an inline "You're offline — retry" state, since the user is mid-session in a client-side-routed application.
**Actual:** The RSC navigation fails with `net::ERR_INTERNET_DISCONNECTED` and Chrome's own error page replaces the entire application — including the offline dinosaur game (the page `<h1>` becomes *"Press space to play"*). No application-level message, no retry affordance, and the user's place in the app is lost. The app recovers correctly once connectivity returns.
**Evidence:**
```
after clicking "New agent" while offline:
 { "url": "/", "h1": "Press space to play", "errs": [],
   "text": "Press space to play | Try: | Checking the network cables, modem, and router | … | ERR_INTERNET_DISCONNECTED" }
offline feedback from the app: none

requestfailed:
  /agents/new?_rsc=cpiwb  net::ERR_INTERNET_DISCONNECTED
  /agents/new             net::ERR_INTERNET_DISCONNECTED

After reconnecting: /agents -> 200 (full recovery)
```
Screenshot: `shots/offline.png`
**Suggested Fix:** Catch navigation/fetch failures in an error boundary and render an in-app offline notice with a retry button; optionally register a service worker with an offline fallback document so the shell survives.

### Observations (Area 7)
- **OBS-20 — Account lockout was not tested.** Only one wrong-password attempt was made against the live account, deliberately, so that a lockout policy could not block the rest of the testing. Whether repeated failures throttle or lock the account is therefore unverified.
- **OBS-21 — The injected-500 test did not exercise the client error path.** Forcing `**/api/backend/agents*` to return `500` left `/agents` rendering the full, correct agent list, because that data is fetched server-side during SSR rather than by the browser. Client-side API failure handling for server-rendered data could not be reached from the browser and remains untested; the `/api/backend/**` calls that *are* client-side (`config`, `preferences`, `connections`) were never observed failing naturally.
- **OBS-22 — Identity is delegated to a self-hosted Zitadel instance** at `zitadel.brandlocus.xyz` (the `authRequest=V2_…` parameters and the `loginName` field are Zitadel's login flow), with Auth.js/NextAuth holding the application session and `zitadel` as the sole configured OIDC provider (`/api/auth/providers`). Password handling is therefore outside this application, consistent with its own claim: *"Verified by your identity provider. We never store your password."*
- **OBS-23 — `/api/auth/signout` responds to a plain GET with a full HTML page.** It did not sign the session out on GET (the session remained valid), so this is not a CSRF finding; noting it because the real sign-out path is a `POST` to `/api/auth/logout`, and the stray GET endpoint is reachable.

---

# Executive Summary

**Verdict: the application is in good shape.** Across roughly 150 page loads covering 22 distinct routes, four viewports, every navigation item, every form I could reach and a full authentication lifecycle, the app produced **zero uncaught JavaScript errors, zero unexpected HTTP 4xx/5xx responses and zero failed network requests**. Every console error I recorded was one I deliberately provoked (a 404 probe, or a `422` from intentionally invalid form input). For a product that self-describes as a prototype, that is an unusually clean baseline.

**20 bugs were found: 1 High, 8 Medium, 11 Low. No Critical issues, and no data-loss or authentication-bypass defects.**

What is genuinely strong:
- **Security fundamentals hold.** All 11 protected routes redirect unauthenticated users to the login gate with nothing leaked; all protected API endpoints return `401` with non-leaky messages; a tampered session cookie is rejected; session cookies use `__Secure-`/`__Host-` prefixes with `HttpOnly`, `Secure` and `SameSite=Lax`; sign-out genuinely clears the session and the back button shows no cached private content.
- **Stored XSS is properly prevented.** An agent saved with `<img src=x onerror=…>` and `<svg onload=alert(1)>` in its name and role was persisted verbatim and rendered as inert text on all three surfaces where it reappeared. SQL/XSS injection at the login form achieved nothing.
- **Login avoids user enumeration** — a wrong password and a non-existent account return the identical message.
- **Accessibility is well above average.** axe-core found exactly one failing rule (contrast) across 15 pages: no missing labels, no unnamed buttons, no ARIA misuse, no heading-order problems. Focus indicators are consistent everywhere, the skip link genuinely works, and all 16 notification toggles are correct `role="switch"` controls.
- **Responsive layout is clean** — zero horizontal overflow in all 36 page/viewport combinations, with a well-behaved mobile drawer (scroll lock, closes on Escape and after navigation).
- **Core flows work.** Login, the full chat round-trip (agent replied in ~3 s), agent creation, navigation, theme toggle, sidebar collapse and sign-out all function correctly, and double-click submission is guarded on both the agent form and the login form.

Where attention is most warranted, in order:
1. **BUG-006 (High)** — the **Tools** sidebar link never navigates. It opens a "Connect apps" modal instead, which leaves the real `/tools` page unreachable by clicking anywhere in the UI, while right-click/new-tab on the same control *does* open it. One nav item out of eleven behaving differently from its own markup is the most user-visible defect found.
2. **Validation feedback (BUG-011, BUG-012, Medium)** — raw Pydantic strings such as *"String should have at least 1 character"* are shown to users three times over with no field named, and the server's 100-character name limit is never expressed in the form. The API response already contains the field names needed to fix this properly.
3. **Performance (BUG-018, Medium)** — the origin takes ~1.07 s to render every authenticated page (`cfOrigin;dur=1067`), and since all pages are `no-store`, that cost recurs on every full navigation; first loads reach FCP/LCP of 2.9–4.1 s. Three sequential 430–515 ms backend calls per page are the likely cause.
4. **Security hardening (BUG-001, BUG-019, Medium)** — no `CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options` or `Referrer-Policy` on any response, and the password-reset form discloses whether an address is registered, contradicting the care already taken on the login form.
5. **Modal focus management (BUG-017, Medium)** — modals set `aria-modal="true"` but leave focus outside and untrapped, so the first two Tab stops land on page content hidden behind the overlay.
6. **Contrast (BUG-010, Medium)** — 75 element instances fail WCAG AA, but they reduce to about four design tokens, so this is a small fix with broad reach.

---

# Bug list, sorted by severity

| ID | Severity | Category | Title | Area |
|----|----------|----------|-------|------|
| BUG-006 | **High** | Functional / Navigation | "Tools" sidebar link opens a modal instead of navigating; `/tools` page unreachable from the UI | 2 |
| BUG-001 | Medium | Security / Config | No HTTP security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy) | 1 |
| BUG-002 | Medium | Functional / UX | Authenticated 404 is the unstyled Next.js default — no app shell, no way back | 1 |
| BUG-010 | Medium | Accessibility | Low-contrast text fails WCAG AA on all 15 pages (75 elements, ratios 3.73–4.39:1) | 2 |
| BUG-011 | Medium | Usability / Errors | Raw backend validation strings shown verbatim, repeated, with no field named | 3 |
| BUG-012 | Medium | Validation | No client-side length limit; server's 100-char cap revealed only after submit | 3 |
| BUG-017 | Medium | Accessibility | Modal does not move or trap focus; first two Tab stops hit background content | 5 |
| BUG-018 | Medium | Performance | Origin renders every page in ~1.07 s; first-load FCP/LCP 2.9–4.1 s | 6 |
| BUG-019 | Medium | Security | Password-reset form discloses whether an email has an account (enumeration) | 7 |
| BUG-003 | Low | Functional / UX | `/login` and `/signup` stay accessible while already authenticated | 1 |
| BUG-004 | Low | SEO | No canonical URL, no Open Graph/Twitter tags, no sitemap, duplicated description | 1 |
| BUG-005 | Low | Security (disclosure) | `x-powered-by: Next.js` header exposed | 1 |
| BUG-007 | Low | UI / SEO | Six pages fall back to the generic title "Plug Agent" | 2 |
| BUG-008 | Low | Accessibility / HTML | `/workspaces` and `/spaces` render two `<main>` landmarks, one nested | 2 |
| BUG-009 | Low | Accessibility | `/chat` contains two `<h1>` elements | 2 |
| BUG-013 | Low | Validation | Whitespace-only input passes client validation on the agent form | 3 |
| BUG-014 | Low | Accessibility / UX | Inline create forms don't focus their first field on `/outcomes`, `/routines`, `/library` | 3 |
| BUG-015 | Low | Accessibility | Mobile drawer doesn't take focus; hamburger label stays "Open navigation" when open | 4 |
| BUG-016 | Low | Accessibility | Several text links below the 24×24 px minimum target size on mobile | 4 |
| BUG-020 | Low | Error handling | Going offline replaces the app with Chrome's native error page; no offline state | 7 |

**Totals — Critical: 0 · High: 1 · Medium: 8 · Low: 11**

---

# Observations (non-defects and things worth knowing)

These are not bugs, but they are either deliberate trade-offs worth confirming, environmental facts, or things that shaped how the testing was done.

| ID | Observation |
|----|-------------|
| OBS-01 | Logged-out users never see a 404 — every unknown path redirects to login. Prevents route enumeration, but makes broken public links look like login prompts. |
| OBS-02 | The whole product is gated, yet `robots.txt` publishes `Allow: /`, so the Cloudflare-managed crawler rules have no practical effect on indexable content. |
| OBS-03 | The public `/login` gate takes 3.7–6.6 s to reach network-idle, with TTFB 981 ms–1.3 s. |
| OBS-04 | Every public page footer reads *"Fictional data · Product-vision prototype · Not production"*, which tempers the severity of data-level issues. |
| OBS-05 | Once the theme is set manually it becomes a strict light/dark switch — "follow system" cannot be restored without clearing site data. |
| OBS-06 | Search inputs on `/tools`, `/outcomes`, `/library`, `/skills` are labelled only by placeholder (axe accepts it as a fallback name, but the label disappears on typing). |
| OBS-07 | `/spaces` uses the space name ("General") as its `<h1>` rather than naming the section the user navigated to ("Spaces & Threads"). |
| OBS-08 | Authenticated pages never reach network idle — an `EventSource` to `/api/backend/notifications/stream` stays open by design. Relevant to anyone writing E2E tests or synthetic monitoring. |
| OBS-09 | **New chat** on an already-empty `/chat` produces no visible feedback (body text identical before and after). |
| OBS-10 | The model `<select>` on `/agents/new` is a hidden 1×1 px native element behind a custom combobox — a standard pattern, noted only because it is invisible to simple automation. |
| OBS-11 | **Test data left in place** (nothing was deleted, per instructions) — see cleanup list below. |
| OBS-12 | At 768 px the full 248 px desktop sidebar stays pinned open, leaving ~520 px of content width. |
| OBS-13 | `/login` renders a decorative marketing `<aside>` at ≥1366 px; purely presentational, no layout impact. |
| OBS-14 | All 75 contrast failures reduce to ~4 design tokens (`--sidebar-text-subtle`, `--text-muted`, `--text-subtle`, `text-white/40`). |
| OBS-15 | "Sign out" is a `<div role="menuitem" tabindex="-1">` — the standard roving-tabindex menu pattern, not a defect. |
| OBS-16 | No state in the app appeared to rely on colour alone; statuses carry text labels. |
| OBS-17 | Sign-out takes ~10.9 s with no progress indication, so it reads as a hang even though it completes correctly. |
| OBS-18 | No skeleton/loading placeholders exist (`0` matches for `animate-pulse`/`skeleton`/`aria-busy`); because data is server-rendered, slowness lands in TTFB instead. |
| OBS-19 | The `/login` document transfers ~2 KB but decodes to 616 KB — compression is working very well. |
| OBS-20 | Account lockout / rate limiting deliberately **not** tested (only one wrong-password attempt was made). |
| OBS-21 | The injected-`500` test did not reach the client error path — `/agents` data is fetched server-side, so it rendered correctly regardless. |
| OBS-22 | Identity is delegated to a self-hosted **Zitadel** instance (`zitadel.brandlocus.xyz`) with Auth.js holding the app session; `zitadel` is the only configured OIDC provider. |
| OBS-23 | `GET /api/auth/signout` returns a full HTML page but does **not** terminate the session (the real path is `POST /api/auth/logout`), so it is not a CSRF finding — just a reachable stray endpoint. |
| OBS-24 | **Repository/deployment mismatch:** the working folder is the `careslot` repository (routes `/doctors`, `/appointments`, `/register`, `/dashboard`, `/admin`), none of which exist on this deployment — they all 404 when authenticated. The live site is a different product, "Plug Agent". All findings here are from black-box testing of the live site only. |

### Test data created (left in place — nothing was deleted)
- Agent **"QA Test Agent 959285"** — role *"QA validation probe - safe to delete"*
- Agent named with the XSS probe string **`<img src=x onerror="document.title=…">XSSPROBE`** — role *`<b>bold</b> & "quoted" <svg onload=alert(1)>`*
- One chat session at **`/chat/08850f53-b461-4dea-a000-7bc06e218f27`** containing *"QA smoke test: reply with the single word OK."*
- Workspace agent count moved from 1 to 3 as a result.
- **Not** created/changed: no skills, outcomes, routines, library items or workspaces; no account email, password or display name was modified; no payment data was entered anywhere; no third-party app was connected.

---

# Areas not tested (and why)

**Deliberately avoided per the testing rules**
- **Account email and password changes** — the `Change email` control was opened but never submitted; no password change was attempted.
- **Any delete or remove flow** — agent deletion, chat deletion, workspace deletion, skill/library removal. This also means the test data above remains.
- **Payment and billing** — no billing surface was found in the authenticated app, and no real payment data was entered.

**Blocked by the need for real third-party credentials or side effects**
- **"Continue with Google" / "Sign up with Google"** OAuth — requires real Google account credentials.
- **Completing signup** — the signup form's validation was tested, but no account was created on the identity provider.
- **Password-reset email delivery and the reset link itself** — no reset was triggered for the real account; only the form's validation and enumeration behaviour were checked.
- **Connecting third-party apps** — the "Connect apps" modal lists Gmail, GitHub, Google Calendar, Notion, Google Sheets, Slack and ~1,000 more via Composio. Completing any OAuth grant would give the app real access to live accounts, so only the modal's structure was inspected.
- **Telegram connection** and **custom MCP connector creation** (Streamable HTTP / legacy SSE endpoints) — both require real external endpoints.
- **File upload end to end** — the profile-picture and library `Add files` inputs were inspected for `accept`/`multiple` constraints, but no file was uploaded.

**Out of reach of this test environment**
- **Account lockout / brute-force throttling** — intentionally untested to keep the account usable (OBS-20).
- **Client-side API failure handling for server-rendered data** — unreachable from the browser because the data is fetched during SSR (OBS-21).
- **Agent "Computer" sandbox execution**, long-running jobs, and **routine scheduling over time** — these need wall-clock time and real agent runs to observe.
- **Email/push notification delivery** — the notification preferences UI was tested, but no actual notification was triggered or received.
- **Shared Links functionality** — the `/settings/shared-links` page loads correctly, but no link was created or shared.
- **Multi-user, roles and permissions** — only one standard-user account was available; the `roles` array on the session was empty, so no admin or cross-user authorisation testing was possible.

**Methodology limits worth stating plainly**
- **Single browser:** all testing used real Google Chrome (via Playwright). **Firefox and Safari/WebKit were not tested**, so no cross-browser rendering or behaviour comparison is included.
- **Emulated viewports, not real devices:** the four required widths were tested by resizing Chrome. Real touch gestures, on-screen keyboards, iOS/Android quirks and device performance were not covered.
- **Programmatic accessibility, not assistive-technology testing:** findings come from axe-core, the Chrome accessibility tree and manual keyboard operation. **No real screen reader (NVDA, JAWS, VoiceOver) was used**, so announcement quality and reading order were not verified by ear.
- **No load or stress testing**, no sustained soak test, and performance figures come from a single location on one connection — treat the absolute numbers as indicative, though the `server-timing: cfOrigin;dur=1067` figure is server-side and location-independent.
- **Print stylesheets, internationalisation and RTL layouts** were not examined.

### Evidence
112 full-page screenshots and the raw JSON result sets (crawl inventory, axe output, responsive matrix, performance timings) are in:
`C:\Users\dt\AppData\Local\Temp\claude\e4f12bcbdf4bc613\c7a43c25-04de-4f5f-aa83-8c279972154a\scratchpad\qa\`
(`shots/` for images; `out_a1.json`, `out_b1.json`, `out_axe.json`, `out_responsive.json`, `out_perf.json` for data.)

---

# Area 8 — Passive security review (authorized, non-invasive)

**Date:** 2026-11-16 · **Authorization:** application owner, for their own property
**Scope, as requested:** HTTPS/transport, security headers, cookie flags, sensitive data in page source and client storage, and whether protected pages are reachable when logged out.
**Explicitly excluded:** no exploitation, no injection, no fuzzing, no brute force, no authorization bypass attempts. Every action below is a plain `GET` as an ordinary visitor, one normal interactive login, and reading of the browser's own cookie/storage state.

## Summary

| # | Check | Result |
|---|-------|--------|
| 1 | TLS configuration | **Pass** — TLS 1.3, TLS 1.0/1.1 rejected, valid cert with correct SAN |
| 2 | HTTP → HTTPS upgrade | **Fail** — no server-side redirect and no HSTS (SEC-01) |
| 3 | Security response headers | **Fail** — CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy all absent (SEC-02) |
| 4 | Framework disclosure | **Minor** — `x-powered-by: Next.js` (SEC-03) |
| 5 | Cookie flags | **Pass** — all 7 cookies HttpOnly + Secure + SameSite=Lax with `__Host-`/`__Secure-` prefixes |
| 6 | Sensitive data in page source | **Pass** — no tokens, keys or secrets found |
| 7 | Sensitive data in client storage | **Pass** — storage is essentially empty |
| 8 | Secrets in JS bundles / source maps | **Pass** — 481 KB scanned, nothing found, no maps exposed |
| 9 | Protected pages while logged out | **Pass** — all 17 gated, zero data leakage |
| 10 | Common exposed files | **Pass** — `.env`, `.git/config`, `package.json`, `next.config.js` not served |

---

## 1. Transport / TLS — Pass

```
Certificate:  CN=brandlocus.xyz
              SAN: DNS:brandlocus.xyz, DNS:*.brandlocus.xyz      (covers plugagent.brandlocus.xyz)
Issuer:       C=US, O=Google Trust Services, CN=WE1
Expires:      2027-01-07 16:50:28 GMT                             (valid, ~14 months remaining)
Negotiated:   TLSv1.3, Cipher TLS_AES_256_GCM_SHA384
Legacy:       TLS 1.0 rejected · TLS 1.1 rejected
```
Certificate chain, hostname match, protocol version and cipher are all current best practice.

## SEC-01 — No HTTP→HTTPS redirect and no HSTS
**Category:** Security / Transport · **Severity:** Medium
**URL:** `http://plugagent.brandlocus.xyz/`

**Observed:** A plaintext HTTP request is **not** upgraded. It is answered with a `307` whose `Location` is itself an `http://` URL, and the resulting page returns `200 OK` over plaintext with the real login document (40,819 bytes, `<title>Sign in · Plug Agent</title>`). Following the full chain never leaves HTTP:

```
$ curl -sL -o /dev/null -w "final=%{url_effective} scheme=%{scheme} redirects=%{num_redirects} code=%{http_code}" http://plugagent.brandlocus.xyz/
final=http://plugagent.brandlocus.xyz/login?callbackUrl=%2F  scheme=http  redirects=1  code=200

hops:  HTTP/1.1 307 Temporary Redirect
       location: /login?callbackUrl=%2F          <-- relative, stays on http
       HTTP/1.1 200 OK

protected path over http:
       GET http://plugagent.brandlocus.xyz/agents
       HTTP/1.1 307 -> location: /login?callbackUrl=%2Fagents     (still http)
```

No `Strict-Transport-Security` header is present on any response, so there is no browser-enforced upgrade and the domain is not eligible for HSTS preloading.

**Important nuance, so this is not overstated:** when I loaded `http://plugagent.brandlocus.xyz/` in **real Chrome**, it ended on `https://` with `isSecureContext: true`. That is Chrome's own automatic HTTPS-Upgrades feature, not the server. The protection is entirely client-side, and it does not apply to older browsers, non-browser HTTP clients, scripts, link checkers, or anything following an explicit `http://` bookmark or link — all of which receive the login page over cleartext, as the curl output above shows.

**Expected:** The edge returns `301` to the `https://` origin for all HTTP requests, and every HTTPS response carries `Strict-Transport-Security: max-age=31536000; includeSubDomains` (add `preload` once you are ready to commit).
**Suggested fix:** Enable Cloudflare's **Always Use HTTPS** and **HSTS** in SSL/TLS → Edge Certificates. One toggle each; no application change required.

## SEC-02 — No security response headers *(same root cause as BUG-001)*
**Category:** Security / Configuration · **Severity:** Medium

Checked across six endpoints — `/`, `/login`, `/signup`, `/forgot-password`, `/robots.txt`, `/api/auth/csrf`. **None** of the following appeared on **any** response:

```
Strict-Transport-Security   absent
Content-Security-Policy     absent
X-Frame-Options             absent
X-Content-Type-Options      absent
Referrer-Policy             absent
Permissions-Policy          absent
Cross-Origin-*-Policy       absent
```

Complete header set actually returned for `/login`:
```
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate
vary: RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Accept-Encoding
x-powered-by: Next.js
cf-cache-status: DYNAMIC
Server: cloudflare
```

Practical consequence given this app: with no `X-Frame-Options` or CSP `frame-ancestors`, the login page can be framed by any origin; with no `nosniff`, responses are open to MIME-type confusion; with no `Referrer-Policy`, full URLs leak to third parties on outbound navigation.

**Suggested fix:** Add them once in `next.config.ts` via `headers()`, or at the Cloudflare edge via a Transform Rule. Minimum viable set:
```
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Content-Security-Policy: frame-ancestors 'none'   (then tighten script-src incrementally)
```
Positive note: `Cache-Control: private, no-cache, no-store` is correctly set on authenticated documents, so pages are not stored by shared caches.

## SEC-03 — Framework disclosure *(same as BUG-005)*
**Severity:** Low — `x-powered-by: Next.js` on every app response. Fix with `poweredByHeader: false` in `next.config.ts`.

---

## 2. Cookie flags — Pass

All seven cookies set during a normal login. Every one is `HttpOnly`, `Secure`, `SameSite=Lax`, and correctly prefixed:

```
__Host-authjs.csrf-token            HttpOnly=true Secure=true SameSite=Lax  expires=session   len=131
__Secure-authjs.callback-url        HttpOnly=true Secure=true SameSite=Lax  expires=session   len=56
__Secure-authjs.state               HttpOnly=true Secure=true SameSite=Lax  expires=session   len=0
__Secure-authjs.pkce.code_verifier  HttpOnly=true Secure=true SameSite=Lax  expires=session   len=0
__Secure-authjs.nonce               HttpOnly=true Secure=true SameSite=Lax  expires=session   len=0
__Secure-authjs.session-token       HttpOnly=true Secure=true SameSite=Lax  expires=2026-11-23  len=3209 (JWT-shaped)
__Host-zitadel.useragent            HttpOnly=true Secure=true SameSite=Lax  expires=2027-11-16  len=188
   (domain=zitadel.brandlocus.xyz)
```

- Cookies missing `HttpOnly` or `Secure`: **none**
- Cookies with `SameSite=None`: **none**
- `document.cookie` read from JS on an authenticated page: **`""` (empty)** — confirms nothing session-related is reachable by scripts
- Session lifetime: 7 days, matching the `expires` in `/api/auth/session`
- The `__Host-` prefix on the CSRF token enforces host-only scope with `path=/` and no `Domain`, which is the strongest available binding

PKCE (`pkce.code_verifier`), `state` and `nonce` cookies indicate the OIDC flow uses PKCE with state and nonce validation. They read as empty post-login because they are cleared once the authorization code is exchanged — correct behaviour.

## 3. Sensitive data in page source — Pass

Scanned the full rendered source of the logged-out login page (51,925 bytes) and the authenticated home page (110,852 bytes) for JWTs, Bearer tokens, AWS keys, Google API keys, Slack/GitHub tokens, private-key blocks, secret-style assignments, DB connection strings, internal hostnames and email addresses.

```
Logged-out /login  : 1 match  -> "you@company.com"                  (placeholder text)
Authenticated /    : 1 match  -> "muhammadhussainzahid5@gmail.com"  (the signed-in user's own address)
Everything else    : no matches
```

No access token, ID token, refresh token or API key is embedded in the HTML or the RSC payload. The only email on the authenticated page is the account holder's own, displayed in the sidebar — expected.

**`/api/auth/session` was checked specifically for token leakage** (a common Auth.js misconfiguration) and is clean:
```
keys: user.name, user.email, user.id, user.initials, user.roles, user.org, user.verified, expires
contains access/id/refresh token or JWT?  no
{"user":{"name":"Hussain Zahid","email":"…","id":"399561304085364739","initials":"HZ","roles":[],
 "org":{"id":"392748710880149507","name":"Plug Agent","primaryDomain":"plug-agent.zitadel.brandlocus.xyz"},
 "verified":true},"expires":"2026-11-23T09:19:45.866Z"}
```

## 4. Client-side storage — Pass

```
localStorage    : {}                                                          (empty)
sessionStorage  : {"plugagent.notifications.clientId":"web:a48ff146-…"}        (random UUID, non-sensitive)
indexedDB       : []                                                           (no databases)
cacheStorage    : []                                                           (no caches)
serviceWorkers  : []                                                           (none registered)
document.cookie : ""                                                           (nothing JS-readable)
```

No credentials, tokens or personal data are persisted client-side. The single `sessionStorage` entry is a per-tab client identifier for the notifications stream and clears when the tab closes. (A `theme` key appears in `localStorage` only after the user toggles the theme — a UI preference, not sensitive.)

## 5. JavaScript bundles and source maps — Pass

Scanned all bundles served on the authenticated home page — **481 KB of JavaScript across 6 fetched bundles**, with 21 script URLs enumerated:

```
secret-pattern matches (JWT, AWS, Google API key, Slack/GitHub token, private key,
  secret assignment, DB URI, internal host):   none
sourceMappingURL comments in bundles:          none
.map files served:                             none
```

**Correction to an interim result:** an automated pass initially flagged `vce701823e78c4301a35b7e07294d87301792088814092.map` as an exposed source map. On inspection it is **not** one — it is Cloudflare's analytics beacon (`static.cloudflareinsights.com/beacon.min.js/…`), a third-party script not on your origin, and appending `.map` simply returns the same 31,853-byte JavaScript file with `content-type: text/javascript`, not JSON. **No source maps are exposed.**

## 6. Protected pages while logged out — Pass

All 18 known routes requested with no session cookie. Every authenticated route redirects to the login gate, and **no page rendered any private content** (checked for the account email, display name, agent names, workspace name and the personalised greeting):

```
route                        HTTP  landed on        gated  private data
/                            200   /login            yes    no
/workspaces                  200   /login            yes    no
/outcomes                    200   /login            yes    no
/spaces                      200   /login            yes    no
/library                     200   /login            yes    no
/chat                        200   /login            yes    no
/agents                      200   /login            yes    no
/agents/new                  200   /login            yes    no
/skills                      200   /login            yes    no
/jobs                        200   /login            yes    no
/routines                    200   /login            yes    no
/notifications               200   /login            yes    no
/tools                       200   /login            yes    no
/settings                    200   /login            yes    no
/settings/notifications      200   /login            yes    no
/settings/shared-links       200   /login            yes    no
/account/security            200   /login            yes    no
/logout/success              200   /logout/success   n/a    no      (public by design: "You are signed out")
```
Routes not gated: only `/logout/success`, which is intentionally public and contains nothing private.

Previously recorded under the same control (Area 7): all protected API endpoints return `401 {"detail":"Your session has ended. Sign in again."}` without a session, and a tampered `__Secure-authjs.session-token` is rejected and bounced to the login gate.

## 7. Common exposed files — Pass

```
/.env                     307  (redirected to login — not served)
/.git/config              307  (redirected to login — not served)
/package.json             307  (redirected to login — not served)
/next.config.js           307  (redirected to login — not served)
/server-status            307  (redirected to login — not served)
/.well-known/security.txt 404
```
No configuration, dependency manifest or VCS metadata is reachable. The catch-all auth redirect means even a mistakenly-deployed dotfile would not be served to an anonymous visitor.

### Observations
- **OBS-25 — `/robots.txt` returns `200` with a stray `Location:` header.** The response is a valid 2,676-byte `text/plain` body *and* carries `Location: /login?callbackUrl=%2Frobots.txt` with `Cf-Cache-Status: BYPASS`. Browsers ignore `Location` on a `200`, so there is no functional impact, but it suggests the auth middleware sets a redirect that a later rule overrides — worth a glance at the middleware matcher.
- **OBS-26 — Identity-provider internals are visible to the signed-in user.** `/api/auth/session` returns `org.primaryDomain: "plug-agent.zitadel.brandlocus.xyz"` and the numeric Zitadel org/user IDs. This requires authentication and is normal for an OIDC session object; noted only because it names internal infrastructure.
- **OBS-27 — Session tokens are JWT-shaped and 3,209 bytes.** Large but within limits. Since the cookie is `HttpOnly`+`Secure`, contents are not reachable by scripts; I did not decode it (that would exceed passive scope).

### Priority
1. **SEC-01** — turn on Always Use HTTPS + HSTS at Cloudflare (two toggles, removes the only transport gap).
2. **SEC-02** — add the five response headers; `frame-ancestors`/`X-Frame-Options` matters most since the login page is currently framable.
3. **SEC-03** — disable `x-powered-by`.

Everything else in this passive scope passed. Cookie handling, storage hygiene, source-code cleanliness and logged-out gating are all correctly implemented.
