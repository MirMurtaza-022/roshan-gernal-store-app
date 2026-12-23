# Roshan Gernal Store app

Android credit book. Records stay on the phone and the app works without internet.

- `public/`: app screens. `npm start` opens them in a computer browser.
- `android/`: Android app and `build.sh`.
- `download/`: Vercel project that only downloads the app file.
- `npm test`: checks money, phone number, reminder and backup logic.

The signing key is not in this repository. Every update must use the same key, or phones refuse the update.
For each update, increase `VERSION_CODE` in `android/build.sh`.
