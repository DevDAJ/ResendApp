import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { doc, getFirestore, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { getFunctions, httpsCallable, type Functions } from "firebase/functions";
import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { getStorage, type FirebaseStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
};

type Firebase = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
  storage: FirebaseStorage;
};

let instance: Firebase | null = null;

/**
 * Lazily initialise Firebase so the prerendered SPA shell can import this
 * module in Node without touching browser-only APIs.
 */
export function getFirebase(): Firebase {
  if (typeof window === "undefined") {
    throw new Error("Firebase can only be used in the browser.");
  }

  if (!instance) {
    const app = initializeApp(firebaseConfig);
    instance = {
      app,
      auth: getAuth(app),
      db: getFirestore(app),
      functions: getFunctions(app, "us-central1"),
      storage: getStorage(app),
    };
  }

  return instance;
}

export type SendEmailData = {
  to: string;
  subject: string;
  text: string;
  attachments: { path: string; name: string }[];
};

export function sendEmail(data: SendEmailData) {
  const callable = httpsCallable<SendEmailData, { id: string }>(
    getFirebase().functions,
    "sendEmail",
  );
  return callable(data);
}

async function savePushToken(token: string) {
  const { auth, db } = getFirebase();
  await setDoc(doc(db, "pushTokens", token), {
    uid: auth.currentUser!.uid,
    createdAt: serverTimestamp(),
  });
}

export async function enablePush(): Promise<"enabled" | "denied" | "unsupported"> {
  if (!("Notification" in window)) {
    return "unsupported";
  }

  // Ask before any other await: Safari only allows the prompt directly inside the click.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return "denied";
  }
  if (!(await isSupported())) {
    return "unsupported";
  }

  const { app } = getFirebase();
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(app), {
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });
  await savePushToken(token);
  return "enabled";
}

export async function refreshPushToken(): Promise<void> {
  try {
    if (
      !("Notification" in window) ||
      !(await isSupported()) ||
      Notification.permission !== "granted"
    ) {
      return;
    }

    const { app, auth } = getFirebase();
    if (!auth.currentUser) {
      return;
    }

    const registration = await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(app), {
      vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    await savePushToken(token);
  } catch (cause) {
    console.warn("Could not refresh push token.", cause);
  }
}
