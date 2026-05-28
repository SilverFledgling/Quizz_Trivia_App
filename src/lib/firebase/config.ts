// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth, setPersistence, browserLocalPersistence } from "firebase/auth";
import { getFirestore, enableIndexedDbPersistence } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getDatabase } from "firebase/database"; // ✅ ENABLED for multiplayer real-time sync
import { getAnalytics } from "firebase/analytics";
// import { toast } from "react-toastify";

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyCeAfwWLoWKKyd55VzgPd_z0YxE3R8MTvY",
  authDomain: "quizztriviaapp.firebaseapp.com",
  databaseURL: "https://quizztriviaapp-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "quizztriviaapp",
  storageBucket: "quizztriviaapp.firebasestorage.app",
  messagingSenderId: "79078247816",
  appId: "1:79078247816:web:b876ec15f695f09ab93e3d",
  measurementId: "G-3FWXK00W9P"
};

import { getApps, getApp } from "firebase/app";
// Initialize Firebase chỉ 1 lần duy nhất
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firebase services
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence)
  .catch((error) => {
    console.error("Auth persistence error:", error);
  });

export const db = getFirestore(app);
export const storage = getStorage(app);
export const rtdb = getDatabase(app); // ✅ Realtime Database instance for multiplayer

// Optional analytics
let analytics: any = null;
if (typeof window !== "undefined" && window.location.hostname !== "localhost") {
  try {
    analytics = getAnalytics(app);
  } catch (error) {
    console.warn("Analytics not available:", error);
  }
}
export { analytics };

// Initialize offline support for Firestore
let firestoreOfflineInitialized = false;

export async function initializeFirestoreOffline() {
  if (firestoreOfflineInitialized || typeof window === 'undefined') {
    return;
  }

  try {
    await enableIndexedDbPersistence(db);
    console.log('✅ Firestore offline persistence enabled');
  } catch (err: any) {
    if (err.code === 'failed-precondition') {
      console.warn('⚠️ Multiple tabs open, persistence can only be enabled in one tab at a time.');
    } else if (err.code === 'unimplemented') {
      console.warn('⚠️ The current browser does not support offline persistence');
    }
  }

  firestoreOfflineInitialized = true;
}

// Preload data for offline usage - Simplified version
export async function preloadOfflineData() {
  console.log('📦 Offline preload functionality temporarily disabled');
  // Functionality can be re-implemented when offline services are available
}

// Sync pending data when coming back online - Simplified version
export async function syncPendingData() {
  console.log('🔄 Sync functionality temporarily disabled');
  // Functionality can be re-implemented when offline services are available
}

// Connection status monitoring - Simplified version
export function initializeConnectionMonitoring() {
  console.log('🌐 Connection monitoring temporarily disabled');
  // Functionality can be re-implemented when offline services are available
}

// Export simplified Firebase app
export default app;

// Initialize connection monitoring when module loads
if (typeof window !== 'undefined') {
  initializeConnectionMonitoring();
}
