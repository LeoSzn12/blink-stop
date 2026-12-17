# Blink Stop

A camera-based staring challenge with Classic, Precision, Endurance, Daily, and optional Surprise modes.
Face landmarks are processed on the device using bundled MediaPipe assets. Scores
stay in local storage; the web release has no Firebase, advertising, or analytics.

## Live website

Play at https://www.playblinkstop.com/. The web game and public policy/support pages were launched and read back on October 10, 2026. Friends can share portrait result cards or direct challenge links; opening a link prepares the challenge and requires an explicit Accept tap before camera access. The iPhone app is on the [App Store](https://apps.apple.com/us/app/blink-stop/id6822026817); versions 1.0 and 1.0.1 shipped in November 2026. See [release/WEB_LAUNCH.md](release/WEB_LAUNCH.md) for verification.

## Run locally

Use Node.js 22 or newer and Python 3:

```sh
npm ci
npm test
python3 -m http.server 4173 --bind 127.0.0.1 --directory www
```

Open http://127.0.0.1:4173. Camera access requires localhost or HTTPS. Choose a mode,
allow the camera, and keep your eyes open during calibration. Camera-denied recovery
instructions appear in the menu. After an online visit finishes installing the
service worker, reload once; the packaged game and policies can then load offline.

## Deploy the website

The existing Vercel project is `blink-stop` in `ankit-patels-projects-7d88a2c4`.
`vercel.json` installs with `npm ci`, builds with `npm run build`, and publishes only
`www`. Generated `vendor/` assets are packaged during the build and must not be
omitted. Feature-branch deployments are protected previews.

The policy/support pages identify Nova Acquisitions LLC and its public contact.
See `release/STORE_SUBMISSION.md` for store disclosures and remaining release checks.
Smoke-test the exact deployment
with a real camera, then verify the game and both policy pages on each public
domain. The previous production deployment is
`dpl_3vMCGMByfsvUy7s3Es3Mkc9t9XkM`; keep it available for rollback.

## Native apps

`www` is also the Capacitor payload. Build it before `npx cap sync`.
See [LAUNCH_QA.md](LAUNCH_QA.md) for device testing, signing, and store requirements.
Headless browser checks verify loading, inference initialization, and layout;
they do not establish blink accuracy on physical phones.

## Surprise and monetization prototype

Surprise Mode requires a clear opt-in, lasts up to 30 seconds, and presents one brief illustrated face at a randomized time. Sound is off by default; the mode disables the other animation effects. The optional bonus preview uses a five-second bundled placeholder with the camera stopped and Skip available. Completion applies an amber theme only for the session. No live ad SDK, ad requests, targeting, or revenue is enabled. `tests/prototype-browser.test.mjs` exercises this flow with synthetic camera/landmark input; physical-device testing is still required.
