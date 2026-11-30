# Stage 1 deployment and verification

Stage 1 prepares the existing native apps and Django backend for Render. It does
not add React Native Web, Vercel, PWA support, release signing, or a final release.
**Django is live at https://leaseguard-api-dyrb.onrender.com.** Public liveness
and MongoDB readiness returned HTTP 200 with `{"status":"ok"}`. Synthetic hosted
provider workflows passed. Full Stage 1 acceptance remains incomplete because
native device workflows and email/Google UI flows have not all been verified.

## Repository and preserved work

PR [#74](https://github.com/jaskaranbhogal/LeaseGuard/pull/74) was confirmed merged
on November 30, 2026 at 06:37:08 UTC before branching. The deployment branch is
`feature/production-deployment`, based on merged main commit
`1daf9d08f5dd9955868bab0b2bf4e56b5042b650`. Local main was fast-forwarded to that
existing GitHub commit; implementation changes belong only to the feature branch.
No PR was merged by this implementation and remote main was not changed.

Pre-existing iOS signing/project changes, the local API URL override and `tmp/`
were preserved with `git stash push --include-untracked`, named
`Preserve local native configuration before Stage 1 deployment`. They have not
been reapplied over the integrated Firebase project. Inspect `git stash list` and
`git stash show` before restoring selected work; do not blindly pop the old iOS
project or replace the merged Firebase bundle identifiers.

Implementation commits:

| Commit | Change |
| --- | --- |
| `0e89097` | Secure Django hosting, health probes and locked Render migrations |
| `6327b22` | Conditional backend/native CI and strict status aggregation |
| `be1ff7e` | Native API selection and hosted request timeouts |
| `7ad7467` | Bounded Firebase clock drift and safe auth diagnostics |
| `6e2f242` | Provider connection limits and Django-compatible private key provisioning |
| `a82fde4` | Exact native API origins for HTTPS CSRF and comparison timeouts |
| `8b0d7d8` | Initial Stage 1 deployment and CI documentation |
| `0ab52d2` | Private Firebase JSON import preserving local ADC credentials |
| `a934f58` | Verified Render URL for native release builds |
| `c6c2e24` | Live deployment, integration and native verification report |

Documentation commits and final push verification are listed in the handoff
report and `git log 1daf9d0..feature/production-deployment`.

Files added/modified (41 paths including this guide):

| Area | Files |
| --- | --- |
| Root | `.env.example`, `.gitignore`, `requirements.txt`, `render.yaml`, `gunicorn.conf.py` |
| Django configuration / tests | `backend/settings.py`, `backend/urls.py`, `backend/health.py`, `backend/logging.py`, `backend/tests.py` |
| Authentication / migrations | `accounts/views.py`, `accounts/tests.py`, `accounts/firebase_auth.py`, `accounts/test_firebase.py`, `accounts/management/commands/deploy_migrate.py` |
| Image processing / storage | `inspections/services.py`, `inspections/storage.py` |
| Deployment / CI scripts | `scripts/render-build.sh`, `scripts/render-start.sh`, `scripts/ci_changes.py`, `scripts/ci_status.py`, `scripts/tests/test_ci.py` |
| Workflows | `.github/workflows/ci.yml`, `.github/workflows/mobile-build.yml`, `.github/actionlint.yaml` |
| Native API configuration | `frontend/.gitignore`, `frontend/metro.config.js`, `frontend/package.json`, `frontend/scripts/configure-api.cjs`, `frontend/src/services/api.config.json`, `frontend/src/services/api.ts`, `frontend/src/services/privatePhotoUpload.ts`, `frontend/src/services/inspectionService.ts` |
| Frontend regression tests | `frontend/__tests__/apiBaseUrl.test.ts`, `frontend/__tests__/authService.test.ts`, `frontend/__tests__/firebaseSession.test.ts`, `frontend/__tests__/maintenanceService.test.ts` |
| Documentation | `README.md`, `docs/FIREBASE_AUTH.md`, `docs/SPRINT2_CICD.md`, `docs/DEPLOYMENT.md` |

## Architecture and audit

- Native React Native 0.87.1 / React 19.2.3 applications use Firebase Authentication
  in the existing `leaseguard-9141a` project and exchange verified tokens for Django
  cookie sessions. Both native Firebase client files match that project.
- Django 5.2.19, Django MongoDB Backend 5.2.4, DRF 3.18.2 and PyMongo 4.19.0 retain
  the existing MongoDB models and MongoDB-specific migrations. Firebase Admin is
  pinned to 7.1.0. No existing pinned backend dependencies were upgraded.
- Gunicorn 27.0.1 serves `backend.wsgi:application`; WhiteNoise 6.12.0 serves
  collected admin/password-reset static assets. Python 3.12.16 matches local
  validation. The existing Gemini, Cloudinary and Pillow versions are preserved.
- MongoDB Atlas stores application data. Cloudinary stores authenticated private
  photos; MongoDB holds owner-scoped references. No permanent evidence is stored
  on Render disk. Temporary Django upload files close at request completion.
- Gemini retains the existing versioned prompts, schema, budgets and manual-review
  safeguards. Its one-shot provider timeout remains 20 seconds. Two server request
  threads share a lock that serializes large Pillow image decoding to limit memory.
- Inspection, guided inspection, baseline, property/unit, invitation, tenant,
  landlord and maintenance logic remain in their existing apps. No UI redesign or
  stack replacement is included. Existing account linking is preserved.
- There was no existing Docker or Render deployment configuration. Existing native
  workflows ran both platforms unconditionally; redundant dependency jobs and a
  serial backend/frontend test chain repeated installation on isolated runners.
- Confirmed blockers: empty release API URL, no WSGI/static hosting dependencies,
  missing HTTPS/host configuration, legacy Firebase-linked password-login bypass,
  no health probe or deployment migration serialization, initially missing local Admin
  credential (subsequently supplied), broad existing Atlas credential, stale local CocoaPods and absent
  Android SDK. These are distinguished from application test regressions below.

## Render configuration

Use the root [render.yaml](../render.yaml), with no root-directory override:

| Setting | Value |
| --- | --- |
| Repository | `jaskaranbhogal/LeaseGuard` |
| Branch | `feature/production-deployment` |
| Name / service ID | `leaseguard-api` / `srv-dc6qovvavr4c739iq2l0` |
| Runtime / region / instance | Python / Virginia / Free / one instance |
| Build | `bash scripts/render-build.sh` |
| Start | `bash scripts/render-start.sh` |
| WSGI | `gunicorn backend.wsgi:application --config gunicorn.conf.py` |
| Health | `/api/health/` |
| Readiness | `/api/ready/` (MongoDB ping only; sanitized 503 on failure) |
| Auto deploy | After CI Checks Pass (`autoDeployTrigger: checksPass`) |

Gunicorn binds to `0.0.0.0:$PORT`, uses one process and two threads, a 120-second
worker timeout, explicit MongoDB connect/selection/socket limits and a 10-second
Firebase Admin HTTP timeout, bounded request headers and periodic worker recycling. Private
paths, query strings, client IPs and bodies are omitted from access logs. Large
Pillow conversions run one at a time. These settings need a live memory/load check
on the Free instance; compile success and unit tests do not prove its capacity.

Render terminates TLS. Django trusts its `X-Forwarded-Proto` only when the Render
environment flag is present. Production disables DEBUG and direct legacy password
login/registration; requires a strong secret and explicit allowed hosts; enables
HTTPS redirects, HSTS, secure cookies, same-site cookies, clickjacking protection
and safe JSON errors. Health is exempt from redirects for internal probes. Render
supplies `RENDER_EXTERNAL_HOSTNAME`, which becomes an exact allowed host. Set exact
custom hosts explicitly if needed. Native clients need no CORS middleware. Do not
add wildcard hosts or origins, disable CSRF, or weaken image authorization.

The build installs pinned dependencies, runs deployment checks with warnings fatal,
and collects static assets. It does not contact or migrate the database. Startup
runs the locked migration procedure before creating Gunicorn workers.

### Secure environment and secret files

GitHub Secrets do not populate Render. Configure these directly in the service:

| Name | Configuration |
| --- | --- |
| `DJANGO_DEBUG` | `false` |
| `DJANGO_SECRET_KEY` | Private random key of at least 50 characters, supplied securely; keep stable across deploys |
| `DJANGO_ALLOWED_HOSTS` | Optional exact custom hosts; Render's assigned hostname is included automatically |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Optional exact HTTPS origins; same-origin native API use needs no extra origin |
| `MONGODB_URI` | Existing Atlas cluster URI with a dedicated deployment database user's credential |
| `MONGODB_DB_NAME` | `leaseguard_deployment` |
| `DEPLOYMENT_DATABASE_ACK` | The same isolated database name |
| `FIREBASE_PROJECT_ID` | `leaseguard-9141a` |
| `FIREBASE_ADMIN_SECRET_JSON` | Existing project service-account JSON, imported privately; project ID must match |
| `GOOGLE_APPLICATION_CREDENTIALS` | Alternative credential-file path for local or secret-file deployments; do not set alongside JSON |
| `CLOUDINARY_URL` | Existing private server-side Cloudinary URL |
| `GEMINI_API_KEY` | Existing Gemini key |
| `GEMINI_MODEL` | Existing configured model; default `gemini-3.5-flash-lite` |
| `PASSWORD_RESET_BASE_URL` | Actual assigned HTTPS service origin, without `/api` |
| `EMAIL_BACKEND` | `django.core.mail.backends.dummy.EmailBackend` until supported delivery is configured |
| `PYTHON_VERSION` | `3.12.16` |

Render's `generateValue` produces a 44-character base64-encoded 256-bit value,
which fails Django's minimum-length deployment check. This Blueprint therefore
requires a supplied key rather than weakening that check. A private 512-bit key
was supplied privately to Render and never printed or committed. Keep the existing
`DJANGO_SECRET_KEY` stable. If preparing another initial
service, generate a key into a private file using `secrets.token_urlsafe(64)`
without printing it. Never regenerate an existing service's key casually.

For the Render environment-import workflow, configure the existing Firebase Admin
JSON in `FIREBASE_ADMIN_SECRET_JSON`. The server checks the credential project ID
before initialization, and the setting name is redacted by Django diagnostic
filters. As an alternative, Render **Environment → Secret Files** can hold
`firebase-admin.json` with `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-admin.json`.
Use one credential method, not both. Never paste it into chat, source, build args,
logs, GitHub artifacts or frontend configuration. The user supplied an existing project-matching `firebase-admin.json` in Downloads
during implementation. Its path is configured only in the ignored local `.env`,
and its local permissions are owner-only. Admin authentication was verified.
This credential was imported privately into Render; hosted token exchange passed.
Review its service-account scope during normal credential stewardship. Do not create a replacement project,
issue unnecessary keys or rotate shared keys. No service-account key was created
by this implementation.

### Atlas setup and migrations

The existing free `LeaseGuardCluster` is reused. The original local credential has
global database privileges and was used only for a read-only connectivity check.
Render uses the dedicated user `leaseguard_render`, created by the user and
restricted to this cluster with only `readWrite` on `leaseguard_deployment`.
That namespace was empty before deployment. No team database was migrated or reset.

1. In Atlas **Database Access**, prepare a dedicated database user with
   `readWrite` on `leaseguard_deployment`, without roles on team databases. Restrict
   that user to the existing cluster where supported. Configure its URI in Render.
2. Render's observed Virginia outbound ranges are `74.220.49.0/24` and
   `74.220.57.0/24`; recheck the service before any network change. Atlas already
   had `0.0.0.0/0` plus a personal/automatic IP entry. This implementation did not
   add or remove entries. **Network access remains broad** despite scoped database
   credentials. Coordinate every developer/integration IP before replacing the
   wildcard with approved ranges; do not disrupt the shared cluster.
3. A database is created lazily by its first successful writes. No replacement
   Atlas cluster or paid Render database is needed. Verify the chosen namespace
   is dedicated to this deployment before the first start.
4. `python manage.py deploy_migrate` refuses a database whose name does not start
   with `leaseguard_deployment` or does not equal `DEPLOYMENT_DATABASE_ACK`.
   It atomically inserts a unique `django-migrate` lock document in
   `leaseguard_deployment_locks`, runs migrations, checks for unapplied migrations,
   and releases only its own lock on success. No TTL can expire a live migration.
5. A parallel startup fails closed if a lock is held. A failed/interrupted migration
   deliberately leaves the lock. Stop competing starts, inspect migration history
   and partially applied schema/indexes, and repair or complete the migration
   before an operator clears that exact stale lock. Never clear an active lock,
   flush a database, fake migrations blindly, or reset existing team data.
6. Inspect `python manage.py showmigrations --plan` and `migrate --check` against
   the deployment namespace. Django migrations create the existing relational-model
   indexes; raw storage code creates its existing owner/usage indexes lazily. Verify
   actual indexes in Atlas after startup. Live verification found all 13 migrations
   applied, no missing migrations, the startup lock released and index metadata on
   27 collections initially. Raw media indexes remain lazy; live workflow testing
   subsequently exercised those storage paths.

This startup procedure works without a paid pre-deploy command. It was exercised
twice successfully against a separate local deployment smoke database. Automated
tests always use a loopback MongoDB replica set and `test_leaseguard_ci`; existing
settings reject remote Atlas URIs for `manage.py test`. Do not run tests with the
deployment URI or override this guard.

### Live deployment evidence

GitHub reauthentication and private environment import were completed with the
user. The Free Virginia service was created from `0ab52d2`. Render automatically
deployed `a934f5874a0e0441920c2b6a04c164669f3d02ef` after the relevant checks passed;
the dashboard showed **Live**, deployment `dep-dc6r2s942hec73do65t0`, duration 1m36s.
The release API URL is `https://leaseguard-api-dyrb.onrender.com/api`.

**Auto-Deploy → After CI Checks Pass** and the feature branch were verified.
The GitHub Deploy job is a policy marker; it does not invoke a main deployment
hook or expose Render credentials to pull-request code. On partial runs that
marker can skip because of skipped dependencies; the always-running Test and
Mobile Build Status gates still validate expected results.

`PASSWORD_RESET_BASE_URL=https://leaseguard-api-dyrb.onrender.com` was submitted
through Save, rebuild, and deploy. The browser permission gate later declined
dashboard access, so that final environment save/redeploy could not be observed.
An operator should verify that one public setting in Environment. Public health,
readiness and synthetic API persistence checks passed afterward. This does not
imply email delivery is configured.

| Live service evidence | Current result |
| --- | --- |
| Actual Render HTTPS URL | https://leaseguard-api-dyrb.onrender.com |
| Public health URL / response | https://leaseguard-api-dyrb.onrender.com/api/health/ — HTTP 200, `{"status":"ok"}` |
| MongoDB readiness | `/api/ready/` — HTTP 200, `{"status":"ok"}` |
| Logs, DEBUG, source | Startup/migrations observed; generic JSON 404, DEBUG false; live source `a934f58` observed in dashboard |
| Database migrations / indexes | Scoped connection verified; 13 migrations, lock released, 27 indexed collections initially inspected |
| Hosted Firebase / Cloudinary / Gemini | Real synthetic auth/session exchange, private photo upload/retrieval and one completed AI comparison passed |
| Persistence across redeploy | Property, baseline images, reviewed inspection, resolved maintenance and notifications retrieved again |

## Native local and hosted configuration

The committed `api.config.json` holds public API URLs only. Release builds select
`productionBaseUrl` and refuse missing or non-HTTPS server configuration when
sending requests. Development automatically discovers the Metro host for physical
devices, uses iOS loopback, or uses Android emulator `10.0.2.2` for host loopback.
No developer-specific LAN address is committed by this implementation.

From `frontend/`:

```sh
# Default local backend; removes only the ignored public API override.
npm run api:local

# Hosted backend testing with the committed actual Render URL.
npm run api:hosted

# Temporary local or hosted override, without modifying tracked source.
LEASEGUARD_API_URL=https://leaseguard-api-dyrb.onrender.com/api npm run api:configure

# Restart Metro after changing environments.
npm start -- --reset-cache
```

`api.config.local.json` is gitignored. Metro resolves it in development; the helper
preserves the committed production URL so a local development override does not
change release targeting. Do not edit the local file's production URL or keep an
outdated override during release bundling. URL validation rejects embedded user
credentials, query strings and fragments. Backend `.env` is never bundled into JS.
Ordinary API and multipart upload timeouts allow 120 seconds for free-tier wakeup
and bounded provider work; requests and paid comparisons are not auto-retried.
The current ignored development override selects the hosted API. Run `api:local`
and restart Metro to return to local Django. Automatic host discovery avoids a
committed office/home IP address.

Native JSON, comparison-upload and photo-upload transports send the API's exact
origin as `Origin`, alongside cookies and the CSRF token. Native HTTP stacks do
not supply browser Origin/Referer headers automatically; Django's secure-request
CSRF check would otherwise reject legitimate HTTPS POSTs. Regression tests prove
that missing/hostile origins are rejected and a matching origin reaches token
verification. No server CSRF exception or wildcard trust was added.

Native sessions still use cookies and CSRF; Firebase renewal, account linking,
email verification, logout and role handling retain their existing contracts.
Hosted Django direct password registration/login is disabled. Linked accounts
cannot use the legacy password route even in development. Explicit account linking
still verifies both the Firebase token and the existing password.

Build iOS with the existing Ruby/Gemfile and Podfile.lock, then Xcode workspace and
scheme `frontend`; simulator compilation uses `CODE_SIGNING_ALLOWED=NO`. Android
requires an SDK with platform `android-37.0`, build tools `37.0.0`, NDK
`27.1.12297006` and the workflow's Java 17. Register each Android signing SHA in
the existing Firebase Android client before testing Google sign-in. No release
signing or APK distribution is added in this stage. Local tooling was Node
22.20.0, Python 3.12.16 and Xcode 27.0. Homebrew Ruby 3.3.14 restored the existing
CocoaPods 1.17.0 installation; the repository's Ruby 3.3.12/Gemfile and Podfile.lock
remain unchanged. CI uses its pinned Ruby setup. Java 25 exists locally, while the
Android workflow uses Java 17; missing local SDK prevented local Android validation.

## CI selection and required checks

The previous pipeline installed both dependency sets in a separate runner, then
installed them again in checks/test jobs, serialized backend and frontend tests,
and ran both native builds on every qualifying PR/main push.

The new Setup job checks out full history, runs `scripts/ci_changes.py`, and tests
selection/status logic. Backend tests and production checks run in **Django
Checks**; frontend TypeScript, lint and Jest run in **React Native Checks**. They
run independently. **Eval** runs synthetic backend golden cases. **Dependencies**
retains its old name as a lightweight compatibility marker; no install-only runner
is used. Each relevant runner installs once with existing pip/npm download caches.
Gradle caching and Ruby/Bundler caching remain enabled. Pods use the frozen lockfile;
no credentials or secret files are cached. Native jobs compile without booting a
simulator. Superseded runs cancel and all jobs have bounded timeouts.

| Changed category | Backend tests / deploy checks | Frontend tests / lint / TS | Eval | iOS compile | Android compile |
| --- | --- | --- | --- | --- | --- |
| Backend only, requirements, Render config | Run | Skip | Run | Skip | Skip |
| Shared React Native, entry/assets/config | Skip | Run | Skip | Run | Run |
| iOS native / Gemfile / Podfile | Skip | Run | Skip | Run | Skip |
| Android native / Gradle | Skip | Run | Skip | Skip | Run |
| Frontend dependency / lockfile | Skip | Run | Skip | Run | Run |
| Documentation only | Skip | Skip | Skip | Skip | Skip |
| CI workflows / detector / unknown root config | Run | Run | Run | Run | Run |
| Manual dispatch / missing comparison | Run | Run | Run | Run | Run |
| Future `frontend/web/**` only | Skip | Reserved for Stage 2 | Skip | Skip | Skip |

Setup, dependency marker and status gates complete even on documentation changes.
The native workflow runs on PRs to main, main/feature-branch pushes, merge queues
and manual dispatch. The general workflow runs on all pushes, PRs to main, merge
queues and manual dispatch. Manual dispatch always forces all checks regardless
of paths; `full_build` is a descriptive explicit input, not a way to bypass tests.
To run all tests and native builds manually, dispatch **both LeaseGuard CI/CD and
Mobile Builds** on `feature/production-deployment` in GitHub Actions.

For PRs, the diff uses the merge base of PR base/head SHAs. Pushes compare event
`before` to `after`, covering every pushed commit. Merge queues compare their event
base/head. A NUL-separated `git diff --no-renames` includes both sides of renames
and deletions. First pushes, missing commits, failed Git operations and unknown
events conservatively select everything. No third-party path filter or privileged
`pull_request_target` workflow is required. New unclassified root paths run all
checks. Web paths have a reserved output; there is no Stage 2 web implementation.

The inspected active [Protect main ruleset](https://github.com/jaskaranbhogal/LeaseGuard/settings/rules/24912861)
requires **React Native Checks**, **Django Checks**, **Test**, and **Eval**, plus an
up-to-date branch and pull-request rules. These required names remain unchanged;
the ruleset was not edited. Conditional jobs may intentionally report skipped,
which GitHub accepts, while the always-running **Test** job checks actual selection
against every dependent result. **Mobile Build Status** similarly checks both
native jobs. A required job that fails, cancels, disappears or unexpectedly skips
fails its aggregate. A detection job failure also fails the gate.

Native checks are not currently in the main ruleset. Adding **Mobile Build Status**
as an additional required check is recommended after a successful run, subject to
owner approval; do not remove any existing checks. Render's After CI Checks Pass
must wait for both workflows, not only the Deploy policy marker. Future release
builds must be explicit Stage 3 jobs independent of changed-file detection.

Local CI validation covers every table category and real temporary Git histories
for multiple commits, PRs, merge queues, cross-platform renames and deletions.
It also verifies missing history/manual full runs and failure/cancellation gates.
No application files were changed merely to trigger builds. Hosted execution and
measured timing evidence follows; no performance saving is claimed from local
selection alone.

Hosted execution provides these measured results:

| Source / selection | General workflow | Native workflow | Measured work |
| --- | --- | --- | --- |
| `be1ff7e`, combined implementation | [46461415640](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46461415640), success | [46461415131](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46461415131), superseded | Setup 5 s, Dependencies 4 s, Django 96 s, RN 41 s, Eval 29 s, Test 12 s; Android 453 s; earlier iOS canceled when superseded |
| `8b0d7d8`, accumulated combined changes | [46464052518](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46464052518), success | [46464052981](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46464052981), success | Android 411 s, iOS 757 s; both native builds and status gate passed |
| `0ab52d2`, backend only | [46468723175](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46468723175), success | [46468723235](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46468723235), success | Django 82 s, Eval 28 s, Test 6 s; RN, iOS and Android intentionally skipped; native detection 6 s/status 5 s |
| `a934f58`, shared native API configuration | [46469749211](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46469749211), success | [46469749158](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46469749158), success | RN 44 s, Test 6 s; Django/Eval intentionally skipped; Android 427 s, iOS 1020 s, native status 9 s |
| `c6c2e24`, documentation only | [46512752958](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46512752958), success | [46512752897](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46512752897), success | Django, RN, Eval, iOS and Android intentionally skipped; Setup, Dependencies, Test, native detection and Mobile Build Status passed |

These are measured job durations of the optimized pipeline, not an apples-to-apples
speedup against the old workflow. Backend-only changes avoided both native jobs;
shared frontend changes selected both. The eight requested change categories,
including manual full-build selection, were tested locally. No manual hosted
workflow dispatch or artificial iOS/Android-only application change was needed.
The final documentation-only push is checked again at handoff.

## Verification record — November 30, 2026

| Check | Actual result |
| --- | --- |
| Baseline backend after restoring dependencies | 168 passed, 0 failed, 56.865 s |
| Baseline frontend after restoring dependencies | 13 suites / 159 tests passed, 0 failed, 8.650 s |
| Initial stale local environment | Firebase npm modules missing; 13 Jest suites could not start and TS imports failed; restored with npm ci |
| Baseline local backend availability | Docker initially stopped; isolated container created on loopback port 27018, not Atlas |
| Backend regression suite | Final full suite: 184 passed, 0 failed, 49.169 s; includes provider timeouts, auth fixes and native HTTPS CSRF |
| Frontend regression suite | 13 suites / 162 tests passed, 0 failed, 4.139 s; lint and TypeScript passed |
| Deployment configuration | actionlint passed both optimized workflows; Render official JSON schema, shell syntax, production security check and static collection passed |
| Native environment switching | Real helper/Metro checks passed for hosted/local selection, preserved release URL and rejection of credentials/query/invalid paths; actual hosted release URL committed |
| CI selection / status tests | 7 unittest methods passed, including table-driven category subcases and real Git histories |
| AI replay evaluation | 21 cases passed, hallucination rate 0, consistency 1.0, expected match 1.0; zero provider calls |
| Django production check | No issues with warnings fatal |
| Production static collection | Passed |
| Repeatable migration smoke | Two successful runs on local leaseguard_deployment_smoke; lock-conflict/failure ownership tests pass |
| Gunicorn local production smoke | Health 200, readiness 200, secure CSRF cookie/HSTS verified, anonymous session 401 |
| Atlas | Scoped deployment user connected successfully; only readWrite on leaseguard_deployment; pre-existing network wildcard remains |
| Firebase | Existing project/providers confirmed; supplied Admin credential verified; real synthetic token exchanged for secure Django session (201), role selection/restoration/logout passed locally and on hosted API for both roles; real verification-email/Google UI untested |
| Cloudinary live local smoke | Two tiny synthetic authenticated images uploaded/retrieved, cross-user lookup refused; references retained in local leaseguard_stage1_smoke for normal retention cleanup |
| Gemini live local smoke | One successful synthetic image comparison, valid structured output, manual review required |
| Android local | Build attempted; failed because SDK location is absent. No Android Studio/SDK was found in standard locations; hosted Android compilation passed at a934f58 (427 s), but Android runtime untested |
| iOS local | Locked Firebase pods restored; Xcode 27 arm64 simulator compile succeeded with signing disabled; debug app installed/launched on booted iPhone 18 Pro / iOS 27.0 and login screen rendered in Device Hub; native login/session workflows and physical camera unverified |
| Physical devices / two-client deployment synchronization | Physical workflows untested; independent hosted API clients verified shared state |
| Render public URL and hosted integrations | Health/readiness 200; all 10 synthetic live workflow groups passed and existing evidence retrieved again after redeploy |
| Credential hygiene | Exact private credential / PEM scan of all 326 tracked files returned zero matches; local environment and supplied Admin JSON are owner-readable only |

Live production checks also verified secure CSRF cookies, HSTS and nosniff,
anonymous session HTTP 401, sanitized JSON 404, disabled direct legacy password
login HTTP 403, invalid Firebase token HTTP 401 and hostile-Origin HTTP 403.
DEBUG was false; CSRF, private storage authorization and human-review requirements
remained active. No production secret was added to GitHub Actions or mobile code.

Backend regression coverage includes Firebase token failures/revocation, CSRF,
legacy linking and roles; landlord/tenant permissions and cross-property isolation;
baseline locking, guided inspection and maintenance flows; invalid/oversized images;
provider failure fallbacks and human decisions. These automated cases do not prove
live Google Sign-In, native session restoration or physical camera behavior.
Camera-only restrictions and existing photo minimum/maximum rules are unchanged.

Live Firebase verification initially exposed a two-second issuer/local clock
difference. A bounded five-second allowance uses the Admin SDK's
[documented clock-skew parameter](https://firebase.google.com/docs/reference/admin/python/firebase_admin.auth#verify_id_token);
signature, issuer, audience, expiry and revocation checks remain mandatory. The
synthetic account was Admin-marked email-verified; this does not test actual email
verification delivery. Synthetic Firebase accounts are retained for follow-up;
the original identifier is recorded locally in `/private/tmp/leaseguard-firebase-smoke-summary.json`
without a password or token. Private follow-up fixture state is owner-readable
only and is never committed. No real tenant account was used for authentication.

The existing npm audit reports six high-severity package findings along the
Firebase JavaScript/Firestore → `@grpc/grpc-js` dependency chain. Its suggested
automatic fix downgrades React Native Firebase across major versions; no forced
upgrade/downgrade was applied. Review the advisories and compatible upstream fix
before final release. `pip check` reports no broken installed requirements. CocoaPods also warns that
Firebase Apple SDK CocoaPods publishing is deprecated; the existing pinned pods
installed and built successfully. Review a future supported migration separately
instead of changing the existing native dependency architecture during Stage 1.

### Live workflow verification and remaining native acceptance

The opt-in live check used only two synthetic Firebase users, a synthetic property
and tiny generated JPEGs. It passed all ten groups:

1. Real Firebase password sign-in, verified ID-token exchange, role authorization,
   secure cookies and Django session restoration for landlord and tenant.
2. Durable housing consent and rejection of the opposite role's endpoints.
3. Property/unit persistence and synchronization between independent cookie clients.
4. Tenant association and single-use invitation acceptance/replay rejection.
5. Five-photo private baseline upload, approval, locking and authorized tenant retrieval.
6. Guided assignment, invalid-image rejection, incomplete-submit rejection and five-photo submission.
7. One live Gemini comparison with structured completed output; finalization rejected
   before a human decision, then persisted after a synthetic dismissal decision.
8. Maintenance minimum-photo enforcement, landlord draft privacy, five-photo submission
   and landlord transitions through review/in-progress/resolved.
9. Persisted in-app notifications for both roles.
10. CSRF-protected logout followed by session HTTP 401.

The invitation check **simulated delivery**: SMTP was unavailable, so a scoped
fixture replaced only that own pending synthetic invitation's token hash, then
called the real acceptance API and verified single-use behavior. This did not
verify an email was sent. Synthetic accounts were Admin-marked email-verified;
real verification-email delivery was not tested. Synthetic data/media remain under
the existing retention policy. A repeat after redeployment retrieved existing
property, private images, reviewed inspection, resolved maintenance and notifications
without creating another AI comparison or uploading another photo set.

The locally built debug app launched on iPhone 18 Pro / iOS 27.0 in **Xcode 27
Device Hub** (the installed Xcode exposes simulators there). The existing login UI
rendered and accepted the synthetic email through accessibility. Secure-field
clipboard input did not populate the password, so native login was not completed;
this is an input-automation limit, not evidence that authentication failed.
No local Django server was used; Metro selected the ignored hosted API override.

On both native platforms still verify registration, actual email verification,
email/password and Google UI login, Firebase reset delivery, explicit legacy
linking, role selection, relaunch/session renewal/logout, dashboards, invitations,
photo capture, inspection/maintenance submissions and notifications. Use physical
hardware for camera-only flows; do not enable gallery selection to bypass simulator
camera limits. Android local runtime requires installing the missing SDK, then an
emulator or device. A hosted compile does not prove these functional paths.

## Free-tier limits, operations and rollback

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes, can take
about a minute to wake, has ephemeral disk, limited memory and no production uptime
guarantee. Free instances block SMTP ports 25, 465 and 587. Firebase's own password
reset uses Firebase delivery and remains independent of Django SMTP. Legacy Django
reset and invitation email need a supported HTTPS email provider/backend and, for
reset, a queue processor. They currently report unavailable/no delivery safely;
the dummy backend must not be described as successful delivery. Do not buy an email
plan or claim SMTP works. `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`,
`EMAIL_HOST_PASSWORD`, TLS/SSL flags and `DEFAULT_FROM_EMAIL` remain supported for
other environments, but do not overcome Render Free port restrictions.

Existing commands `process_guided_inspections`, `cleanup_inspection_media` and
`send_password_resets` require deliberate operational scheduling. No always-on
worker or paid cron resource is provisioned. In-app immediate notifications retain
their existing behavior; scheduled recurrence/reconciliation and retention cleanup
need an operator or separately approved secure scheduler. Free-tier cold starts,
memory and provider latency need a hosted load test; if limits block required
functionality, propose a paid worker/instance or reviewed background processing
for approval rather than upgrading automatically.

Troubleshoot missing credential names without printing values. A liveness 200 with
readiness 503 points to Atlas network/permissions; invalid-host 400 points to exact
host configuration; CSRF 403 requires a fresh cookie/token pair on the actual API
origin; Firebase exchange failures require the correct project and Admin secret;
photo/AI failures retain manual-review behavior. Production logs intentionally omit
free-form provider errors and private request details. Inspect service health,
status codes and sanitized exception types instead of enabling DEBUG in production.

For rollback, select a known-good previous feature-branch deploy in Render, retain
the same environment secrets, and verify health, readiness, auth and a private image
after rollback. Free allows only its limited recent deploy history. Stop automatic
deploys during incident recovery if needed. Application rollback does not undo
database migrations: inspect compatibility and use forward repair rather than
destructively reversing migrations or restoring over team data. A Git revert on
this feature branch is the repeatable code rollback; never force-push or merge main
as a shortcut. See [Render deploy behavior](https://render.com/docs/deploys).

## Stage 1 completion and Stage 2 prerequisites

Stage 1 acceptance is **not fully satisfied**. The public backend, isolated
namespace, migration/index inspection, hosted provider paths, committed native URL,
both hosted native compiles, conditional CI and automated regressions are verified.
Real native login/capture/session workflows, Android runtime and physical devices
remain unverified. Email invitation/reset delivery needs a supported provider and
processor; Firebase email/Google UI flows need actual end-to-end testing.

Remaining operator actions:

- Verify `PASSWORD_RESET_BASE_URL` in Render Environment; its save was submitted,
  but dashboard permission was later declined. Keep Free, the feature branch and
  After CI Checks Pass selected. No payment or main deployment is authorized.
- Coordinate the shared Atlas allowlist before replacing existing `0.0.0.0/0`
  with approved developer/integration addresses plus current Render ranges.
- Complete the native acceptance flows above, including cameras and two devices.
  Preserve Android signing SHA registration in the existing Firebase project.
- Configure a reviewed HTTPS email backend and reset processor if delivery is
  required; schedule existing inspection/retention commands securely.
- Review the six existing npm high-severity findings and Firebase CocoaPods
  deprecation before release. Do not force a major dependency downgrade.
- Optionally approve adding Mobile Build Status to required checks; existing
  branch protection was retained and does not currently require that native gate.

The comprehensive report is this guide: it records implementation, PR/base,
41 changed paths, commits, deployment URL/health, integration and native results,
counts, security, CI behavior/timings, required-check handling and remaining work.
All implementation and report changes through `c6c2e24` were pushed to
`feature/production-deployment`; the final documentation commit and push/status
are reported in the handoff. Remote main was not modified. Preserved local work
remains in the named stash.

Stage 2 requires a reviewed browser-auth design. Vercel and Render default domains
are different sites, so browsers can block third-party session cookies despite
`SameSite=None; Secure`. Prefer evaluating Firebase bearer tokens verified on every
web API request, or a carefully designed same-origin Vercel API proxy preserving
secure session/CSRF behavior. Both require explicit origin, authorization and
logout testing. Do not enable permissive CORS or register a Firebase web app yet.
Resolve the Stage 1 device/delivery/network gates and dependency findings before beginning
React Native Web. Keep all stages on this feature branch until an approved final PR.
