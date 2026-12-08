# LeaseGuard team testing

Use the latest commit on the [inspection reports and history branch](https://github.com/jaskaranbhogal/LeaseGuard/tree/feature/inspection-reports-history). Record the exact commit with `git rev-parse --short HEAD` when reporting a bug. The December 6 team test uses isolated development data. Use disposable landlord and tenant accounts and photos you have permission to upload.

## Local setup

1. Copy `.env.example` to the repository root `.env`. Configure a local MongoDB replica set or a dedicated Atlas development database. Set `MONGODB_URI` and a unique `MONGODB_DB_NAME`. Keep production credentials out of local testing.
2. In the existing Python environment install `requirements.txt` if needed. Set `DJANGO_DEBUG=true`, `DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1` and `WEB_ALLOWED_ORIGINS=http://localhost:5203,http://127.0.0.1:5203`. Configure the Firebase Admin credentials below using the testing project approved by the team.
3. From the repository root run `python manage.py migrate`, `python manage.py migrate --check`, then `python manage.py runserver 127.0.0.1:8017`. Confirm [backend readiness](http://localhost:8017/api/ready/). The migration plan must include `maintenance.0009_report_storage`.
4. In `frontend`, run `npm ci` if needed, then `VITE_API_BASE_URL=http://localhost:8017/api npm run web -- --host 127.0.0.1 --port 5203`. Open [LeaseGuard](http://localhost:5203). Use the browser device toolbar for the compact layout. The loopback URL is available on the computer running Vite.

## Partner walkthrough

| Role | Try | Expected result |
| --- | --- | --- |
| Both | Register, verify email, sign in, reload, edit profile, sign out and sign back in. Try Google with a disposable account. | The correct dashboard opens and private screens require a session. |
| Landlord | Add a property from autocomplete, add or edit a unit, invite the tenant, then open the unit. | The address and map marker match. The invite reaches the test inbox and the unit shows the intended tenant after acceptance. |
| Tenant | Accept the invite and open My Unit. | Only the assigned unit and permitted records are visible. |
| Landlord | Create and approve a move-in baseline with photos. Schedule a routine inspection. | The tenant receives the assigned inspection. |
| Tenant | Open the inspection, upload photos, save progress, reopen and submit. | Uploaded photos and progress persist. |
| Landlord | Run AI Review once, review the comparison, confirm or dismiss findings, and finalize. | The same finalized PDF opens from Documents and Condition History. |
| Tenant | Open the inspection feedback, Activity and report. Try an unrelated document using a separate test account. | The assigned tenant can read shared feedback and open the PDF. The unrelated account is denied. |
| Both | Submit maintenance with and without a photo, update status, inspect Activity, and search nearby professionals. | Both roles see status changes. Category and radius affect results. Contact and directions open the intended destination. |
| Both | Offer several appointment slots, select one, confirm, then reschedule or cancel. | Times render in the expected timezone and updates appear for both roles. |
| Both | Open Settings and switch themes at desktop and mobile widths. On a mobile browser try the install command and relaunch. | Desktop has two themes. Mobile has three. Each choice persists and the PWA opens normally. |

Use a freshly separated browser profile for each role. Run the compact route on a 390 px-wide device or viewport. Try a real mobile keyboard, date picker, photo picker and PDF download on a phone when HTTPS access is available. Avoid re-running a completed comparison just to verify that recorded results are visible.

### Native tests

From `frontend`, configure the local API using `LEASEGUARD_API_URL=http://127.0.0.1:8017/api npm run api:configure`. On Android use `adb reverse tcp:8017 tcp:8017` for that loopback URL. Start Metro with `npm start`. Use the existing Firebase iOS app configuration and open `frontend/ios/frontend.xcworkspace` after syncing pinned pods. On Android, obtain the matching client `google-services.json` through the team and place it in `frontend/android/app/`. In both simulators, check launch, sign-in, navigation, theme persistence, upload, report opening and logout. Use a physical device when verifying the camera and permissions. Firebase Admin credentials belong on Django only.

Report the platform and OS or browser, role, theme, test steps, expected and actual results, and the commit. Attach screenshots without credentials, verification links, private tenant information or token-bearing URLs.

## Deployment checklist

Provision these values in the host's secure environment settings and release only after approval and green CI. The live services are separate from the local test setup.

| Service | Configuration |
| --- | --- |
| Render / Django | `DJANGO_DEBUG=false`, private `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` with the API hostname, `WEB_ALLOWED_ORIGINS` with the exact HTTPS frontend origins, and `DJANGO_CSRF_TRUSTED_ORIGINS` as needed for trusted Django form origins. Set `PASSWORD_RESET_BASE_URL` to the API origin. |
| Atlas | Private `MONGODB_URI`, `MONGODB_DB_NAME=leaseguard_deployment` and `DEPLOYMENT_DATABASE_ACK=leaseguard_deployment`. Confirm network access, a backup and app-scoped database permissions before migration. |
| Firebase | `FIREBASE_PROJECT_ID=leaseguard-9141a`. Supply `FIREBASE_ADMIN_SECRET_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` pointing to a secret file. Enable Email/Password and Google, and add the actual web hostname under Authentication → Settings → Authorized domains. |
| Invitations / mail | `TENANT_INVITATION_DELIVERY=firebase` for production Firebase invitation delivery and configure the email action/settings. For SMTP-based flows, set `EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `EMAIL_USE_SSL`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, and `DEFAULT_FROM_EMAIL`. Gmail commonly uses 587 with TLS and an app password. |
| Cloudinary / Gemini | Server-only `CLOUDINARY_URL` and `GEMINI_API_KEY`. `GEMINI_MODEL` optionally overrides the configured model. Keep uploaded evidence and raw PDFs authenticated in Cloudinary. |
| Places / Maps | Server-only `GOOGLE_PLACES_SERVER_KEY` restricted to Places API (New) and approved server egress. Build the web app with `VITE_GOOGLE_MAPS_KEY` restricted to Maps JavaScript API and the exact frontend origins. |
| Vercel | Project root `frontend`, install with `npm ci`, build with `npm run build:web`, output `dist`. Set `VITE_API_BASE_URL=https://leaseguard-api-dyrb.onrender.com/api` for the current Render hostname. If changing hosts, update `connect-src` in `frontend/vercel.json` as well. Optional public Firebase overrides are `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_APP_ID`. |

Render uses `bash scripts/render-build.sh` and `bash scripts/render-start.sh`. The start script runs guarded migrations before starting Gunicorn. Confirm the acknowledged Atlas database and the report migration in startup logs. Verify the HTTPS readiness endpoint and smoke-test sign-in, invitation, photo upload and private document access from the approved Vercel origin. The existing Render blueprint points at `feature/production-deployment`. Coordinate which approved commit the hosted services will release.

For real iPhone browser Maps, use HTTPS and add the exact scheme, host and port followed by `/*` to the development key's **Websites** restrictions. The previous phone test origin was `https://192.168.12.241:5443/*`. Confirm the active Wi-Fi address first. For native Maps, populate the private `~/.config/leaseguard/maps-ios.xcconfig` and `~/.config/leaseguard/maps-android.key` using the team's restricted keys. Restrict the iOS key to the existing bundle identifier and the Android key to `com.leaseguard.app` and the matching signing SHA-1.

## Submission summary

LeaseGuard supports role-based landlord and tenant workspaces, property and unit management, Firebase authentication, tenant invitations, guided inspections and appointment scheduling. It stores private inspection evidence, compares conditions with Gemini, gives landlords review controls, and publishes an authorized PDF in Documents and Unit History. Maintenance requests include status tracking, Activity and nearby professional search. The desktop and compact web layouts support independent themes and PWA installation.
