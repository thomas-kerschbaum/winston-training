/* =========================================================================
   Winston Training — cloud sync configuration
   -------------------------------------------------------------------------
   Fill this in ONCE to enable syncing the training log across devices.
   It is safe to commit these values to a public repo — Firebase web config
   is not a secret. Access is controlled by (a) anonymous sign-in and
   (b) your private "family code", enforced by the database rules below.

   SETUP (about 5 minutes — do this once):
   1. Go to https://console.firebase.google.com and click "Add project".
      Name it anything (e.g. "winston-training"). You can skip Analytics.
   2. In the left sidebar: Build → Realtime Database → Create Database.
      Pick a location, then start in "locked mode" (we set rules below).
   3. In the Realtime Database "Rules" tab, paste EXACTLY this and Publish:

        {
          "rules": {
            "rooms": {
              "$room": {
                ".read": "auth != null",
                ".write": "auth != null"
              }
            }
          }
        }

   4. In the sidebar: Build → Authentication → Get started →
      Sign-in method → enable "Anonymous".
   5. Click the gear (Project settings) → scroll to "Your apps" →
      click the web icon "</>" → register an app (nickname anything).
      Firebase shows a `firebaseConfig = { ... }` object.
      Copy those values into the object below (replace every PASTE_... line).
   6. Save this file, upload to GitHub, and open the app. Go to the ⚙️ Sync
      screen, generate or enter a family code, and share that code with the
      people you want contributing. That's it.

   To turn syncing OFF entirely, leave the apiKey as "PASTE_...". The app
   then runs fully local (each device separate), exactly as before.
   ========================================================================= */

window.WINSTON_FIREBASE = {
  apiKey: "AIzaSyCJtRoT38LwI-CZXWt_dbGHScMi7p-_B3o",
  authDomain: "winston-training-4dd64.firebaseapp.com",
  databaseURL: "https://winston-training-4dd64-default-rtdb.firebaseio.com",
  projectId: "winston-training-4dd64",
  storageBucket: "winston-training-4dd64.firebasestorage.app",
  messagingSenderId: "76827542455",
  appId: "1:76827542455:web:0873dc5f105d8eb617de32"
};
