# Production release handoff

Stage 4: the approved live [data consolidation](Data-Preservation.md) completed
with 16 verified insertions, no existing hosted record changes, an unchanged
original database and zero repeat inserts/conflicts. [Firebase tenant invitations](Firebase-Invitations.md)
passed real delivery and verified tenant acceptance. Background scheduling and
maintenance notifications are implemented; deployment/CI evidence is recorded below.
Final merge and stable publication remain Stage 5 owner decisions.

## Public services and scope

- Web: **https://leaseguard-five.vercel.app** (Vercel Hobby, project `leaseguard`).
- API: **https://leaseguard-api-dyrb.onrender.com/api** (existing Render 0.5 CPU / 512 MB plan).
- Source: `feature/production-deployment`; main is unchanged. No stable release is published automatically.
- [Professor walkthrough](Professor-Demonstration.md). Earlier implementation evidence: [Stage 1](Deployment-Guide.md), [Stage 2](React-Native-Web.md).

Vercel uses root `frontend`, preset Other, Node 22, `npm ci`, `npm run build:web`,
output `dist`. Its initial import attempted main and failed because main does not
contain the web build. Production branch tracking was then set to the deployment
branch and the reviewed `00f2c77` deployment succeeded. The assigned hostname is
`leaseguard-five.vercel.app`, not the unavailable preferred hostname.

Firebase project `leaseguard-9141a` authorizes exactly that production hostname.
Render's `WEB_ALLOWED_ORIGINS` is exactly `https://leaseguard-five.vercel.app`;
local development origins are no longer allowed against the production backend.
Existing Firebase defaults and debug signing fingerprints were preserved. Browser
requests retain SDK-managed ID tokens, cookie-free bearer transport, resource
ownership checks and private/no-store images. Native cookie/CSRF handling remains.
No wildcard origins, replacement services, public photo URLs or verification
bypasses were introduced.

Vercel requires **Test** and **Mobile Build Status** before production promotion.
Those existing aggregates cover selected web/backend/evaluation and native checks;
skipped, unaffected component jobs are handled by the aggregates. Repository
branch protection is unchanged. Render retains **After CI Checks Pass**. The
existing integrations deploy changes; no conflicting frontend deploy workflow or
additional deployment credential was created.

After the owner approves and merges the final PR, explicitly change Vercel
Production Branch Tracking and Render branch (plus `render.yaml`) to `main`.
Do not change those ahead of the merge. Confirm required checks before promoting
the first main deployment. Keep preview protections on unrelated deployments.

## PWA and production compatibility

The manifest, 192/512px icons, separate maskable icon and iOS touch icon reuse the
existing LeaseGuard logo and colors. Standalone mode and a small installation
control are included. Safari instructions are supplied when no browser install
prompt is offered.

The generated service worker caches only a build-versioned allowlist of public
bundled assets, icons and the offline connection page. It never writes API/auth
responses, private images, user records or tokens to Cache Storage. Firebase's
normal SDK authentication persistence is separate from service-worker caching.
Online navigations use the network; failed offline navigations show a connection
message. This is **not offline inspection support**. Only server-saved progress
synchronizes across devices.

Service worker scripts are served no-store. New workers notify the user to save
their draft before activating/reloading; old public caches are removed on
activation. Online HTML is not cached by the worker, so an old worker does not
force an indefinitely stale application shell. PWA files and icons are excluded
from SPA rewrites. CSP, frame denial, nosniff, referrer policy and camera(self)
remain configured; popup-compatible COOP is retained.

A production-only upload incompatibility was found during acceptance: `fetch(data:)`
was blocked by CSP. Photo previews now decode directly into Blobs. The only new
connect-src scheme is `blob:` for component-owned local Blob URLs; data-network
fetching is not enabled. A browser regression applies the production connection
policy before testing multipart upload.

The shared photo-review modal now uses no slide animation on web. Measuring safe-area
insets during the offscreen slide left its scroll viewport at zero height; the
new browser test captures a synthetic photo, opens review in the viewport and
saves it. Native slide animation and the existing visual design are preserved.

Mixed iPhone Safari selection now decodes files sequentially and releases decoded
image memory between files. JPEG/PNG MIME types are normalized only after checking
the file's byte signature, accommodating empty/nonstandard types from mobile photo
export. Other formats (including HEIC/HEIF), oversized and undecodable files still
fail validation with a specific filename/reason; no image limits are weakened.
Mixed JPEG/PNG selection and interrupted-upload/retry tests passed in all three
browser engines. Physical retesting remains necessary for the owner's files.

Native guided inspections are now camera-only, matching web. Maintenance and
baseline galleries remain available. Existing five-to-twenty-photo constraints,
room coverage, revisions, locking and server image validation remain unchanged.
Client source labels and browser/virtual cameras do not prove fresh capture;
human review remains mandatory. No application redesign or new UI library was added.

## Signed Android APK

The release preserves `com.leaseguard.app`, uses version `1.0.0` / code 1, the
existing hosted API and existing Firebase Android app. It is non-debuggable and
contains armeabi-v7a, arm64-v8a, x86 and x86_64 libraries (minimum API 24).
Launcher branding now uses the existing LeaseGuard logo and name.

A dedicated RSA-3072 signing key was generated because only a debug key existed.
Local key/config files are under ignored `secrets/android-release`, with directory
mode 0700 and files 0600. They are never included in APKs or repository artifacts.
Four dedicated repository Actions secrets contain the key, alias and passwords.
The CLI credential is held in the macOS keyring; no GitHub token is committed.

Public certificate fingerprints registered with Firebase:

- SHA-1: `AF:D0:5E:67:49:4B:8F:62:B0:68:10:50:09:56:9E:74:D2:5E:BE:C9`
- SHA-256: `70:31:55:9E:E9:2E:D1:73:5E:9B:14:80:21:75:00:83:E7:6E:10:70:62:5D:BA:74:BF:7D:C6:53:51:20:66:2D`

The updated public `google-services.json` includes release and debug OAuth clients.
Local output is ignored `dist-release/LeaseGuard-v1.0.0-android.apk`, accompanied
by a SHA-256 file. A separately installed release emulator preserves the existing
debug emulator/data. Installation, cold launch, real Firebase sign-in and the
hosted tenant dashboard were verified. No physical Android installation or
release Google popup is claimed.

`.github/workflows/android-release.yml` is an explicitly triggered/reusable workflow and
builds a signed universal APK regardless of changed paths. It fails closed unless
both existing push workflows passed for the exact source SHA, checks the expected
signing certificate/package/debug flag, uploads APK + checksum for 30 days, and
removes runner key material. Before merge, dispatch the existing **Mobile Builds** workflow with `release_apk=true`:
GitHub does not directly dispatch a new workflow until it exists on the default
branch. This entry point calls the same signed build and does not rely on path
selection. Release runs have separate concurrency so ordinary pushes do not cancel them.
The separate **Publish Approved Release** workflow additionally requires `main`,
a successful signed-artifact run on the exact source commit and the owner's
`APPROVED_AFTER_MERGE` acknowledgement. Only its publication job has contents-write
permission; publication has not been invoked.
Actions artifact downloads require GitHub sign-in; an approved public GitHub Release
will provide the professor with a direct APK download later.

**Backup/recovery:** the owner must copy both private signing files into an encrypted
password-manager attachment or encrypted offline backup kept separately from this
Mac. GitHub secret values cannot be downloaded as a recovery mechanism. Restore
that same key and alias for future updates; do not regenerate or rotate it casually.
Check the restored certificate against the public SHA-256 above before building.
A separate external backup destination was not supplied, so off-machine backup
remains an owner action.

## Verification and remaining operational limits

- Backend regression: 196 passed in hosted CI; existing frontend: 162 passed.
- Browser regression: 32 passed in the complete local run, plus three newly added
  multi-photo/retry cases passed across Chromium, Firefox and WebKit; four
  intentional non-Chromium synthetic-camera skips. Final CI runs all 35 cases.
- New production PWA/cache/offline checks: two passed (Chromium and WebKit).
  Actual public-host checks passed in both engines too. Firefox public manifest/
  cache setup completed, but its offline-navigation assertion timed out; that
  offline path is not counted as verified.
- Production-CSP upload regression: passed in Chromium, Firefox and WebKit locally.
- CI selection/release gates: nine tests passed locally; workflow lint passed.
- AI replay evaluation passed without provider requests; live acceptance is recorded separately.
- Dependency audit: zero vulnerabilities; gRPC and cross-spawn fixes preserved.
- Production web build succeeds; approximately 923 KB JS / 281 KB gzip, with the
  existing non-fatal chunk-size warning.

Browser Google sign-in, desktop uploads and webcam access were personally verified
by the owner on localhost at the end of Stage 2. The owner subsequently confirmed production Google sign-in, camera capture and
single-photo upload on a physical phone browser (iPhone Safari). They
reported missing review controls after selecting multiple photos. The web modal
fix and new three-engine review/failure/retry tests address that workflow; the
owner also confirmed phone camera access, uploads, saved drafts and home-screen installation. Per-photo review controls still need explicit physical confirmation. Automated camera streams are synthetic,
not evidence of physical iPhone/Android camera operation.

Atlas still uses `leaseguard_render`, restricted to `readWrite` on
`leaseguard_deployment`; a live connection-status check confirmed the role scope.
The shared broad Atlas network allowlist was not removed or changed.

The Resend sending setup remains restricted to its test sender/account owner.
No owned verified domain was established or purchased. Existing normal-role,
verified synthetic test accounts and associated records are reused for the
professor; Stage 3 does not alter verification flags or weaken authorization.
The authenticated Resend Domains dashboard was checked and showed **No domains yet**.
New invitations now use Firebase email-link delivery within Spark quotas; real new-tenant acceptance passed in Stage 3B. Legacy Resend recovery delivery remains restricted.

The commands `process_guided_inspections`, `send_password_resets --once`, and
`cleanup_inspection_media --dry-run` were reviewed. Stage 4 implements supervised, durable, bounded scheduling on the existing Render instance; see the current deployment status in DEPLOYMENT.md. No credentials are copied to an external scheduler, and no additional web process is created. No paid worker/cron was purchased, no unauthenticated scheduling
endpoint was exposed and no destructive photo cleanup was executed. Firebase's
own reset delivery remains separate from the legacy Django reset queue.

Vercel Hobby adds no subscription; the existing Render paid compute plan is retained.
No domain purchase, billing upgrade, Apple enrollment or stable publication occurred.

## Stage 3B release evidence

Firebase invitation delivery and real tenant acceptance are verified; see
[FIREBASE_INVITATIONS.md](Firebase-Invitations.md). Original-data consolidation
is validated on isolated copies, with 16 insertions and zero conflicts in the
live preview; the owner subsequently approved the refreshed paused-state digest and the 16-insert live consolidation completed; the original database and existing hosted records were verified preserved.

The updated signed APK is available from [Actions run 46719978742](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46719978742),
artifact `LeaseGuard-v1.0.0-android` (GitHub sign-in required, 30-day retention).
SHA-256: `3f4e98af5c26fccfe5b1ac4cd7a2616345570346db4cba14adaa0c89414c7185`.
Its signature and four supported ABIs were verified; this exact APK launched and
restored the tenant dashboard on an Android emulator. Physical Android installation
is not claimed. Later Stage 3B changes affect the backend and migration tooling
only. Final stable publication remains unapproved.

## Stage 4 verification and operations

- Live consolidation: 16 inserts, zero conflicts; original and existing hosted BSON
  documents preserved exactly; UID/role/assignment/password checks passed; hosted
  writes and health restored. The unusable unmapped legacy account is preserved
  without inventing credentials or email-only linking.
- Full local backend regression: 240 passed at maintenance-alert completion; eight
  affected scheduler/due-reminder tests passed after the final worker optimization.
- Native JavaScript: 163 passed; browser: 50 passed / four intentional skips;
  production PWA checks: two passed; CI-selection/release tests: nine passed;
  AI golden replay: 21 synthetic cases passed without provider requests.
- Native/web TypeScript, ESLint, production web build and local iOS Simulator
  compilation passed. Hardware acceptance is reported separately from these checks.
- Fresh npm auditing discovered websocket/minifier advisories. Compatible patches
  (ws 6.2.7/7.5.14, websocket-driver 0.8.3, terser 5.51.4) restored zero findings.
  Pinned Python dependency audit found no known vulnerabilities. Existing gRPC and
  cross-spawn fixes remain. Tracked credential-pattern scanning found zero hits.
- Eight bounded production health/readiness requests at concurrency two all returned
  200 (0.070–0.340 seconds). This is a small connectivity sample, not load-test proof.
  Render's pre-worker chart showed roughly 180–200 MB / 512 MB; a local empty
  guided job used roughly 97 MB maximum RSS. No uncontrolled uploads/AI load ran.
- Production nested routes, manifest and service-worker assets returned correct
  content types. Callback no-store/no-referrer and service-worker no-store headers
  were verified. Existing private-media/PWA authorization tests remain in regression.
- New maintenance-submission alerts have normal recipient/property authorization,
  unique event keys, scheduled recovery and links to the saved request. Due-inspection
  reminders also deduplicate. No new visual design was introduced.

### Backups and remaining owner actions

Keep the same Android signing key. Copy `secrets/android-release/leaseguard-release.jks`
and its private `signing.json` into an owner-controlled encrypted vault/offline
backup separate from this Mac; never attach either to a public release or PR.
GitHub secrets cannot be recovered as a backup. Verify the restored certificate
against the public fingerprint before a future build. This external backup requires
an owner-chosen destination and has not been claimed complete.

Private BSON backups/plans are under ignored `secrets/data-preservation/`, with
0700 directories/0600 files and checksummed manifests. Transfer them only to an
encrypted owner-controlled backup, retaining access restrictions. Restore first to
a new isolated database and verify BSON/index fingerprints; never overwrite newer
live data or delete originals as a casual rollback.

Render's current outbound candidates were rechecked in its authenticated dashboard:
`74.220.49.0/24` and `74.220.57.0/24` (regional shared ranges). The broad existing
Atlas allowlist remains unchanged. Safe restriction also needs approved teammate/
integration egress or VPN addresses and a coordinated change window; these were not
provided, so no shared access was removed. Production uses the previously verified
restricted `leaseguard_render` account; its credential/configuration was not changed.
Legacy Resend reset delivery remains limited without an owned verified sending domain;
normal Firebase invitations are independent and remain quota-limited. No domain,
extra worker, subscription or compute upgrade was purchased.

### Project board review

[LeaseGuard board](https://github.com/users/jaskaranbhogal/projects/1) has 38 Done
items and five In progress items. No issue was falsely closed or moved to Done:

| Issue | Evidence and remaining acceptance |
|---|---|
| #16 Maintenance notification | Implemented/tested in `f83042e`, PR #75; deployment acceptance tracked with final rollout. |
| #53 Event notifications | Persisted guided/AI alerts, due reminders and maintenance recovery implemented; in-app scope only, no email/push claim. Final operational review remains. |
| #54 Production database/deployment | Website/backend, signed artifact and approved live consolidation implemented; final deployment/backup/network handoff remains reviewable in PR #75. |
| #50 End-to-end workflows | Automated cross-role lifecycles and hosted evidence exist; physical Android and explicit per-photo review acceptance remain. |
| #55 Security/release testing | Compatible security patches, authorization regression and signing checks implemented; final CI, device acceptance and Stage 5 approval remain. |

Updated clients opt into maintenance notification links with
`include_maintenance=1`. Older native APKs retain the inspection-only notification
protocol, preventing an unsupported maintenance alert from opening an invalid
inspection link. The same recipient/property checks protect both protocols.
