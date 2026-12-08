# LeaseGuard production access

Web: **https://leaseguard-five.vercel.app**. Start with the [professor access instructions](docs/Professor-Instructions.md). See the [release handoff](docs/Miscellaneous/Production-Release-Handoff.md) and [professor walkthrough](docs/Miscellaneous/Professor-Demonstration.md) for installation, verification and remaining acceptance items.

# LeaseGuard

**Software Engineering Capstone | Group 4 | Farmingdale State College**

[![LeaseGuard CI](https://github.com/jaskaranbhogal/LeaseGuard/actions/workflows/ci.yml/badge.svg)](https://github.com/jaskaranbhogal/LeaseGuard/actions/workflows/ci.yml)

LeaseGuard is a mobile application that helps landlords and tenants document rental-property conditions, complete inspections, and track maintenance issues. It aims to establish a consistent move-in baseline and use future AI-assisted photo comparisons to flag potential changes **for landlord review**, not make automatic damage decisions.

**Project links:** [Documentation index](docs/README.md) · [Figma prototype](docs/Figma/Figma-Links.md#sprint-1-prototype) · [GitHub Kanban board](https://github.com/users/jaskaranbhogal/projects/1/views/1) · [User stories and acceptance criteria](USER_STORIES.md) · [GitHub Actions](https://github.com/jaskaranbhogal/LeaseGuard/actions)

## Guided photo inspections

Verified landlords can create and resume private move-in baselines for individual
units without a tenant, and assign customizable move-in, periodic, move-out and follow-up
inspections. Tenants capture/review real photos, resume saved drafts and submit through
Django. Landlords approve immutable unit baselines, explicitly request Gemini analysis,
record individual finding decisions (including resolution), receive unverified
high-severity alerts, and link maintenance follow-ups. Images stay in authenticated
Cloudinary storage; MongoDB persists the workflow and in-app notifications. Shared AI
limits are 100 calls per user and 500 calls globally per UTC day.

See [architecture, API, retention, local setup and demonstration](docs/Sprint-3/Guided-Inspections.md)
and the [Sprint 3 finalization report](docs/Sprint-3/Finalization-Report.md).
Provider/dashboard and physical-device verification remain separate from local tests.
Property/unit setup, tenant invitations, durable consent, and in-person appointment availability now use canonical backend records. See [Jon integration report](docs/Miscellaneous/Jon-Redesign-Integration.md).

## Sprint 0 — Project Scope and Backlog

| Implemented / prototype | Planned or in progress |
| --- | --- |
| Registration, login, password reset, tenant/landlord roles | Property/unit management and tenant assignments |
| Role-specific dashboard and inspection UI **using sample data** | Persistent inspection, maintenance, and history records |
| Guided inspection, maintenance, history, notifications, and settings **prototypes** | Image storage, baseline comparisons, and AI-assisted damage findings |
| Django authentication backed by MongoDB, automated tests, and CI | Verify live MongoDB Atlas connection and production deployment |

**Original Sprint 0 scope:** Screens for properties, inspections, maintenance, and history were prototypes; completing a screen does not complete its full user story. Details and priorities are tracked on the [project board](https://github.com/users/jaskaranbhogal/projects/1/views/1). The initial backlog and acceptance criteria are in [USER_STORIES.md](USER_STORIES.md).

See [Google Maps setup and review](docs/Miscellaneous/Google-Maps.md) for credential restrictions, platform configuration and local review steps.

## Sprint 3 — Maintenance workflow

Tenants with verified unit assignments can save drafts, review camera/gallery
photos individually, submit requests with **0–20** private photos, and retrieve real maintenance
history. Authorized property managers can view requests/photos and advance status.
MongoDB persists housing relationships, drafts, photo references and review history;
Cloudinary stores authenticated images with at least 90-day retention. Maintenance
does not call Gemini; guided inspections now provide approved unit baselines and explicit comparisons.

Run `python manage.py migrate` on your development database and provision verified
relationships using the operator-only `assign_maintenance_unit` command. See
[maintenance API, setup, recovery and iOS testing](docs/Sprint-3/Maintenance-Guide.md) and
[Cloudinary retention](docs/Miscellaneous/Cloudinary-Storage.md). Settings preferences and unsupported profile actions remain explicitly labeled prototypes. Live upload/private-delivery spot checks passed; physical-device validation remains
required. See the [security review and remaining dependency advisory](docs/Sprint-3/Maintenance-Security-Review.md).

## Prototype (Sprint 1)

The [Figma prototype](docs/Figma/Figma-Links.md#sprint-1-prototype) includes **personas, a context diagram, UI designs, and UX workflows**, as required for the prototype assignment.

- **Landlord persona — Marcus Reed:** Manages multiple rental units and needs a way to schedule inspections, review condition changes, and track repairs remotely.
- **Tenant persona — Alyssa Patel:** Needs a clear way to document existing damage, submit inspection photos, and report maintenance concerns.
- **Context diagram:** Identifies tenants and landlords as users, plus planned AI analysis and notification services as external systems.
- **Interface designs:** Authentication, dashboards, property/unit management, inspections, photo review, maintenance, history, notifications, and settings.
- **Landlord workflow:** Sign in → select a property → schedule inspection → review submitted photos/findings → track maintenance and history.
- **Tenant workflow:** Sign in → start guided inspection → capture/review photos → report maintenance or availability → view history.

## Architecture (Sprint 1)

LeaseGuard uses a **client–server architecture**:

- **Frontend:** React Native and TypeScript for iOS/Android screens, navigation, forms, and HTTP/JSON requests.
- **Backend:** Python 3.12 and Django 5.2 for authentication, sessions, API logic, and data access.
- **Database:** MongoDB using the official Django MongoDB Backend. Automated tests use an isolated local replica set. Atlas read-only connectivity is verified; a scoped deployment database still needs configuration.
- **Integrations:** Authenticated Cloudinary storage and explicit Gemini comparisons between approved baseline and later inspection images, with findings reviewed by landlords.

```mermaid
flowchart TD
    A[Landlord / Tenant] --> B[React Native App]
    B -->|HTTP / JSON| C[Django Backend]
    C --> D[(MongoDB)]
    C --> E[Private Photo Storage + Explicit AI Analysis]
    C --> F[Persisted In-app Notifications]
```

The React Native app never connects directly to MongoDB or stores database credentials. Tenant invitations use configured SMTP delivery; unavailable or failed delivery is reported explicitly. Invitation codes are never printed by the console email backend. Push notification delivery is not implemented.

## Getting Started

**Requirements:** Python 3.12, Node.js 22+, npm, a MongoDB replica set or Atlas URI, and Xcode/CocoaPods (iOS) or Android Studio (Android). LeaseGuard uses React Native CLI, not Expo.

**1. Backend — from the repository root (macOS/Linux):**

```bash
git clone https://github.com/jaskaranbhogal/LeaseGuard.git
cd LeaseGuard
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Set `MONGODB_URI` and `MONGODB_DB_NAME` for an authorized development database in
the ignored `.env`. Django loads it automatically; exported settings take precedence.

```bash
python manage.py migrate
python manage.py runserver 127.0.0.1:8000
```

**2. Frontend — in a new terminal:**

```bash
cd frontend
npm ci
npm start
```

In another terminal inside `frontend/`, use `npm run ios` or `npm run android`. For a new iOS environment, install CocoaPods from `frontend/` with `bundle install`, then `cd ios && bundle exec pod install` before launching. See [React Native setup](https://reactnative.dev/docs/set-up-your-environment) for platform requirements.

**Authentication:** Native registration and login use Firebase and exchange verified ID tokens for CSRF-protected Django sessions. Hosted direct Django password login/registration are disabled; explicit verified Firebase linking preserves legacy accounts. Firebase password reset is separate from the legacy Django reset queue. See [Firebase authentication](docs/Miscellaneous/Firebase-Authentication.md) and [deployment setup](docs/Miscellaneous/Deployment-Guide.md).

**Security:** Never commit `.env`, secret keys, API credentials, or MongoDB connection strings.

## Test Plan (Sprint 1)

Testing covers individual components, connected workflows, manual mobile behavior, and automated CI.

| Test level | Example checks | Tools |
| --- | --- | --- |
| **Unit** | Registration validation, invalid credentials, UI behavior | Django tests; Jest |
| **Integration** | Register/login, persisted user role, sessions, logout, navigation | Django test client; frontend tests with mocked API |
| **System / manual** | Launch on simulator, choose tenant/landlord, navigate dashboards, test password reset and sign-out | Xcode iOS Simulator; Android emulator |
| **CI** | Django configuration/migrations/tests; TypeScript, lint, Jest; native builds in separate workflow | GitHub Actions |

**Run frontend checks** from `frontend/`:

```bash
npm test -- --ci --runInBand
npx tsc --noEmit
npm run lint
```

**Run backend checks** from the repository root with your virtual environment active:

```bash
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
```

Backend tests must use an **isolated local MongoDB replica set**, not a shared Atlas cluster: the Django test runner creates and removes a temporary test database. The CI workflow provisions its own disposable MongoDB instance automatically. See [CI configuration](.github/workflows/ci.yml).

## Sprint 2 — CI/CD, Reviews, and Branch Protection

The [main GitHub Actions workflow](.github/workflows/ci.yml) implements the required four stages:

| Stage | Purpose |
| --- | --- |
| **Setup** | Detect changed paths and validate selection/status logic |
| **Dependencies** | Compatibility marker; relevant runners install once using download caches |
| **Test** | Always verify selected backend, frontend and evaluation results; reject failures/cancellations |
| **Deploy** | Report feature-branch deployment policy; Render waits for all CI checks |

**Deployment status:** Django is live on Render 0.5 CPU / 512 MB paid compute at [leaseguard-api-dyrb.onrender.com](https://leaseguard-api-dyrb.onrender.com/api/health/) (health/readiness HTTP 200). Changes are on `feature/production-deployment`; native release builds target the hosted API. Synthetic hosted Firebase, private Cloudinary and Gemini workflows passed, as did both hosted native compiles. Native iOS/Android sessions, representative UI workflows, restart persistence, actual invitation delivery and owner email verification and Firebase reset-email receipt are confirmed. iOS Google sign-in and actual invitation acceptance are also verified. Android Google sign-in, reset completion and physical camera acceptance remain open; the shared Atlas allowlist also needs coordinated tightening. CI runs expensive checks only for relevant paths. See the [deployment guide and verification record](docs/Miscellaneous/Deployment-Guide.md).

**Browser application (Stage 2):** run `npm ci` then `npm run web` in `frontend`
for [localhost:5173](http://localhost:5173). `npm run build:web` produces the
static `frontend/dist` bundle. The existing screens now run through React Native
Web, Firebase browser authentication and credentialless bearer API requests;
native sessions retain their existing cookie/CSRF flow. Browser camera capture,
permitted JPEG/PNG uploads, private photos and shared server drafts are implemented.
See [web setup, security, testing and Stage 3 prerequisites](docs/Miscellaneous/React-Native-Web.md).
No production web deployment or PWA release has been performed.

**Team Git workflow:** Work is tracked as user stories/tasks on the [Kanban board](https://github.com/users/jaskaranbhogal/projects/1/views/1), implemented in feature branches, submitted as pull requests, and reviewed before merge. The active [`main` ruleset](https://github.com/jaskaranbhogal/LeaseGuard/rules/24912861) requires teammate review, up-to-date branches, and **Django Checks**, **React Native Checks**, **Test**, **Eval**, and **Mobile Build Status**. The native aggregate was added with owner approval; all existing checks and review rules were preserved.

**Assignment evidence:** [CI/CD PR #62](https://github.com/jaskaranbhogal/LeaseGuard/pull/62) · [MongoDB PR #63](https://github.com/jaskaranbhogal/LeaseGuard/pull/63) · [passing post-merge CI run](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/42539454212) · [completed task #64](https://github.com/jaskaranbhogal/LeaseGuard/issues/64) · [completed task #65](https://github.com/jaskaranbhogal/LeaseGuard/issues/65). The broader application user stories remain open until their acceptance criteria are met.

**AI assistance disclosure:** AI tools assisted with planning/refining parts of the CI/CD workflow and documentation. The team reviewed changes, verified GitHub Actions results, and resolved MongoDB CI issues. AI-assisted output was not treated as verified without testing and review.

For full pipeline stages, branch-protection settings, deployment setup, and assignment/video evidence, see [Sprint 2 CI/CD documentation](docs/Sprint-2/CI-CD-Pipeline.md).

## Team — Group 4

| Member | Main areas of contribution |
| --- | --- |
| Jaskaran Bhogal | Authentication, frontend/backend integration, CI |
| Jonathan Peves | Landlord interface and workflows |
| Matthew Motieram | Notifications, settings, and shared UI |
| Dev Mondal | Tenant workflows and media features |

All four members participate in planning, implementation, testing, and peer review.

## Sprint 3 — AI Image Comparison and Golden Evals

Guided and standalone comparisons share the existing Gemini service, versioned
prompt, strict structured schema, manual fallback, and limits of 100 calls per user
and 500 globally per UTC day. Stored findings remain advisory. Landlords record
individual or pair confirmation, dismissal, manual review and resolution. Eligible
high-severity results create unverified in-app alerts. Provider keys remain backend-only.

`python manage.py run_ai_evals` replays **21 synthetic cases with zero provider calls**.
Thresholds are 0% hallucination, at least 95% consistency and 80% expected matching.
Replay does not measure model accuracy or prompt-injection resistance. Paid live
checks require explicit approval; the trusted manual suite accepts 15–20 selected
cases under its 40-call ceiling. Never start that suite as an ordinary PR test.

See [evaluation details](docs/Sprint-3/AI-Evaluation.md) and [the finalization report](docs/Sprint-3/Finalization-Report.md)
for executed tests, live-service/device gaps, security mitigations and AI assistance
disclosure. Keep the related issues open until review, integration and manual
acceptance are complete.

New inspection photos use backend-only **authenticated Cloudinary** storage;
MongoDB stores references, AI findings and review history. The existing owner-only
photo endpoint proxies private bytes. Both photos are retained for at least 90
days; cleanup is dry-run unless `--execute` is specified. Configure
`CLOUDINARY_URL` in the local Django process or hosting environment, separately
from GitHub Secrets. See [storage configuration, failure recovery, cleanup,
GridFS transition and manual verification](docs/Miscellaneous/Cloudinary-Storage.md).

## Production access and readiness

- Website/PWA: [leaseguard-five.vercel.app](https://leaseguard-five.vercel.app).
- Hosted API: [leaseguard-api-dyrb.onrender.com/api](https://leaseguard-api-dyrb.onrender.com/api).
- The approved original-data consolidation completed with 16 insertions, zero
  repeat insertions/conflicts and both original/existing hosted records preserved.
- Normal tenant invitations use Firebase email-link delivery; real verified tenant
  acceptance passed. Private photos remain behind application authorization.
- Background jobs have durable scheduling, distributed leases, bounded execution
  and restart supervision on existing infrastructure; retention automation is dry-run.
- Signed APK access, physical-device checklist, private demo handoff and current
  CI/deployment evidence are in [release details](docs/Miscellaneous/Production-Release-Handoff.md),
  [professor walkthrough](docs/Miscellaneous/Professor-Demonstration.md) and
  [data-preservation results](docs/Miscellaneous/Data-Preservation.md).

Final merge and stable publication require owner approval in Stage 5. Do not treat
emulator/browser automation as physical camera or home-screen installation acceptance.


### Appearance and account settings

Open **Settings → Appearance** to switch themes. iOS, Android and the compact website offer Original, Website and Dark. The desktop website offers Original and Dark. Native preferences are stored on the device. Browser and PWA preferences are saved separately for compact and desktop layouts.

Reuse `useColors()` for themed component colors and `themedStyles()` for React Native styles. Both are exported from `frontend/src/theme/ThemeProvider.tsx`. Desktop CSS can use the `--lg-*` variables from the same palettes. Original colors remain in `frontend/src/theme/originalColors.ts` and `frontend/src/theme/colors.web.ts`.

The Profile screen saves the display name. The email address and account role stay tied to the existing account. Notification badges reflect unread in-app updates. Opening a notification marks it as read.
