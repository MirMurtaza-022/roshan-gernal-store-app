# Khanta

The app was named Roshan Gernal Store before version 2.6. The package name, the file address and the backup mark keep the old name, so that updates and old backups work.

Android credit book. Records stay on the phone and the app works without internet.

- `public/`: app screens. `npm start` opens them in a computer browser.
- `android/`: Android app and `build.sh`.
- `download/`: Vercel project. It downloads the app file and has the payment page for the links in reminders from versions 2.3 to 2.6. `make-site.sh` collects the files to publish.
- Google Drive backup: `public/drive.js` decides when, `Drive.java` talks to Google. Each user connects their own account, and the app sees only its own hidden folder there. Google knows the app by the package name and the signing key (Google Cloud project `khanta`). `android/libs.txt` has the parts of Google's sign-in library with checksums.
- `npm test`: checks money, phone number, reminder and backup logic.

The signing key is not in this repository. Every update must use the same key, or phones refuse the update.
For each update, increase `VERSION_CODE` in `android/build.sh` and add the version at the top of `download/update.json`. Installed apps read that list and show an update message.
