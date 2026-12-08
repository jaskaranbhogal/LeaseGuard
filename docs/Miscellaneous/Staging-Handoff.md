# LeaseGuard staging handoff

Release branch `jc/report-fixes` targets `main`. Use the exact SHA on the integration PR after its checks pass. Jaskaran and Dev will approve the separate staging deployment and run the smoke test before considering the merge.

The integration is based on Jon's `7e9e70e`, with `687fa88` in its history. It carries forward Dev's `da927f5` and the unfinished move-in restart changes through the verified integration patch. The release tree removes the inspection preview's temporary tunnel, Vite proxy and test-account gate. The original working changes are preserved in a named local stash on the inspection-review checkout.

Vercel's branch rule sets `git.deploymentEnabled["jc/report-fixes"]` to `false` and leaves unspecified branches at the service default. It applies to Git-triggered deploys on projects reading `frontend/vercel.json`. The separate preview below uses a manual CLI deployment. [Vercel branch configuration](https://vercel.com/docs/project-configuration/git-configuration#gitdeploymentenabled)

## Render backend

Create a separate Render web service pointing to `jc/report-fixes` after approval. Set Auto-Deploy to Off during setup. Render may start an initial build when a service is created, so finish staging configuration before creating it. When staging is approved, use **Manual Deploy → Deploy a specific commit** and select the tested PR SHA. The repository’s `render.yaml` describes the existing deployment service. Use the following settings on the separate service. [Render manual deploys](https://render.com/docs/deploys)

| Setting | Staging value |
| --- | --- |
| Root directory | Repository root |
| Runtime and build | Python `3.12.16` and `bash scripts/render-build.sh` |
| Start | `bash scripts/render-start.sh` |
| Health check | `/api/health/` |
| Django security | `DJANGO_DEBUG=false`, exact staging Render hostname in `DJANGO_ALLOWED_HOSTS`, and a unique private `DJANGO_SECRET_KEY` of at least 50 characters |
| Database | Private `MONGODB_URI`, stage-scoped MongoDB user and Atlas access, and both `MONGODB_DB_NAME` and `DEPLOYMENT_DATABASE_ACK` set to `leaseguard_deployment_staging` |
| Firebase Admin | Stage `FIREBASE_PROJECT_ID` and one service-account source, either `FIREBASE_ADMIN_SECRET_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` pointing to a Render secret file |
| Cross-origin web access | Set `WEB_ALLOWED_ORIGINS` to the exact staging Vercel HTTPS origin when available. Use matching trusted HTTPS origins in `DJANGO_CSRF_TRUSTED_ORIGINS` only for workflows that use cookie-based cross-origin requests. |
| Password reset and invitations | Stage HTTPS `PASSWORD_RESET_BASE_URL`. Keep staging email disabled with `EMAIL_BACKEND=django.core.mail.backends.dummy.EmailBackend` until approved test delivery is configured. Use disposable addresses for Firebase invitation tests. |
| Photo storage, AI, and Maps | Separate staging `CLOUDINARY_URL` for private evidence and PDF storage. Populate `GEMINI_API_KEY` and `GOOGLE_PLACES_SERVER_KEY` only for approved staging provider tests. |

Use a fresh staging database and stage-specific credentials. Enable the stage Firebase providers used for the smoke test and configure staging-only authorized domains and invitation action URLs. Set `GEMINI_MODEL` to the validated model for the isolated Gemini project if it differs from the repository default. Use restricted Maps and Places keys with separate client/server scopes. Enable SMTP or the repository’s Resend backend only when using an approved test sender and controlled recipients. Limit MongoDB access to the staging service and its required outbound ranges. The start script runs `deploy_migrate` under a lock before starting the application. If migration fails, inspect the logs and the staging database before retrying. Confirm `/api/health/` and `/api/ready/` both return HTTP 200 over HTTPS. Confirm the production Django checks pass, secure cookie and proxy headers apply, and the JWT browser request succeeds from the exact staging origin. Run `python manage.py migrate --check` against staging to confirm the migration ledger is current. [Render health checks](https://render.com/docs/health-checks) · [Render outbound IPs](https://render.com/docs/outbound-ip-addresses)

## Separate Vercel preview

1. Use an isolated Vercel project for testing. For a linked CLI deployment, export the exact tested SHA’s `frontend` tree to a clean temporary directory and link that directory to the staging project. Set the project root to the exported directory itself, Node 22.x, Vite, `npm ci`, `npm run build:web`, and output directory `dist`. Keep Git-triggered deploys off and manually run `vercel deploy` for the Preview environment after approval. Record the commit SHA and resulting URL. [Vercel CLI preview deployment](https://vercel.com/docs/projects/deploy-from-cli)
2. In the separate project’s Preview environment, set `VITE_API_BASE_URL=https://<staging-render-host>/api` before building. An empty value would make the app fall back to the existing hosted backend. Set `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` for the same staging Firebase project used by Render. Add a preview-only restricted `VITE_GOOGLE_MAPS_KEY` for live Maps testing. The `VITE_*` settings are visible to the browser. [Vercel Preview environments](https://vercel.com/docs/deployments/environments)
3. In the exported deployment copy’s `vercel.json`, replace the existing API hostname in the Content Security Policy `connect-src` with the exact staging Render HTTPS origin. Replace the existing Firebase Auth origin in `connect-src` and `frame-src` with the staging Firebase Auth origin. Keep the current SPA rewrites, worker and manifest headers, and other CSP directives. Keep the preview-specific header edits in the deployment copy.
4. Add the exact resulting preview origin to staging Render’s `WEB_ALLOWED_ORIGINS` and the preview hostname to the staging Firebase project’s Authorized Domains. If the Firebase sign-in flow uses multiple preview hostnames, authorize only the ones testers will use. Check the browser’s request destination and CORS preflight before signing in or sending any data. Verify that the preview never requests the production API.

## Manual smoke test before approval

- Use a disposable landlord and tenant in the staging Firebase project. Confirm sign-up, sign-in, logout, session restoration, role boundaries, profile updates, and an invitation and acceptance. Check sign-in and registration at phone and desktop widths in light and dark mode. Ensure the PWA install control leaves Join Your Unit accessible.
- Create a property and unit with custom areas. Use the current areas to create and resume a baseline, cancel and confirm discard, and approve a baseline. As the tenant, restart a move-in draft and confirm that the assignment remains and saved progress clears. Try discarding after submission and during an active upload.
- Rotate photos through baseline, guided inspection, and maintenance capture. Verify the uploaded orientation in review, report HTML, and the PDF. Compare an inspection, record decisions, and verify both roles can access their authorized reports and history. Replace the approved baseline and confirm old reports still use the historical photos. Check that an unrelated account cannot open the document.
- Discard a maintenance draft from the list and the form. Confirm no submission notification fires on discard. Submit a new request and verify landlord review, unread counts, and read state. Verify Maps and address lookup when staging keys are set.
- Restart the installed PWA, reload a deep link, and check the offline shell. On available iOS and Android devices or simulators, verify camera permissions, retry behavior, and authenticated PDF access.

## Verification record

See the [presentation handoff](../../LeaseGuard-final-presentation-handoff.md#release-verification) for local results and the integration PR for exact-SHA Actions. Live Firebase, private Cloudinary media, Gemini, Google Maps, and email acceptance belong to the separately approved staging smoke test.

## CI review and resume

PR [#78](https://github.com/jaskaranbhogal/LeaseGuard/pull/78) is the release review. Use its current head for verification. The earlier iOS failure occurred at `pod install --deployment`. The checksum correction preserved the pod versions, and the Android and iOS CI builds both passed on `ddb3ee3`. [Mobile Builds run](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/47947258513)

The earlier full Web Checks run passed 150 cases and failed three Linux WebKit camera cases. The fixture now installs its camera override on `MediaDevices.prototype` in the loaded inspection page and supplies synthetic playback frames on Linux WebKit. It retains the real JPEG encoder and all existing assertions. The three targeted cases passed in both WebKit and Firefox in the Playwright 1.65.1 Linux image. [PR current-head checks](https://github.com/jaskaranbhogal/LeaseGuard/pull/78/checks)

On `3912627`, GitHub Actions passed all three camera cases and reported one failure in the WebKit browser history test. The history test now exercises Back and Forward before reloading the registration page. Four focused runs per browser passed across Chromium, Firefox, and WebKit in Linux. [Web Checks run](https://github.com/jaskaranbhogal/LeaseGuard/actions/runs/47950022498/job/147085449826)

Use the following commands to read exact-head checks or rerun the targeted cases in the Playwright 1.65.1 Linux environment.

```bash
gh pr checks 78 -R jaskaranbhogal/LeaseGuard --watch --interval 30
git rev-parse HEAD
gh run list -R jaskaranbhogal/LeaseGuard --commit "$(git rev-parse HEAD)"
cd frontend
npm run test:web -- --project webkit --grep 'synthetic webcam capture|guided camera review|shared forms, validation, browser history'
```
