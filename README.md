# Mail

Single-user email PWA. Resend receives mail for your domain, posts an `email.received`
webhook to a Cloud Function, and the function stores the full message in Firestore. The
app reads Firestore directly and sends mail through a callable Cloud Function.

- Frontend: TanStack Start SPA (Vite+, Tailwind v4)
- Hosting: Firebase Hosting (`dist/client`)
- Backend: Firebase Cloud Functions (Node 22), Firestore, Firebase Auth
- Email: Resend

## Setup

1. Install the Firebase CLI and sign in:

   ```bash
   npm i -g firebase-tools
   firebase login
   ```

2. Create a Firebase project, then put its id in `.firebaserc` (replace
   `YOUR_FIREBASE_PROJECT_ID`).

3. Upgrade the project to the Blaze plan (Cloud Functions call Resend).

4. In the Firebase console:
   - Create a Firestore database.
   - Enable Authentication and turn on the Google provider.
   - Enable Firebase Storage (default bucket).

5. Add a Web app to the project and copy its config into `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

   Fill in `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, and
   `VITE_FIREBASE_STORAGE_BUCKET`.

6. Edit the allowed email address in `firestore.rules` and `storage.rules` (it must match
   `ALLOWED_EMAIL` below). The owner email appears in three places total: `firestore.rules`,
   `storage.rules`, and `functions/.env`.

7. Configure the function parameters:

   ```bash
   cp functions/.env.example functions/.env
   ```

   Fill in `ALLOWED_EMAIL` and `FROM_ADDRESS`, then install and test the functions:

   ```bash
   cd functions
   npm i
   npm test
   ```

8. Store the Resend API key as a function secret:

   ```bash
   firebase functions:secrets:set RESEND_API_KEY
   ```

9. Build and deploy:

   ```bash
   pnpm deploy
   ```

   `pnpm deploy` runs `vp build && firebase deploy` (hosting, functions, Firestore rules
   and indexes, Storage rules).

10. In Resend:
    - Verify your sending domain.
    - Enable receiving and add the MX record Resend gives you.
    - Add a webhook pointing at the deployed `resendWebhook` URL with the
      `email.received` event.

11. Save the webhook signing secret and deploy the functions again:

    ```bash
    firebase functions:secrets:set RESEND_WEBHOOK_SECRET
    firebase deploy --only functions
    ```

## Development

```bash
pnpm dev
```

or `vp dev`.

## Push notifications

Push notifications use Firebase Cloud Messaging with data-only messages handled by the
service worker in `public/sw.js`.

1. In the Firebase console, open Project settings > Cloud Messaging > Web Push certificates
   and generate a key pair. Put the public key in `VITE_FIREBASE_VAPID_KEY` and set
   `VITE_FIREBASE_MESSAGING_SENDER_ID` in `.env.local`.
2. In the app, click "Notify me" on each device you want notifications on.
3. iPhone and iPad: notifications require iOS 16.4 or later and only work after you add the
   app to your Home Screen. Open the app from the Home Screen icon, then tap "Notify me".

To stop notifications on a device, block notifications in that browser's site settings.

## Limits

- Resend free plan: 3,000 emails per month total (received mail counts too), 100 per day.
- Attachments: up to 25 MB total / 10 files per sent email. Received attachments are copied
  to Firebase Storage (Blaze includes 5 GB free, then about $0.026/GB/month). Sent uploads
  are kept in Storage so they stay viewable in Sent.
- Bodies larger than about 900 KB are truncated to fit the Firestore document limit.
