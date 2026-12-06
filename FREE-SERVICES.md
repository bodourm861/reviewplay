# 💸 Free services and libraries used by ReviewPlay

Nothing here needs a payment method, a subscription or credits. No paid AI API (OpenAI, Claude, etc.) is used anywhere. Question generation runs in the browser.

| Service / library | Used for | Cost | Free-tier limits that matter |
|---|---|---|---|
| **Firebase Realtime Database** (Spark plan) | Live sync: teacher controls, waiting room, answers, scores | Free | **100 simultaneous connections** (one per open student or teacher tab, enough for a class of about 90). About **1 GB stored**. About **360 MB/day downloaded** (about 10 GB/month). A 30-student session uses only a few MB. If a limit is reached, Firebase pauses the database until the limit resets. It never charges you, because Spark has no billing. |
| **Firebase Authentication** (Spark) | Teacher email/password login. Invisible anonymous IDs for students. | Free | Email/password and anonymous sign-in are free on Spark. |
| **Firebase Hosting** (Spark) | Your public website address (`…web.app`) | Free | 10 GB storage, 360 MB/day transfer. The whole site is about 2 MB, and each student downloads it once per session. |
| GitHub Pages *(alternative host)* | Website hosting | Free | 1 GB site size, soft limit of 100 GB/month transfer |
| **IndexedDB** (built into every browser) | My Revision Library: original files, banks, games, reports | Free | Limited by the device's free disk space, usually several GB. Shown on the library page. Use **Export backup** to keep a copy. |
| **PDF.js** v6 (Mozilla, Apache-2.0) | Reading PDF booklets | Free, bundled in `/vendor` | — |
| **JSZip** v3 (MIT) | Opening .docx and .pptx files. Writing the Excel reports. | Free, bundled in `/vendor` | — |
| **Tesseract.js** v5 (Apache-2.0) | OCR for photos of worksheets and scanned PDF pages | Free, loaded from jsDelivr (free CDN) | Runs on the teacher's device. A photo takes about 10–30 seconds. The language data (about 10 MB) downloads once. |
| **Firebase JS SDK** 10.12 | Talking to Firebase | Free, loaded from Google's gstatic CDN | — |
| Google Fonts (Nunito, Tajawal) | Typography | Free | If blocked, system fonts are used. |
| Browser print → "Save as PDF" | PDF reports and certificates | Free, built into browsers | Handles Arabic names correctly |
| Web Audio API | Small sound effects | Free, built in | — |
| Node.js + `tools/relay-server.mjs` | Optional local test server (no dependencies) | Free | Testing or school-network use only. Data is kept in memory. |
| Playwright (Apache-2.0) | Automated tests (optional, for developers) | Free | — |

### Deliberately NOT used
- **Cloud Storage for Firebase.** Since Oct 2024, every Cloud Storage bucket requires the paid Blaze plan. That's why original uploaded files are stored in your browser, not in the cloud.
- **Paid AI APIs.** Not used. Question generation is rule-based, so it never invents answers. Anything it cannot confirm from your material is flagged for you.
