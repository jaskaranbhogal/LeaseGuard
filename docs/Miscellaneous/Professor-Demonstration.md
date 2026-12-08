# Professor demonstration

Open **https://leaseguard-five.vercel.app**. No Vercel account is needed to view
the website; normal LeaseGuard authentication protects private records.

The owner supplies landlord and tenant credentials privately. Never put them in
GitHub, presentation slides, an APK description or a public release. The accounts
are existing synthetic fixtures with normal role permissions, not administrators.
The associated property is **100 Stage 1 Synthetic Test Way**, with a clearly
synthetic unit, approved baseline, guided inspection and maintenance records.
All demonstration photos and AI results are synthetic housing examples.

## iPhone

1. Open the website in **Safari** and sign in.
2. Use Share → **Add to Home Screen**, confirm the name and tap Add.
3. Open LeaseGuard from the home screen.
4. When capturing inspection evidence, allow this website's camera access.
5. Save progress while connected before switching devices.

Native TestFlight/App Store distribution is not included; the existing simulator
app is retained. The owner verified Google sign-in, camera and single-photo upload on a physical
phone browser; the specific OS was not recorded. iPhone home-screen installation
and the corrected multi-photo flow still need a physical-device check.

## Android browser or desktop

Open the website in Chrome (or another compatible modern browser). Use **Install
app** in LeaseGuard or the browser menu if offered. The site also works without
installation. Allow camera access only when you choose a capture workflow.
An internet connection is required for authentication, records, photos and AI.

## Android APK

The owner supplies `LeaseGuard-v1.0.0-android.apk` and its `.sha256` file from the
explicit **Android Release** Actions artifact. Until the stable release is
approved, downloading that artifact requires GitHub sign-in; alternatively, the
owner can transfer the verified APK privately. No stable release has been published.

Verify SHA-256 against the checksum shipped with that exact APK. Open the APK on
Android 7/API 24 or newer. If Android asks to allow installation from the browser
or file manager, review and allow that specific source only if you trust this APK;
disable the permission afterward if desired. A pre-existing debug build has a
different certificate and cannot be updated in place. Preserve/export any needed
debug data before choosing to uninstall it, or use a separate test device.

## Short presentation walkthrough

1. **Tenant:** sign in, view the approved move-in baseline, and open an assigned
   guided inspection. Guided capture is camera-only; capture and accept each room.
2. **Cross-device:** save and finish later, then sign into the same tenant account
   on a second device. Reopen the same inspection and confirm saved photos appear.
   Unsaved previews do not synchronize.
3. Complete the required photos and submit. Submitted evidence becomes locked.
4. **Maintenance:** enter an area and description, attach 5–20 permitted JPEG/PNG
   photos or camera captures, accept each preview, then submit the request.
5. **Landlord:** sign into the landlord account, review the submitted inspection
   and private photo pairs. Use one representative Gemini comparison if desired;
   do not repeatedly consume provider requests during the demonstration.
6. Review the AI advisory and make a human decision. Finalize review, refresh,
   and confirm the decision persists. An existing reviewed synthetic inspection
   is available if provider availability limits a live demonstration.
7. Open the maintenance record as landlord and demonstrate its status workflow.

AI does not determine liability or automatically approve findings. Camera source
labels do not guarantee provenance. Firebase invitation quotas, restricted legacy reset email delivery and physical-device installation/cameras have
separate operational acceptance limits; see [release details](Production-Release-Handoff.md).

After the owner reviews and merges the final PR, switch hosting branch tracking
to main, run the explicit signed release workflow and publish the stable release
only with the owner's approval. Do not include signing material in the handoff.

## Owner physical-device acceptance checklist

Use synthetic records. Keep passwords and email action links private.

- iPhone Safari: select one regular JPEG/PNG photo and one screenshot in maintenance;
  confirm each has an independent review/accept/discard control, then save and refresh.
- Simulate an interrupted upload, reconnect and retry; confirm accepted images remain
  associated with the same draft without duplicate evidence.
- Safari: Share → Add to Home Screen; open the installed app and sign in if needed.
  Grant camera permission, capture/accept a photo, save and reopen the draft.
- If a physical Android device is available: verify the supplied APK checksum,
  install that signed APK, launch, sign in using the existing account, and open the
  same synthetic draft. Emulator tests do not certify physical camera operation.
- One account on two devices: save an assigned inspection, resume it on the second
  device, retrieve the private photographs and submit. Landlord review should retain
  its decision after refresh. Avoid repeated Gemini requests; a stored synthetic
  comparison is available for demonstration.

The owner already confirmed production Google sign-in, single camera capture and
photo upload on iPhone Safari. The owner also confirmed camera access and home-screen installation. Per-photo
review controls and physical Android remain separate acceptance checks; do not mark them passed from browser tests.
