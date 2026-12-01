> Current public website and final release status: [RELEASE.md](RELEASE.md). Historical Stage 1 restrictions below do not override later Stage 2/3 implementation.

# Stage 1 deployment and verification

> Stage 2 adds the [React Native Web application](WEB.md). The owner upgraded the
> existing Render service to 0.5 CPU / 512 MB (`0.5c-512mb`). Free-tier observations
> below are historical Stage 1 measurements.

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
| `527b3d7` | Documentation-only CI and initial security evidence |
| `d3eb332` | Patched transitive gRPC and atomic counter insertion race |
| `ed1864e` | Bounded HTTPS email backend with safe provider errors |
| `998ae14` | Xcode own-app keychain entitlements for native Firebase |

Documentation commits and final push verification are listed in the handoff
report and `git log 1daf9d0..feature/production-deployment`.

Files added/modified (48 paths including this guide):

| Area | Files |
| --- | --- |
| Root | `.env.example`, `.gitignore`, `requirements.txt`, `render.yaml`, `gunicorn.conf.py` |
| Django configuration / tests | `backend/settings.py`, `backend/urls.py`, `backend/health.py`, `backend/logging.py`, `backend/tests.py` |
| Authentication / migrations / HTTPS email | `accounts/views.py`, `accounts/tests.py`, `accounts/firebase_auth.py`, `accounts/test_firebase.py`, `accounts/email_backend.py`, `accounts/test_email_backend.py`, `accounts/management/commands/deploy_migrate.py` |
| Image processing / storage | `inspections/services.py`, `inspections/storage.py` |
| Housing and rate limits | `maintenance/housing.py`, `maintenance/limits.py` |
| iOS own-app secure storage | `frontend/ios/frontend.xcodeproj/project.pbxproj`, `frontend/ios/frontend/frontend.entitlements` |
| Deployment / CI scripts | `scripts/render-build.sh`, `scripts/render-start.sh`, `scripts/ci_changes.py`, `scripts/ci_status.py`, `scripts/tests/test_ci.py` |
| Workflows | `.github/workflows/ci.yml`, `.github/workflows/mobile-build.yml`, `.github/actionlint.yaml` |
| Native API configuration | `frontend/.gitignore`, `frontend/metro.config.js`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/scripts/configure-api.cjs`, `frontend/src/services/api.config.json`, `frontend/src/services/api.ts`, `frontend/src/services/privatePhotoUpload.ts`, `frontend/src/services/inspectionService.ts` |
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
| `EMAIL_BACKEND` | `accounts.email_backend.ResendEmailBackend` on the current service; dummy remains the safe unconfigured option |
| `RESEND_API_KEY` | Private send-only key; backend only |
| `DEFAULT_FROM_EMAIL` | `LeaseGuard <onboarding@resend.dev>` for the authorized owner-only test sender |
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

### Live deployment evidence (initial rollout; continuation below supersedes pending items)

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
the original rollout did not edit the ruleset. With subsequent owner approval,
**Mobile Build Status** is now also required, with GitHub Actions as its source.
The public API readback exactly matched the original configuration plus this
one check: review rules, up-to-date requirement, targeting, enforcement and
bypass actors were unchanged. Conditional jobs may intentionally report skipped,
which GitHub accepts, while the always-running **Test** job checks actual selection
against every dependent result. **Mobile Build Status** similarly checks both
native jobs. A required job that fails, cancels, disappears or unexpectedly skips
fails its aggregate. A detection job failure also fails the gate.

The owner approved and completed GitHub access confirmation for the additional
native gate. The saved Protect main ruleset now requires all five checks.
Render's After CI Checks Pass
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

## Initial verification record — November 30, 2026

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

The initial npm audit reported six high-severity package findings along the
Firebase JavaScript/Firestore → `@grpc/grpc-js` dependency chain. Its suggested
automatic fix downgrades React Native Firebase across major versions; no forced
upgrade/downgrade was applied. These were subsequently resolved by the compatible same-major override described
in the continuation record below. `pip check` reports no broken installed requirements. CocoaPods also warns that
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

## Continuation verification — November 30, 2026

The core rollout above is historical. The following checks and fixes were completed
when resuming Stage 1 against the actual hosted service. This remains Stage 1 only.

### Issues resolved

- **Native iOS Firebase keychain failure:** both the fixture account and the user's
  own attempted sign-in returned `auth/keychain-error` before Django. Xcode did not
  embed an application keychain entitlement in the simulator build. The app now
  supplies `$(AppIdentifierPrefix)$(CFBundleIdentifier)` as its own keychain group
  through `CODE_SIGN_ENTITLEMENTS` in Debug and Release. Xcode's simulated xcent
  was checked: its only group equals its generated application identifier. No team,
  certificate, fixed personal identifier or replacement Firebase client was committed.
  Native Firebase sign-in and the normal CSRF-protected hosted session exchange
  then succeeded. The original UI is preserved.
- **Concurrent request false rejection:** the full backend suite reproduced an
  invitation concurrency failure (200/429 instead of 200/409). Two first requests
  could race to insert one MongoDB usage bucket; the losing upsert was treated as
  quota exhaustion. It now retries a non-upserting atomic increment against the
  same maximum predicate. A full counter still rejects and cannot be reset.
- **Six npm high findings:** these were production-transitive dependencies in
  `npm ls --omit=dev`, not merely developer tooling: RN Firebase → Firebase JS →
  Firestore → `@grpc/grpc-js` 1.9.16. A package-specific npm override pins 1.13.6, retaining
  Firebase 26.2.0 and all direct versions. This is within gRPC major 1 but exceeds
  Firestore's narrow `~1.9.0` declaration, so the override is explicit and must be
  reviewed when upgrading Firestore. gRPC and Firestore module loading passed;
  npm ci and npm audit report **zero vulnerabilities**. The underlying high
  advisory concerns gRPC server certificate authorization through getAuthContext;
  LeaseGuard contains no such server or Firestore integration. The installed
  vulnerable dependency was still patched rather than dismissed as unreachable.
  See the [upstream advisory](https://github.com/grpc/grpc-node/security/advisories/GHSA-m9gg-hp2v-232j).
- **Android local availability:** installed Java 17.0.21.1, Android command-line
  tools, API `android-37.0`, build tools 37.0.0, NDK 27.1.12297006, CMake 3.22.1,
  emulator and Google APIs ARM64 image. The user reviewed/accepted SDK licenses.
  The all-ABI debug build passed in 9m14s (289 executed tasks). A dedicated
  `LeaseGuardStage1` emulator boots and runs the application. Metro uses adb reverse
  and emulator-only `debug_http_host=localhost:8081`; RN 0.87's Change Bundle Location
  setter is memory-only and had reverted on restart. Nearby-device permission was
  declined. No office/home IP or SDK path was committed.
- **HTTPS email:** added an optional Resend Django backend using the existing
  pinned requests package, fixed HTTPS endpoint, 10-second timeout, no redirects,
  private To/Cc/Bcc envelopes, per-message idempotency key and sanitized failures.
  No automatic transport retry is made. The user created a free account and a
  send-only API key; it was imported privately into Render and removed from the
  clipboard. The backend remains usable with the previous SMTP configuration too.

### Latest measured results

| Check | Verified result |
| --- | --- |
| Backend after counter fix | 184 passed, 0 failed, 44.736 s |
| Backend including HTTPS email tests | 187 passed, 0 failed, 151.364 s while native builds/emulators were active |
| HTTPS email targeted validation after final response checks | 3 passed, 0 failed, 0.002 s |
| Frontend after gRPC patch | 13 suites / 162 tests passed, 0 failed, 4.157 s; TypeScript and lint passed |
| AI replay | 21 passed; hallucination 0, consistency 1, expected match 1; no provider calls |
| iOS native integration | Verified synthetic landlord signed in through the native SDK and existing hosted session code; role landlord / email verified |
| iOS XCUITest navigation / relaunch | 1 scenario passed in 15.330 s: hosted properties, History/Settings navigation, app termination/relaunch and restored landlord session |
| iOS XCUITest evidence / review | 1 scenario passed in 22.413 s: hosted reviewed inspection, current private photo element, persisted dismissed pair decision, navigation and relaunch |
| iOS XCUITest property/unit forms | 1 scenario passed in 45.737 s: required-field rejection, native creation of a synthetic property and unit, and hosted persistence |
| Android native integration | Verified synthetic tenant signed in through native SDK and existing hosted session code; role tenant / email verified |
| Android accessibility navigation | Four checks passed: five-photo approved baseline, notifications screen, reviewed inspection, shared maintenance history |
| Android restart | Firebase/hosted tenant session restored; five private baseline photos still available after process restart |
| Android UI logout | Settings Log out returned to Welcome back; native check confirmed Firebase signed out and hosted session absent; subsequent tenant reauthentication passed |
| Android access isolation | Native request for an unrelated unit returned 404, matching the endpoint's deliberate concealment of inaccessible units |
| Owner iOS authentication | User confirmed signing in with their own account and verifying their email; password and verification link remained private |
| Firebase reset request | Existing Android native SDK accepted one reset request to the authorized address; user confirmed inbox receipt; reset link/password-change completion remains untested |
| Actual email and acceptance | Hosted invitation reached the authorized inbox. User completed acceptance in the iOS app; the real tenant dashboard opened for the synthetic unit |
| iOS interactive Google sign-in | User completed the native Google sheet and returned to the invitation flow; native SDK readback confirmed signed in, email verified, with google.com and password providers linked; no tokens/credentials were read |
| Hosted twenty-photo batch | 20 ready photos submitted; photo 21 rejected; landlord retrieved first/last private image; two simultaneous role clients read synchronized state; 16.436 s total; no Gemini calls |
| Hosted pixel boundary | 20 MP synthetic photo accepted in 3.828 s; >20 MP rejected; <5-photo submit rejected; health remained 200; no Gemini calls |
| Local image memory probe | Standalone macOS process peak 386.8 MiB, including Django imports and fixture generation; 20 MP normalization 0.156 s; this is not a Render RSS measurement |
| Small public API concurrency probe | Initial health request 41.296 s; following 12 requests with at most four concurrent clients: median 0.1195 s, maximum 2.058 s; expected 200/401 statuses |

The first request delay is consistent with free-instance wakeup, but it was not a
controlled fifteen-minute-idle experiment and is not reported as a proven cold-start
benchmark. Small warm probes and tiny JPEG batches are not a sustained load test.
Render's dashboard exposes a 512 MB / 0.15 CPU limit but requires paid compute for
measured CPU/RSS graphs. No paid upgrade or measurement workaround was attempted.
A limited capstone demonstration is supported by these synthetic checks; warm the
service before presenting, serialize comparisons and retain manual review. Capacity
for many users or worst-case concurrent large images is not established.

### Email configuration and remaining delivery scope

`PASSWORD_RESET_BASE_URL` was finally read back from Render and verified as
`https://leaseguard-api-dyrb.onrender.com`. The HTTPS backend code `ed1864e` was
observed Live before activation. Environment-update deployment
`dep-dc6v4vc0916s738ki56g` succeeded. Configure only server-side:

```dotenv
EMAIL_BACKEND=accounts.email_backend.ResendEmailBackend
RESEND_API_KEY=<private send-only key; never commit>
DEFAULT_FROM_EMAIL=LeaseGuard <onboarding@resend.dev>
PASSWORD_RESET_BASE_URL=https://leaseguard-api-dyrb.onrender.com
```

Resend's free plan currently has a 100/day limit and its default test domain sends
only to the account owner's address. [Pricing](https://resend.com/pricing) and
[test-domain restriction](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain).
The user-confirmed hosted invitation is real delivery, superseding the earlier
simulated invitation fixture. Sending invitations to other recipients requires
an existing owned domain with verified DNS and a sender on that domain. No domain,
paid subscription or plan upgrade was purchased. General notification preferences
remain the existing UI preview; this email change enables invitation and legacy
reset transport, not new notification campaigns or push delivery.

Firebase verification/reset emails remain Firebase-managed. The user confirmed
actual verification and sign-in with their own account after the keychain fix.
One reset request through the existing Android native service was accepted;
the user confirmed its inbox receipt. Reset link/password-change completion
remains untested. Android interactive Google sign-in
and a full legacy queued-reset delivery still require separate end-to-end checks;
the invitation receipt does not prove those paths.

### Continuation hosted CI

| Source | General CI | Mobile CI |
| --- | --- | --- |
| `d3eb332` dependency/counter fix | [46519784324](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46519784324), success | Android passed; iOS attempts were superseded/cancelled by subsequent pushes; aggregate correctly failed |
| `ed1864e` backend email | [46522075061](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46522075061), success | [46522075206](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46522075206), success; native jobs correctly skipped |
| `998ae14` iOS keychain fix | [46525756168](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46525756168), success | [46525756127](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46525756127), iOS and aggregate passed; Android correctly skipped |

The successful local all-ABI Android build includes the dependency patch. The
successful latest iOS CI includes the keychain fix. A cancelled superseded run
is not counted as a successful native build. The `32b1ecf` documentation-only push passed both
[general CI](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46574584269)
and [native aggregation](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/46574584188);
all costly jobs correctly skipped. Render deployment `dep-dc74kh8ae00c73anqdfg`
was observed Live on `32b1ecf`, with migrations verified. A final hosted rerun passed all ten existing
workflow groups, reusing the saved Gemini result instead of making a new
comparison. A scan of all 329 tracked files found zero exact private-provider
credential or private-key matches (public native Firebase configuration excluded).
No main merge was performed.

### Background operations and shared network approval

No paid worker, cron resource or unauthenticated job endpoint was created.
`process_guided_inspections` reconciles idempotent in-app notifications and recurring
assignments without Gemini. `cleanup_inspection_media` defaults to dry-run and
requires explicit --execute for deletion; it enforces retention/holds.
`send_password_resets --once` is a bounded queue batch, with at most three delivery
attempts and a one-hour queue retention. Independent workers can currently contend
for queued mail, so do not run concurrent queue processors.

Recommended reliable scheduling is an existing trusted always-on runner with fixed
egress, a private deployment-only environment, an atomic durable MongoDB job lock
(owner token; no unsafe expiring lease), bounded commands and sanitized alerts.
Run reconciliation periodically and reset --once every minute. Run media cleanup
in dry-run first; activate --execute only after reviewing the candidate retention
scope and granting explicit operator approval. Use a single job coordinator and
release only its own lock after success; investigate a crashed job before clearing
its lock. Never expose a public job URL or reuse an Admin account for the scheduler.
A sleeping Mac or best-effort free scheduled runner cannot guarantee prompt mail.
If no trusted always-on runner is available, an approved paid worker/cron is the
reliable option; none was purchased or provisioned. Scheduler activation remains open.

Atlas's pre-existing `0.0.0.0/0` must not be removed until every teammate and
integration supplies its required egress. The intended replacement is the union
of approved developer static/VPN addresses, current Render ranges
`74.220.49.0/24` and `74.220.57.0/24`, plus any approved fixed-egress scheduler.
Dynamic residential addresses need a coordinated update process or fixed VPN;
shared regional Render ranges are not per-service isolation. The deployed
`leaseguard_render` user is limited to readWrite on leaseguard_deployment; the
scoped credential was verified earlier and was not replaced with the broad team
credential. No Atlas network entry was changed. The separately approved branch-protection
addition is recorded above.

### Native test boundaries

Only synthetic properties/photos were used. iOS runs as the landlord and Android
as the assigned tenant against the same hosted data. Approved baseline images
were visually verified on Android, and the iOS reviewed inspection displayed the
persisted human dismissal. App restart persistence was checked on both.

Early XCUITest login attempts failed from dropped input characters and the keychain
error; a long-press attempt crashed the iOS 27 accessibility runner. Diagnostics
contained a truncated synthetic credential fragment and were sanitized; subsequent
checks avoid typing credentials into XCTest logs. Private fixture credentials are
read by a local native integration helper and passed directly to the app's existing
Firebase/session functions; only stage/status/role are returned. This is native SDK
integration coverage, distinct from a successful automated password-field UI test.
The final read-only XCUITest scenarios passed. No auth validation, CSRF, camera-only
rule, image threshold, AI prompt or human decision safeguard was disabled.

The Android APK's SHA-1 and SHA-256 exactly match the existing Firebase console
certificates; no registration or native identifier changes were required. Physical
camera/device validation, Android interactive Google sign-in and reset-link
completion remain separate. iOS interactive Google sign-in and real invitation
acceptance are now verified.
The paired iPhone was detected. After explicit owner approval, a Debug build
with development provisioning/device registration enabled failed: Apple reports
`org.reactjs.native.example.frontend` is unavailable to the existing team, so no
matching development profile could be created. This blocks physical installation
under the unchanged identifier. No bundle-ID change, paid enrollment or release
signing was performed. A team that owns this identifier or a separately approved
identifier/Firebase configuration plan is needed before hardware camera tests.
Prototype-only settings controls, help/theme availability and notification
preference persistence were not silently converted into completed features.

## Free-tier limits, operations and rollback

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes, can take
about a minute to wake, has ephemeral disk, limited memory and no production uptime
guarantee. Free instances block SMTP ports 25, 465 and 587. Firebase's own password
reset uses Firebase delivery and remains independent of Django SMTP. Legacy Django
reset and invitation email need a supported HTTPS email provider/backend and, for
reset, a queue processor. The initial dummy backend reported unavailable/no delivery safely; the current
HTTPS transport delivers to the authorized owner inbox, while the queued legacy
reset worker still needs deliberate processing. The dummy backend must never be
described as successful delivery. Do not buy an email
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

Stage 1 acceptance is **not fully satisfied**. The deployed backend, scoped
namespace, migration/index inspection, hosted provider paths, native sessions on
both platforms, restart persistence, private image rendering, representative UI
workflows, actual invitation receipt, dependency security fixes and conditional
CI are verified. The owner also confirmed email/password sign-in and actual
Firebase email verification. iOS interactive Google sign-in and actual emailed
invitation acceptance subsequently reached the tenant dashboard. Android Google
sign-in and reset-link completion,
physical camera validation, reliable background scheduling and coordinated shared
network tightening remain separate gates. The continuation record distinguishes
native integration calls, accessibility tests, builds and physical-device tests.

Remaining operator actions:

- Complete Android interactive Google and Firebase reset-link/password-change checks with
  the authorized test account; keep passwords and action links out of chat/logs.
- Complete camera-only guided capture on physical hardware after valid existing
  device signing is available. Simulator camera limitations were not bypassed.
- Verify an owned sending domain before inviting addresses beyond the Resend
  account owner. No subscription/domain purchase or DNS change was made.
- Approve a trusted always-on, fixed-egress scheduler and durable job locking
  before enabling recurring processing; the current proposal is not an active cron.
- Supply teammate/integration egress addresses and approve replacement of Atlas's
  existing 0.0.0.0/0. No shared connection was removed during testing.
- Mobile Build Status is now required in Protect main; no further operator
  action is needed for this approved protection change.

The complete change inventory is above, and current commits/push/CI evidence is
recorded at handoff. All changes remain on feature/production-deployment. Main is
unchanged by this implementation; the named stash preserves earlier local work.

Stage 2 requires a reviewed browser-auth design. Vercel and Render default domains
are different sites, so browsers can block third-party session cookies despite
`SameSite=None; Secure`. Prefer evaluating Firebase bearer tokens verified on every
web API request, or a carefully designed same-origin Vercel API proxy preserving
secure session/CSRF behavior. Both require explicit origin, authorization and
logout testing. Do not enable permissive CORS or register a Firebase web app yet.
Resolve the Stage 1 device/delivery/network gates and dependency findings before beginning
React Native Web. Keep all stages on this feature branch until an approved final PR.

### Supervised background jobs (Stage 4)

The existing Render start command now supervises Gunicorn and an optional bounded
background worker in the same paid instance. Set `BACKGROUND_JOBS_ENABLED=true`
to enable it; false/absent preserves web-only operation. No extra service or public
scheduler endpoint is required. An unexpected child exit terminates the companion
process so Render can restart the whole instance. SIGTERM drains/kills worker
children; due times and renewable majority-written Mongo leases survive restarts.

Jobs run serially: guided notification/recurrence reconciliation every five minutes
(200-record persisted cursor batches), queued legacy password resets every minute
(100 requests; existing three-attempt policy), and retention **dry-run** audit daily
(100 records). Failures retry after at least 60 seconds; leases expire after 180
seconds, renew every two seconds, and children are killed at 90 seconds or on lost
lease. Output logs contain only job names/results and exception class names, never
mail recipients, tokens, URLs or provider bodies. Long jobs retry idempotent batches;
SMTP/provider acceptance followed by failure can still cause a duplicate reset
email (at-least-once delivery). No exactly-once external delivery is claimed.

`DATA_MIGRATION_WRITE_PAUSED=true` disables scheduling as well as HTTP mutations.
Before cutover, drain running jobs and both database writers, including old service
instances; this environment switch is not a distributed barrier against external
clients. Durable jobs live in `leaseguard_background_jobs` and are backed up but
excluded from account consolidation. Reset processing is skipped when delivery is
unconfigured. Production photo deletion remains disabled pending retention approval.
Monitor memory on the existing 512 MB instance; the worker runs only one subprocess
at a time and performs no Gemini calls. No compute upgrade is authorized or needed
merely to enable the implementation; measure live resource headroom before enabling.
