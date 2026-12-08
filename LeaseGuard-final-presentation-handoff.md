# LeaseGuard final presentation handoff

CSC 325 · Group 4 · December 7, 2026

LeaseGuard records rental condition at move-in and through later inspections. Tenants and landlords share the authorized evidence, review outcome and resulting maintenance workflow for a unit.

## Implemented features

| Landlord | Tenant |
| --- | --- |
| Accept housing terms, manage properties and units, configure unit areas, and invite tenants. See property markers and confirm an address through Google Places when configured. | Register or sign in, verify email, accept a unit invitation, and see assigned unit information and the approved move-in baseline. |
| Manage reusable versioned templates, schedule and assign guided inspections, and create, resume, discard, approve or supersede a landlord-authored baseline. The desktop baseline workflow starts with the unit’s current areas. | Open an assigned inspection, capture required evidence by area and slot, rotate or retake a preview, and resume server-confirmed progress on another client. Discard a move-in draft and restart the same assignment. Submit completed evidence. |
| View submitted evidence, request retakes, compare current and baseline photos, record human decisions and finalize a PDF. View documents and unit condition history. | See shared review outcomes, historical evidence and authorized reports. Create a maintenance draft from a confirmed finding when available. |
| See submitted maintenance, update its status, look up nearby service providers for an authorized rental, and view new-request notifications. | Start, resume, discard and submit maintenance drafts. Photos are optional. Review accepted evidence and track the submitted request. |
| Offer inspection appointment times and see the confirmed schedule. | Review offered appointment times and select an available option. |

Both roles have profile and privacy settings, role-scoped notifications with unread counts and read state, and available appearance settings. The desktop browser has dedicated workspaces, while phones use compact routes with tab navigation. Web surfaces persist their theme preferences independently. The PWA supports install and deep links, caches public assets, and shows an offline connection screen. An internet connection is required for account data and uploads.

## Technical architecture

- **Clients** use React 19, React Native 0.87, TypeScript, React Navigation and React Native Web. Vite builds the browser app. Desktop React screens and the compact React Native Web screens share services and authentication. PDF.js renders browser report previews.
- **API** runs Python 3.12, Django 5.2, Django REST Framework, Gunicorn and WhiteNoise. Django’s MongoDB backend handles models and migrations. PyMongo supports atomic, revision-checked state transitions where multiple clients can update the same record. Render starts the migrator, web process and bounded background jobs.
- **Data and media** use MongoDB Atlas for accounts, housing relationships, templates, inspections, audit and media metadata. Private Cloudinary stores image and PDF bytes. Django checks access before proxying evidence and documents. Historical reports locate pinned comparison photos or the approved baseline that applied when the report was rendered.
- **Authentication and authorization** use Firebase on native and web. Django verifies identity and resolves the application role and current unit relationship before reads or writes. Browser API requests use Firebase bearer headers. Django protects cookie-based mutations with CSRF and scopes CORS to configured origins. Production uses secure cookie and HTTPS settings. Private evidence responses are excluded from PWA caching.
- **Other integrations** use Google Maps and Places for rental locations and repair-provider search, Firebase invitation email, and configurable SMTP or Resend for supported backend email flows.

## AI and human review

1. The landlord explicitly requests a comparison after the tenant submits evidence. Django checks that the unit, template version, step and slot match.
2. A persisted comparison claim limits duplicate work. Django reads the two private images and supplies bounded context to the configured Gemini model. Structured output and quota checks keep the workflow bounded. Missing evidence, incompatible templates or provider failure lead to manual review.
3. The landlord reviews the photos and proposed findings, records a decision for each applicable finding, and can request a retake or link maintenance. AI output is advisory.
4. Finalization writes the PDF and saves the authorized document and review history. Checksums allow an interrupted upload to be recovered. Changing a unit’s active baseline does not rewrite the earlier report’s evidence.

## Engineering challenges and solutions

- Concurrent uploads, stale tabs and retries use revisions, idempotent creation keys and persisted upload leases. The same discard transition serves the applicable list and form actions. Move-in restart retires the old photo intents and accepts new captures without removing the assignment.
- Unit layouts change. A draft resumes on its saved template, and approved evidence snapshots preserve the photos that belonged to a past comparison or report.
- Short browser viewports exposed a mismatch between native stack positioning and the web page. The active sign-in screen sizes the account shell, and the install control sits below the form.
- Web regression tests use synthetic Firebase responses, loopback API fixtures and an intercepted Maps SDK. Django integration tests use a disposable MongoDB replica set with provider doubles.

## GitHub milestones and team contributions

- [PR #62](https://github.com/jaskaranbhogal/LeaseGuard/pull/62) established the staged CI pipeline. [PR #63](https://github.com/jaskaranbhogal/LeaseGuard/pull/63) integrated the MongoDB backend.
- [PR #69](https://github.com/jaskaranbhogal/LeaseGuard/pull/69) integrated guided inspections. [PR #68](https://github.com/jaskaranbhogal/LeaseGuard/pull/68) carried AI comparison into the integration lineage.
- [PR #73](https://github.com/jaskaranbhogal/LeaseGuard/pull/73) added Firebase sign-in. [PR #75](https://github.com/jaskaranbhogal/LeaseGuard/pull/75) integrated the deployment branch. [PR #76](https://github.com/jaskaranbhogal/LeaseGuard/pull/76) finalized settings and support.
- **Jaskaran Bhogal** implemented Firebase invitation delivery and acceptance, browser bearer authorization, and PWA installation and caching. [30270a2](https://github.com/jaskaranbhogal/LeaseGuard/commit/30270a2) · [1ec2219](https://github.com/jaskaranbhogal/LeaseGuard/commit/1ec2219) · [2cc8136](https://github.com/jaskaranbhogal/LeaseGuard/commit/2cc8136)
- **Jonathan Peves** built landlord and condition-history screens, contributed MongoDB, Cloudinary and Gemini integration, and added current-area selection and desktop draft actions. [4a67ab3](https://github.com/jaskaranbhogal/LeaseGuard/commit/4a67ab3) · [9da0a74](https://github.com/jaskaranbhogal/LeaseGuard/commit/9da0a74) · [7e9e70e](https://github.com/jaskaranbhogal/LeaseGuard/commit/7e9e70e)
- **Matthew Motieram** built notifications, settings and privacy/profile surfaces and added the support panel. [8218559](https://github.com/jaskaranbhogal/LeaseGuard/commit/8218559) · [ecdeaf5](https://github.com/jaskaranbhogal/LeaseGuard/commit/ecdeaf5) · [0b42b88](https://github.com/jaskaranbhogal/LeaseGuard/commit/0b42b88)
- **Dev Mondal** implemented desktop workspaces, private PDF finalization and recovery, Maps integration and the photo/discard/report changes carried into this release. [f1ed84e](https://github.com/jaskaranbhogal/LeaseGuard/commit/f1ed84e) · [0969c5a](https://github.com/jaskaranbhogal/LeaseGuard/commit/0969c5a) · [ab9b252](https://github.com/jaskaranbhogal/LeaseGuard/commit/ab9b252)

## Release verification

| Check | Local result |
| --- | --- |
| Django with local MongoDB replica set | 266 passed. Fresh migrations, migration drift, pending migration checks, Django production checks, static collection and Gunicorn configuration passed. The deployment migrator and both health probes also passed on a separate disposable database. |
| Jest | 166 passed across 14 suites |
| CI helper unit tests | 9 passed |
| AI golden replay | 21 passed, zero provider calls, 100% expected match and consistency, 0% hallucination rate |
| Frontend validation | Native and web TypeScript passed. ESLint reported zero errors and 16 warnings. |
| Builds | Vite production and standalone iOS and Android JavaScript builds passed. |
| PWA | 2 passed in Chromium and WebKit |
| Browser workflows | 153 cases passed across Chromium, Firefox and WebKit. Coverage includes the focused photo-review and draft-discard reruns. Firefox ran in an isolated Linux container. |
| Production npm audit | 0 findings |
| Native builds and runtime | iOS Simulator Release and Android arm64 Debug builds passed. The iOS simulator opened the sign-in screen. The [integration PR](https://github.com/jaskaranbhogal/LeaseGuard/pull/78) carries exact-SHA CI and Android runtime results. |

The local screenshot set in `tmp/release-screenshots/` shows the synthetic landlord and tenant workspaces, short desktop and phone sign-in, maintenance and map views.

## Deployment and limitations

The proposed architecture uses a separate Render service and a separate Vercel project pointing to that service. Both will use isolated provider configuration, test accounts and a fresh Atlas database. Git-triggered Vercel deployment is disabled for `jc/report-fixes`. Staging is pending manual setup and approval. [Staging handoff](docs/Miscellaneous/Staging-Handoff.md)

Live Firebase authentication and invitation delivery, Atlas access, Cloudinary storage, Gemini, Maps, email delivery and physical-device camera checks need stage-specific acceptance. Replay verifies recorded AI behavior and the checks around it. Live model availability and drift require a separate run. Unsaved captures remain on the current device and private records are unavailable offline. Guided evidence retention requires operator review before removal.

## Suggested live demonstration

1. Open the isolated preview as landlord and show a synthetic property with custom unit areas. Create and save a baseline, resume it, then approve it. Keep a second draft for the discard demonstration.
2. Switch to the tenant on a phone or compact browser. Open the approved baseline and assigned move-in inspection. Accept and rotate a photo, resume progress after reload, and demonstrate discard on a disposable draft. Submit a populated inspection.
3. Return to the landlord desktop. Compare a photo pair or open a prepared synthetic comparison, make the human decision and finalize the report. Open the PDF and condition history from both roles.
4. Submit a photo-free tenant maintenance request and open its landlord notification. Update the request status and return to the tenant view.
5. Show one map selection and switch appearance. If time permits, open the PWA on a phone and demonstrate offline connection guidance using the synthetic preview.
