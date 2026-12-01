> Stage 3 production status and PWA/Android changes are recorded in [RELEASE.md](RELEASE.md). The Stage 2 results below are historical; the owner subsequently confirmed Chrome Google sign-in, webcam and uploads.

# React Native Web — Stage 2

LeaseGuard reuses its existing React Native screens, navigation, theme, records and
hosted APIs. No redesign, new frontend framework, Vercel release, PWA or signed
APK distribution is included.

## Local commands

Use Node 22.12+ (Node 22 LTS in CI):

```sh
cd frontend
npm ci
npm run web                 # http://localhost:5173
npm run build:web           # frontend/dist
npm run preview:web         # http://localhost:4173
npm run typecheck:web
npx playwright install chromium firefox webkit
npm run test:web
```

Vite selects `.web.ts(x)` before shared code; Metro retains native modules.
Aliases cover React Native Web, the browser image picker and SVG assets. React DOM
matches React 19.2.3. Native React/RNFirebase versions and the gRPC security override
are retained. Existing mobile styles remain the foundation: browser content caps
at 960px, auth forms at 560px and the outer shell at 1200px, with existing cards,
scrolling and navigation. Keyboard focus indicators remain visible.

## Firebase and API security

**LeaseGuard Web** is registered in the existing `leaseguard-9141a` project.
`web/firebase.config.json` is public client configuration, not Admin credentials.
Optional build overrides are `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
`VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` and `VITE_API_BASE_URL`.
Set overrides in the shell or ignored `frontend/web/.env.local`.
The default API is https://leaseguard-api-dyrb.onrender.com/api.

The official Firebase JS SDK owns persistence and token refresh. App code never
copies long-lived tokens into local storage. Google uses the official popup flow;
cancellation, blocked popups and account-link conflicts have explicit handling.
Verification and password-reset links remain Firebase-hosted.

Every browser API/upload/private-photo request omits cookies and supplies the
current Firebase ID token. Django uses the existing Admin verifier with signature,
issuer, audience, expiry and revocation checks; verified email, the existing UID
mapping, active account, role, consent and resource ownership remain required.
New identities bootstrap/link through existing endpoints without a browser cookie
session. Only a verified, cookie-free bearer request satisfies CSRF processing.
Cookie clients retain CSRF; malformed tokens cannot fall back to cookie identity.
Logout clears SDK/local state rather than globally revoking other devices.

`WEB_ALLOWED_ORIGINS` is an exact allowlist: initially localhost/127.0.0.1 on ports
5173 and 4173. There is no wildcard, credentialed CORS or guessed Vercel domain.
Preflight allows only the listed methods, Authorization and Content-Type. Private
API responses are no-store. Images are fetched with bearer auth into temporary
component-owned Blob URLs, cleared on sign-out and revoked on cleanup. Tokens are
never placed in image URLs or Cloudinary public links.

## Camera, permitted files and shared drafts

The browser picker uses getUserMedia in HTTPS/localhost, prefers the rear camera,
provides live preview, capture, retake, confirmation, cancellation and explicit
permission/unavailable errors. Camera output respects stream orientation and is
bounded to 2560px on its longest side. Tracks stop after capture, cancellation,
page exit, or a late permission response after the dialog closes.

Maintenance/baseline uploads support validated JPEG/PNG files: maximum 8 MB and
20 megapixels, with preview and existing review/removal/retry controls. Server
image decoding remains authoritative. Transfer progress is separate from durable
storage confirmation. Guided browser workflows never expose file selection as a
camera fallback. Browser camera provenance is not guaranteed: virtual cameras,
modified clients and source labels cannot prove fresh capture. Human review stays
mandatory.

**Audit discrepancy:** the existing native guided screen offers gallery selection.
Native behavior is preserved during this port; the web policy is camera-only.
Resolving the native policy discrepancy requires a separate agreed native change.

All platforms use the existing server-side drafts, photo slots, revisions,
idempotency/retry identities, submission limits and locking/approval rules. There
is no browser-local draft database or new incompatible schema. A phone can save
photos to a draft, then a desktop can open the same authorized inspection to
resume it. Unsaved previews do not synchronize. Refresh after a conflict or
interrupted upload before retrying; the server rejects stale revisions and edits
to locked records.

React Navigation maps auth/role-specific screens and record IDs to URLs. Firebase
restoration precedes route initialization; role gates and backend authorization
protect deep links independently. Back/forward/refresh retain recognized routes.
Invitation entry still requires the private email code; no token is added to a
public URL. Existing prototype Settings features remain prototypes.

## CI and Vercel preparation

Web Checks runs web TypeScript, a production build and Chromium/Firefox/WebKit
regressions. The existing required **Test** aggregate validates Web Checks too.
Web-only files skip native builds; shared frontend/dependencies select web and both
native platforms. Backend/iOS/Android/docs retain relevant selections. Uncertainty
and manual full builds select everything. No branch protection change is needed.

Stage 3 Vercel settings: root `frontend`, preset Other, Node 22 LTS, build
`npm run build:web`, output `dist`. `frontend/vercel.json` prepares SPA rewrites,
static caching, CSP, camera permissions and popup-compatible security headers.
Establish the actual production hostname before adding it to Firebase authorized
domains and `WEB_ALLOWED_ORIGINS`. Review CSP against the deployed Google flow.
Do not route large uploads/AI calls through a new serverless proxy by default;
bearer requests avoid cross-site cookie and proxy duration/upload restrictions.
No production frontend deployment has been performed.

The owner already upgraded Render to 0.5 CPU / 512 MB (`0.5c-512mb`); the dashboard
and current [Blueprint reference](https://render.com/docs/blueprint-spec) confirm
that identifier. The original local plan edit was preserved and committed. Memory
remains 512 MB. Stage 1 provider evidence is reused rather than repeated.

## Verification

Baseline: 162 Jest tests in 13 suites passed. Final local verification:

| Check | Result |
| --- | --- |
| Backend, including eight browser-security cases and cross-device draft isolation | 196 passed, 46.423s |
| Existing native Jest suite | 162 passed in 13 suites, 6.374s |
| Browser regression suite | 31 passed, 43.5s; two intentional non-Chromium fake-camera skips |
| CI change-selection tests | Seven passed |
| Lint, native/web TypeScript, production build | Passed |
| Static production login, registration and refresh | Chromium, Firefox and WebKit passed without page errors |
| Dependency audit | Zero vulnerabilities |

Browser fixture tests intercept synthetic Firebase/API responses and are distinct
from actual hosted testing. Synthetic camera testing does not prove physical
camera compatibility. The production JavaScript bundle is approximately 921 KB
raw / 280 KB gzip; Vite reports its non-fatal 500 KB chunk-size warning.

Linux WebKit exposed an intermittent blank root caused by a dependency referencing
`global`. Vite now explicitly maps it to `globalThis`. Semantic navigation checks,
bounded expectations, failure diagnostics and strict page-error assertions cover
this failure. The fixed source passed [Web Checks and the required Test gate](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46634630623).
[Native compilation on the final shared dependency tree](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46582190582)
passed for iOS and Android. Later changes are web-only; their
[native aggregation run](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46634630622)
correctly passed with compilation skipped. Existing AI replay checks passed;
Stage 2 made no new AI provider calls.

Real Firebase email/password sign-in and the hosted API were exercised using
existing synthetic accounts: Chromium landlord and WebKit tenant both opened
existing inspection/baseline records, fetched protected images and restored their
route after refresh. Observed API calls used bearer authorization without cookies
(35 landlord and 22 tenant requests in the initial successful pass). Existing
reviewed AI results were read, not recomputed. An additional live pass created the synthetic property
`100 Web Synthetic Test Way / WEB-UI-1` through the landlord UI. The extra live
maintenance upload check did not complete because its expected response was not
observed before the test page closed; it is not counted as a pass. Multipart
upload, file preview and private-image rendering remain covered by automated tests. No repeated interactive authentication was
attempted to force those acceptance checks. Running native iOS and Android
screenshots also showed hosted tenant dashboards without native bridge errors.
Actual Safari automation became unavailable; Playwright WebKit is reported
separately from physical Safari testing.

Render deployed `f4652b6` successfully as `dep-dc7apl0jo6nc73f8jk2g`, with auto-deploy
set to **After CI Checks Pass**. The paid instance remained one 0.5 CPU / 512 MB
instance. Its mixed-traffic 12-hour chart showed roughly 150–250 MB memory and
brief CPU spikes around 0.2 CPU. These are approximate dashboard observations,
not a controlled peak-memory or capacity benchmark.

Remaining Stage 1 release work includes physical camera/signing, Android native
interactive Google, reset-link completion, broad email sending domains, scheduling,
shared Atlas allowlist coordination and representative load/memory measurements.


### Dependencies and source inventory

React Native Web 0.21.4 and React DOM 19.2.3 render shared screens. Firebase
12.17.0 matches the existing SDK tree and supplies the official browser auth
implementation. Vite 7.3.8 builds static output; vite-plugin-svgr preserves SVG
component imports; Playwright 1.65.1 supplies browser engines and regressions.
No new UI component framework or Python runtime dependency was added.

The final audit picked up the newly published Windows command-injection advisory
[GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) in
cross-spawn 7.0.6. A compatible lockfile-only update to 7.1.2 removed it; npm audit
now reports zero vulnerabilities. This tooling dependency is absent from the
browser bundle. The earlier gRPC security override is unchanged. The production
bundle also contained no RNFirebase, Google native sign-in, native image-picker
or TurboModule bridge markers. Private-credential/PEM scanning found no private credentials in repository/build
files. Public reset URLs are excluded from the private-credential classification.

| Area | Main additions/adaptations |
| --- | --- |
| Web entry/build | App.web.tsx, vite.config.ts, web/index.html, main.tsx, styles.css, tsconfig.web.json, package/lock files |
| Browser identity/transport | firebaseAuthService.web.ts, authService.web.ts, api.web.ts, web/firebase.ts and public firebase.config.json |
| Server bearer/CORS/reset | accounts/web_auth.py, accounts/views.py, backend/settings.py, backend/urls.py, accounts/test_web_auth.py |
| Camera/private media | web/imagePicker.ts, privatePhotoUpload.web.ts, inspectionService.web.ts, EvidenceImage.web.tsx, PrivateImage platform adapters, CameraFrame and maintenance image call sites |
| UI/routing | Shared theme widths, auth form bounds, web role routes/back stacks, existing logo/SVG imports; native guided policy preserved by platform adapter |
| Cross-device evidence | Existing revision/locking endpoints reused; new guided-inspection browser/browser/native isolation regression |
| CI and release preparation | Web Checks and required Test aggregate, CI selection regressions, browser tests, vercel.json, Render plan synchronization |

### Commits and release scope

Implementation commits: `ca7dd5f` Render configuration; `f0174bc` web frontend;
`1ec2219` bearer security; `10c3779` web CI; `8b1636e` media/reset/draft coverage;
`f4a20fe` cross-spawn security; `fc2865f` browser routing/CI reliability;
`f4652b6` browser global compatibility and diagnostics. The final report/test
commit adds strict page-error collection to every browser case.
All remain on feature/production-deployment. Main and the saved native-work stash
are preserved. Earlier failed/superseded CI attempts are not counted as passes.

Browser Google popup completion and actual physical phone cameras remain manual
acceptance items, not reasons to stop independent implementation. No repeated
interactive Google/email/reset attempts were made. Legacy reset requests can be
queued from an exact-origin, cookie-free browser endpoint; actual queued delivery
still depends on the separately proposed worker. No global CSRF exception was
introduced. Stage 3 must finish the real domain/CORS/CSP/Google acceptance and
physical browser camera checks before a public release. This stage delivers the
working implementation and local production build; it does not certify every
physical browser/OS combination or resolve unrelated Stage 1 operations.
