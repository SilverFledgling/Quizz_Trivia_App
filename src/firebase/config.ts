import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getDatabase, Database } from "firebase/database";
import { getAnalytics } from "firebase/analytics";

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

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize services with error handling
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Initialize Realtime Database with proper error handling
let realtimeDb: Database;
try {
  realtimeDb = getDatabase(app);
  console.log('✅ Firebase Realtime Database initialized successfully');
  console.log('🔗 Database URL:', firebaseConfig.databaseURL);
} catch (error) {
  console.error('❌ Failed to initialize Realtime Database:', error);
  console.log('🔧 Trying alternative initialization...');

  // Try with default region
  try {
    realtimeDb = getDatabase(app, "https://quizztriviaapp-default-rtdb.asia-southeast1.firebasedatabase.app/");
    console.log('✅ Realtime Database initialized with fallback URL');
  } catch (fallbackError) {
    console.error('❌ Fallback initialization also failed:', fallbackError);
    throw fallbackError;
  }
}

export { realtimeDb };

// Initialize Analytics (optional)
let analytics;
try {
  if (typeof window !== 'undefined') {
    analytics = getAnalytics(app);
  }
} catch (error) {
  console.warn('Analytics not available:', error);
}
export { analytics };
