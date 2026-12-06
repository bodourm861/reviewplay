# 🚀 ReviewPlay – Setup, free deployment and daily use

Total time: about 15 minutes, once. Everything below uses the **free Firebase Spark plan**. It **never asks for a payment method**. If Firebase ever shows an "Upgrade" or "Blaze" button, you don't need it: just ignore it.

---

## 1. Create your free Firebase project (5 min)

1. Go to **https://console.firebase.google.com** and sign in with any Google account.
2. Click **Create a project** (or **Add project**). Name it, for example `reviewplay-msnoor`. Google Analytics is optional; you can turn it off.
3. The project starts on the **Spark (no-cost)** plan. Leave it that way.

## 2. Turn on sign-in (2 min)

1. In the left menu, open **Build → Authentication → Get started**.
2. Open the **Sign-in method** tab and enable:
   - **Email/Password**. This is for you, the teacher.
   - **Anonymous**. This lets students join with just a name, with no email or password.

## 3. Create the real-time database (3 min)

1. Open **Build → Realtime Database → Create database**.
2. Pick the location closest to you (for example *europe-west1*), then choose **Start in locked mode**.
3. Open the **Rules** tab. Delete everything there and paste the full contents of the file **`database.rules.json`** from this project. Click **Publish**.
   *(If you deploy with the Firebase command line in step 5, the rules are uploaded for you automatically.)*

> ⚠️ Use **Realtime Database**, not "Cloud Firestore", and do **not** set up "Storage". Cloud Storage now requires the paid Blaze plan. ReviewPlay doesn't need it: your original files stay in your browser's library.

## 4. Connect the website to your project (2 min)

1. Click the ⚙️ gear icon → **Project settings**. Under **Your apps**, click the **Web** icon `</>` and register an app (any nickname). You don't need Firebase Hosting for this step.
2. Firebase shows a `firebaseConfig` block. Copy these five values into **`js/config.js`**:

```js
export const FIREBASE_CONFIG = {
  apiKey: "AIza…",
  authDomain: "reviewplay-msnoor.firebaseapp.com",
  databaseURL: "https://reviewplay-msnoor-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "reviewplay-msnoor",
  appId: "1:123…:web:abc…"
};
```

If `databaseURL` is missing from the block, copy it from the top of the **Realtime Database** page.
*(These values are not secret passwords: they only identify your project. Your security rules protect the data.)*

## 5. Put the website online for free

### Option A – Firebase Hosting (recommended, free on Spark)
You need Node.js (free, from https://nodejs.org) installed once. Then, in a terminal inside the `reviewplay` folder:

```bash
npm install -g firebase-tools
firebase login
firebase use --add          # choose your project
firebase deploy             # uploads the website AND the database rules
```

Your site is now live at **`https://YOUR-PROJECT-ID.web.app`**.
To update it later, edit the files and run `firebase deploy` again.

### Option B – GitHub Pages (also free)
Create a free GitHub repository, upload all the project files and turn on **Settings → Pages** (deploy from the main branch, root folder). Your site is then at `https://YOUR-NAME.github.io/REPO/`.
In this case, publish the database rules by hand, as in step 3.
If you ever see an *"unauthorized domain"* message when signing in, add the GitHub address under **Authentication → Settings → Authorized domains**.

---

## 6. Teacher access

1. Open **`https://YOUR-SITE/teacher.html`**. Bookmark it.
2. The first time, type your email and a password and click **Create teacher account**. After that, use **Sign in**.
3. Your library, sessions and reports are private to your account. If someone else creates an account on your site, they get their own empty space and can never see yours.

## 7. A revision session, step by step

1. **My Revision Library → ➕ New revision.** Drop your PDF, PowerPoint, Word document or worksheet photos (several files are fine). Click **Read my material**.
2. On **"YOUR REVISION SESSION IS READY TO BE CREATED!"**, check what was found. Set the grade, subject, unit, lesson, duration, number of questions, difficulty, number of games and competition mode. Then click **Generate questions & games**.
3. **Question Bank:** questions marked ⚠️ *needs review* had no answer in your material. Add the answer and click **Approve**, or delete them. Edit, preview, add or regenerate anything you like.
4. **Games & Session:** your *Game collection* holds every game the material supports. Add, remove and reorder games in the *Session plan*. Choose how many questions each game has and its difficulty. Click **☑️ Questions** to pick exactly which questions a game uses. Set the welcome message and teams here too.
5. Click **🚀 Launch live session**, then **📋 Copy** the student link and paste it into your **Microsoft Teams chat**.
6. Watch students appear in the waiting room. Click **START SESSION** and lead the lesson from the **Teacher Control Panel**. The keyboard works too: → next · ← back · S show · L lock · R reveal · H hint · P pause.
7. Click **END SESSION**. Students see their completion screen and certificate, and you get the report (Excel or PDF). It is also saved under **📊 Previous results**. Click **🎯 Plan the next revision** to build a follow-up session on the weak objectives.
8. *(Optional)* Click **🗑️ Remove session data** to delete the students' answers from the online database. The report stays in your library.

**Sharing your screen in Teams?** Tick **🖥️ Screen-share mode** so the answer key is hidden on your screen.

**Closed the tab by mistake?** Open `teacher.html` again. Under **🟢 Live / unfinished sessions**, click **Return to Control Room**. Everything continues where you left off.

## 8. Student joining

1. Click the link in Teams. It works on phones, tablets and computers, in any modern browser, with no app to install.
2. Type your **first name or nickname** and press **Let's go!**
3. Wait in the waiting room. The teacher does everything else.

If a student's internet drops, the screen shows "Reconnecting…" and they come back automatically. If they refresh the page, they rejoin as the same student and keep their score.

---

## 9. Testing it yourself before class (5-minute live check)

Use one computer and a phone (or two different browsers, for example Chrome and Edge):
1. Teacher: `teacher.html` → open a revision → **Launch live session**.
2. Student 1: open the link in another browser (or an **incognito/private** window) and join as "Test A".
3. Student 2: open the link on your phone and join as "Test B".
4. Click START → NEXT QUESTION. Both screens show the same question.
5. Answer differently on each screen. The Control Room shows both answers, with ✔/✖.
6. Click REVEAL ANSWER. Each student sees their own feedback.
7. Click NEXT QUESTION, PAUSE, NEXT ACTIVITY and END SESSION. Both screens follow every step.

> Two tabs in the **same** normal browser window share one student identity on purpose. That's how refresh-recovery works. For a second test student, use a different browser, an incognito window or another device.

## 10. For the technically curious: local test server and automated tests

```bash
node tools/relay-server.mjs 8080        # free local real-time server, no installation needed
# open http://localhost:8080/teacher.html – works across several separate browsers on your network

npm install                              # installs Playwright (free) for the automated tests
npx playwright install chromium
npm test                                 # unit tests + 1 teacher / 3 students end-to-end test
npm run test:games                       # every game type, team mode, Arabic, writing marking
```
