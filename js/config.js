// ============================================================
//  ReviewPlay configuration
// ============================================================
//  1. Create a free Firebase project (Spark plan) – see SETUP.md
//  2. Paste your web-app config values below.
//  While these values are empty, ReviewPlay runs in DEMO MODE:
//  everything works, but only between tabs on the same computer.
// ============================================================

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAxrxmv-UzFs4VUr6azeARm5ko4uXf2m9Y",
  authDomain: "files-c269c.firebaseapp.com",
  databaseURL: "https://files-c269c-default-rtdb.firebaseio.com",          // e.g. https://your-project-default-rtdb.firebaseio.com
  projectId: "files-c269c",
  appId: "1:497936210390:web:7301f36a9beef3884b2c77"
};

// Firebase JavaScript SDK version loaded from Google's free CDN (gstatic.com)
export const FIREBASE_SDK_VERSION = "10.12.2";

// Tesseract.js (free, open-source OCR) used only for photos of worksheets
export const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";

export const APP_NAME = "ReviewPlay";
