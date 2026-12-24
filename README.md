# Khanta

The app was named Roshan Gernal Store before version 2.6. The package name, the file address and the backup mark keep the old name, so that updates and old backups work.

Android credit book. Records stay on the phone and the app works without internet.

- `public/`: app screens. `npm start` opens them in a computer browser.
- `android/`: Android app and `build.sh`.
- `download/`: Vercel project. It downloads the app file and has the payment page that reminder links open. `make-site.sh` collects the files to publish. Publish the page before an app that needs it.
- `npm test`: checks money, phone number, reminder and backup logic.

The signing key is not in this repository. Every update must use the same key, or phones refuse the update.
For each update, increase `VERSION_CODE` in `android/build.sh` and add the version at the top of `download/update.json`. Installed apps read that list and show an update message.
