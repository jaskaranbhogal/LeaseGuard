# Firebase tenant invitations

## Delivery and configuration

The existing Firebase project `leaseguard-9141a` remains on **Spark (no-cost)**, verified in the authenticated console. Email/password remains enabled and `signIn.email.passwordRequired` was changed from true to false to permit email links. Google providers, users, native application IDs and authorized domains were preserved. No billing was enabled.

Normal landlord invitations now use the backend's official Firebase `accounts:sendOobCode` REST request with `EMAIL_SIGNIN`, the existing service-account OAuth credential and the fixed continuation `https://leaseguard-five.vercel.app/invite/accept`. Firebase sends the email; the backend does **not** generate an Admin action link and pass it to Resend. No Dynamic Links are used. The URL contains an opaque single-use invitation secret, not an email address or private property details. Only its SHA-256 hash is stored in MongoDB.

The current [Firebase Spark limit](https://firebase.google.com/docs/auth/limits) is **five email-link sign-in emails per day**. App-side durable counters reserve attempts across workers: five globally, three per landlord and two per recipient per UTC day (one initial email and one deliberate resend). Failed/uncertain requests count too. The actual provider quota can also be consumed outside this application and remains authoritative. There are no automatic send retries. A pending invitation must be deliberately revoked before another is created; do not repeatedly revoke/resend to work around a limit.

`TENANT_INVITATION_DELIVERY=firebase` is the default. The legacy mode exists for historical code invitations and tests; normal production onboarding does not depend on a purchased domain. `FIREBASE_INVITATION_DAILY_LIMIT` may reduce, but cannot raise, the app's five-attempt ceiling. No new secret environment value is needed.

Provider status is accurate:

- `firebase-accepted`: Firebase accepted a real send request; this is not proof of inbox receipt.
- `failed`: a definite provider rejection or unavailable credential.
- `quota-exceeded`: provider quota/abuse limit rejection.
- `uncertain`: a network timeout or server error could have sent an email; check the inbox before any deliberate resend.

## Identity and acceptance

Landlords use the existing unit invitation controls on native and web clients. Initiating an invitation does not sign the landlord into a tenant account or invoke a client Firebase sign-in method. The backend checks landlord role, ownership, consent, absence of an active assignment/pending invite and durable limits before making one email request.

The email opens the browser acceptance page. The official SDK `isSignInWithEmailLink` and `signInWithEmailLink` handle Firebase's one-time action code. The tenant types the intended address; it is never read from a URL parameter or reused from the landlord's browser. A currently signed-in account requires a deliberate choice to continue or sign out. A different account is not silently replaced.

The callback captures link material only in memory, immediately removes the query from browser history, and has `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. Refreshing before completion requires reopening the email. No action codes, invitation secrets, email bodies or provider response bodies are logged by application code. Host/provider access logs must remain restricted; initial email navigation necessarily passes the standard action URL to the hosting provider.

A narrow, rate-limited, cookie-independent POST preflight checks the opaque secret, typed recipient, pending status, expiration, unit availability, current landlord authority and Firebase account state before the SDK consumes the action code. It is read-only and CSRF-exempt because it neither uses cookie identity nor changes an account or invitation; other authentication and mutation CSRF protections remain intact. Exact CORS origins are unchanged.

Firebase documents that [email-link completion can remove an existing unverified password mechanism](https://firebase.google.com/docs/auth/web/email-link-auth#security_concerns). Such recipients are refused during send and preflight and must verify through their current sign-in method first. Existing verified Firebase users retain their UID; known landlord accounts cannot become tenants. A new verified identity gets the normal account-creation flow and explicitly chooses the tenant role by accepting the tenant invitation. Legacy profiles still require their previous LeaseGuard password through the existing secure linking endpoint; no email-only linking was added.

The tenant reads the existing privacy policy and explicitly accepts the invitation and policy. Django verifies the Firebase bearer token, exact existing UID mapping, verified email, intended recipient and role. Its existing unit transaction rechecks landlord ownership, expiration and assignment state, then atomically consumes the invite and creates one assignment. Replay and concurrent acceptance cannot create a second assignment. An email-link sign-in alone grants no housing access. Old code invitations continue through their existing flow; new Firebase-link invitations must be accepted through the verified web flow.

A brand-new email-link account is passwordless initially. To use email/password on another device or native app, use the existing **Forgot password** flow to establish a password deliberately. Existing verified Google/password users keep their supported sign-in methods; no passwords or providers are changed by the landlord's send action.

## Resend compatibility

Resend and the existing mail backend remain for legacy Django password-reset work queues and explicitly retained historical code-delivery compatibility. Firebase verification and Firebase password-reset emails are unchanged. Do not retire legacy resets before the original legacy account is migrated and its supported recovery path reviewed. No Resend domain purchase is needed for normal new invitations.

## Verification

Targeted backend tests mock Firebase sends and cover real-send request construction, definite/uncertain/quota failures, recipient/global limits, unverified credentials, owner authorization, new/existing tenants, UID preservation, expiry/revocation, wrong email, revoked ownership, replay, cookie rejection and concurrent acceptance. Browser tests use the real SDK with mocked sign-in/token-refresh HTTP responses; they do not send real emails. They verify deliberate role/consent/acceptance and query scrubbing. Migration tests and private BSON restore checks are documented separately in [DATA_PRESERVATION.md](Data-Preservation.md).

Real inbox receipt and deployed link acceptance must be reported separately from automated provider mocks. Reserve at most one authorized new-user test and one existing-user test if needed and the quota permits. Keep email links private. No repeated real authentication attempts are required for unaffected Stage 1–3 functionality.

Stage 3B local results: 53 targeted backend/data/auth tests passed; 98 affected native frontend tests passed; 15 email-link browser checks passed across Chromium, Firefox and WebKit; nine CI/release selection tests passed. TypeScript (native/web), ESLint and production web build passed. Browser recovery also verifies that a temporary backend failure does not consume the Firebase email link twice. In the deployed production flow, the owner confirmed inbox delivery and completed verification, explicit acceptance and arrival at the tenant dashboard. Read-only server checks confirmed the intended verified Firebase identity, normal tenant role and correct unit association. Two explicitly authorized sends were used: the first expired after an account-selection mistake, and one deliberate resend completed successfully. No additional live authentication attempt is needed.

## Stage 4 preservation and recovery

Live original-data consolidation is complete, preserving UID mappings and role
associations. The new invitation recipient remains a normal tenant with the
accepted unit assignment. No real invitation email was resent in Stage 4. Firebase
verification and reset delivery remain independent of the supervised legacy Django
reset queue. Existing unverified-provider, quota, replay and account-switch guards
are unchanged. Legacy usable-password recovery/linking is covered by backend tests;
an unusable unmapped account requires owner-reviewed identity recovery rather than
a mailbox-only association. See [data outcome](Data-Preservation.md).
