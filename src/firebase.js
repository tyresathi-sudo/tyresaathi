import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { 
  getAuth, 
  initializeAuth, 
  indexedDBLocalPersistence, 
  browserLocalPersistence 
} from "firebase/auth";
import { getStorage } from "firebase/storage";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDgvUowdRyc6CIsKKSHqJHyNQnFsWQ1h_U",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "tyresathi-93306.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "tyresathi-93306",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "tyresathi-93306.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "71107233578",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:71107233578:web:b662874092abc23bd54053",
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Enable Firebase App Check (reCAPTCHA v3) when VITE_RECAPTCHA_SITE_KEY is configured
const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
if (typeof window !== "undefined" && recaptchaSiteKey) {
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn("App Check initialization notice:", err);
  }
}

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

// Configure Auth with multi-layer persistence (IndexedDB + LocalStorage) for reliable Android APK & Web session retention
let authInstance;
try {
  authInstance = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence]
  });
} catch {
  authInstance = getAuth(app);
}

export const auth = authInstance;
export const storage = getStorage(app);
export default app;
