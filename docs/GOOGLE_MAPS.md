# Google Maps setup and review

Use a billing-enabled Google Cloud project. In **APIs & Services → Library**, enable **Places API (New)**, **Maps JavaScript API**, **Maps SDK for iOS**, and **Maps SDK for Android**. In **Credentials → Create credentials → API key**, create a separate key for each row. Under **API restrictions**, choose **Restrict key** and select only the listed API.

| Setting | Application restriction | API restriction and deployment |
| --- | --- | --- |
| GOOGLE_PLACES_SERVER_KEY | IP addresses. Enter the public outbound IPs or CIDRs of the Django deployment, available in the Render service's **Connect → Outbound** tab. Use a separate development key restricted to your local public egress IP. | Places API (New). Set in the backend runtime environment or ignored root .env, then restart Django. |
| VITE_GOOGLE_MAPS_KEY | Websites. Production referrer `https://leaseguard-five.vercel.app/*`. Add an exact custom host if used. Use a separate development key for `http://localhost:5173/*`, `http://127.0.0.1:5173/*` and the local preview port if needed. | Maps JavaScript API. Set in Vercel's frontend build environment or frontend/web/.env.local and rebuild. The website and installed PWA use the same origin. |
| GOOGLE_MAPS_IOS_KEY | iOS apps. Use the signed target's bundle identifier. The checked-in target resolves to `org.reactjs.native.example.frontend`. | Maps SDK for iOS. Supply as an Xcode build setting through a private xcconfig or pass `GOOGLE_MAPS_IOS_KEY="$GOOGLE_MAPS_IOS_KEY"` to xcodebuild. This expands the Info.plist entry. |
| GOOGLE_MAPS_ANDROID_KEY | Android apps. Package `com.leaseguard.app` with the SHA-1 of the signing certificate. Run `./gradlew :app:signingReport` for debug. Use the Play **app signing** SHA-1 for Play releases and a separate key for local builds. | Maps SDK for Android. Export in the Gradle build environment before building the APK or AAB. |

Review quotas per API and set budget alerts before enabling production traffic. Quotas limit requests. Budget alerts report spending without stopping requests. Autocomplete uses a debounced session ending in Place Details. Searching repair businesses makes one Text Search (New) request with the selected category and radius centered at the saved rental. Results are filtered by straight-line distance. Ratings, phone, website and opening hours can trigger higher billing tiers. The first page returns up to 20 candidates. Directions open Google Maps via URL. This flow requires neither Geocoding API nor Routes API.

## Run locally

1. Follow the repository setup for Firebase, Django and a development MongoDB replica set. Install requirements into a local virtual environment. Run `python manage.py migrate`, then `python manage.py runserver`. The new property field defaults to an empty place ID. The application resolves locations when a manager confirms an address.
2. In frontend use Node 22.13+ and `npm ci`. For web, set `VITE_API_BASE_URL=http://127.0.0.1:8000/api` and the browser key in frontend/web/.env.local, configure the local frontend origin on the API, then run `npm run web`. For production preview run `npm run build:web && npm run preview:web`.
3. For native, use the repository's API configuration scripts. Install iOS dependencies with `cd frontend/ios && pod install`, then build frontend.xcworkspace with the iOS key. For Android configure ANDROID_HOME, export the Android key, and run `npm run android` from frontend.
4. Sign in as a landlord, use Add property, choose a suggested address and save the first unit. On mobile open View all properties and switch to Map view. On desktop open Properties, search, select a card and select its marker. For an older rental use Edit property, type in Street address, select the correct suggestion, verify the fields and save.
5. Submit a tenant maintenance request with a description and zero or more photos. As the managing landlord open the request and Find professionals, select a category and radius, and choose Search nearby. Desktop Activity displays saved status events. The app requests no device location for these flows.

## Native development keys on macOS

Create two private files outside the checkout. The following commands preserve existing contents.

```sh
mkdir -p "$HOME/.config/leaseguard"
(umask 077 && touch "$HOME/.config/leaseguard/maps-ios.xcconfig" "$HOME/.config/leaseguard/maps-android.key")
chmod 600 "$HOME/.config/leaseguard/maps-ios.xcconfig" "$HOME/.config/leaseguard/maps-android.key"
```

Open the files in a local editor. In `maps-ios.xcconfig`, enter `GOOGLE_MAPS_IOS_KEY = ` followed by the iOS key. In `maps-android.key`, enter only the Android key on one line. Use the following commands from `frontend` for debug builds. Xcode reads the additional settings file alongside the existing CocoaPods configuration. Gradle reads the Android key from its process environment.

```sh
xcodebuild -quiet -workspace ios/frontend.xcworkspace -scheme frontend \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -xcconfig "$HOME/.config/leaseguard/maps-ios.xcconfig" build

(cd android && GOOGLE_MAPS_ANDROID_KEY="$(cat "$HOME/.config/leaseguard/maps-android.key")" ./gradlew :app:assembleDebug)
```

For a physical phone using the mobile website, authorize the exact HTTPS development origin (including its port, followed by `/*`) on the development **browser** key. The website and its installed PWA share this restriction. Use a locally trusted certificate for the Mac's current LAN address. The server-side Places key uses the Mac's public outbound address.

## Hosted backend review from port 5173

From this branch's frontend directory, run:

```sh
cd /Users/devmondal/LeaseGuard-maps/frontend
VITE_API_BASE_URL=https://leaseguard-api-dyrb.onrender.com/api npm run web -- --port 5173
```

Store your development browser key in the ignored `frontend/web/.env.local` file as `VITE_GOOGLE_MAPS_KEY`. Use port 5173 once it is free. Add the exact local origin to Render's `WEB_ALLOWED_ORIGINS` if it is missing. Keep any existing origins.

The Render service must run this branch's backend changes before a hosted review can exercise address suggestions and confirmation, saved point lookup, nearby professionals, the expanded property address and place ID, or zero-photo submission and the updated maintenance history. With approval to deploy, run the committed Django migrations against the intended database, set `GOOGLE_PLACES_SERVER_KEY` in the Render service's **Environment** settings, then deploy that backend revision. Set `VITE_GOOGLE_MAPS_KEY` in Vercel's **Environment Variables** for the appropriate environment and rebuild that frontend. Vite embeds the browser key at build time. Use the development Django configuration above for these workflows before the hosted backend is updated.

## Data and deployment

The property stores the landlord-confirmed address and place ID. MongoDB keeps coordinates in the separate property_map_points collection with a 29-day TTL. Reads exclude expired entries. The application never stores professional results, and the PWA caches its public shell only. Ensure database backups and exports exclude the transient coordinate collection. Keep the Google Maps logo, attribution and provider links visible. Before release verify the application's publicly accessible terms and privacy disclosures meet the applicable Google Maps terms.

See [Places data and attribution policies](https://developers.google.com/maps/documentation/places/web-service/policies), [API security best practices](https://developers.google.com/maps/api-security-best-practices) and [Text Search field masks and pricing](https://developers.google.com/maps/documentation/places/web-service/text-search).
