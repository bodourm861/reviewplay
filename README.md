# 🎮 ReviewPlay – The Ultimate Revision Classroom

A free, interactive, **teacher-paced** revision platform.

**Upload material → automatic analysis → automatic question bank and answer key → a collection of games → teacher approval → live session**

You upload a revision sheet (PDF, PowerPoint, Word, photo or text). ReviewPlay pulls out the vocabulary, grammar rules, examples, reading passages, existing questions and answer key. From these it builds a question bank in 16 formats and up to **20 different games**, all from the same material. You review and approve the questions, then paste **one link** into your Microsoft Teams chat. Students type only their first name. From your Control Room you decide when every question, hint, answer and game appears.

Everything runs on free, open-source tools and free tiers. No paid AI, no subscriptions and no credit card.

---

## What's in the box

| Area | What you get |
|---|---|
| **Upload & extraction** | PDF (PDF.js), Word .docx (keeps automatic numbering and tables), PowerPoint .pptx, photos of worksheets (Tesseract OCR), text or pasted text. Several files can be combined into one revision. |
| **Automatic analysis** | Finds learning objectives, vocabulary with meanings, grammar rules, example sentences, reading passages, existing multiple-choice, true/false, circle-the-word, fill-in and comprehension questions, the answer key (even when numbering restarts per exercise), spelling lists and writing tasks. |
| **Question bank** | Multiple choice, true/false, fill in the blank, matching, sentence correction, sentence construction, word order, letter unscramble, find the mistake, reading comprehension, vocabulary, spelling, word clues, memory pairs, word search, crossword and writing tasks. Each question has an answer key, an explanation, a hint, a difficulty level and a learning objective. |
| **Accuracy rule** | Every correct answer comes from your material: the answer key, a definition, an example sentence or a passage sentence. Wrong options are controlled changes that are guaranteed to differ from it. If the material doesn't contain the answer, the question is **flagged for your review** and is not used in games until you approve it. |
| **Question Bank Preview** | Filter, search, preview as a student, edit the wording, change the answer, delete, approve, add your own questions (13 types) and regenerate. |
| **20 games** | Treasure Hunt, Escape the Castle, Spin the Wheel, Millionaire Challenge, Word Detective, Match It, Sentence Builder, Find the Mistake, The Missing Word, True or False Arena, Memory Match, Unscramble Challenge, Grammar Race, Who Wants to Be a Grammar Champion?, Mystery Box, Jeopardy Challenge, Crossword Challenge, Word Search, Correct the Sentence and Final Boss Battle. There is also a Writing Corner marked by the teacher. Each game has its own look and its own mechanics. |
| **Session builder** | The seven stages (Welcome → Warm-up → Explore → Game Zone → Challenge Zone → Final Boss → Results). You can choose any games, reorder them, set the number of questions and the difficulty per game, reuse questions across games, and generate more games without uploading again. |
| **Teacher Control Room** | START, PAUSE, RESUME, SHOW / HIDE QUESTION, START ANSWERING, LOCK / UNLOCK, REVEAL HINT, REVEAL ANSWER, SHOW EXPLANATION, RESET QUESTION, NEXT / PREVIOUS QUESTION, NEXT / PREVIOUS ACTIVITY, END ACTIVITY, RESET GAME and END SESSION. Game extras include Spin, 50:50, Ask the Class and a timer. Keyboard shortcuts and a screen-share mode that hides the answer key are included. |
| **Live monitoring** | Who has joined, who is online, who answered and who is still thinking. You see each student's actual answer with ✔ or ✖, points, correct answers and completion %. There is a live leaderboard you can hide from students, and team scores and bonus points. |
| **Team mode** | Individual, team (2–4 teams, shared out evenly and automatically, editable) or collaborative with no competition. |
| **Rewards** | Points, stars, levels, confetti, gentle sounds, positive-only badges and a printable certificate. Low scores are never shown publicly: the leaderboard shows only the top 5 and each student's own score. |
| **Reports** | Generated automatically at the end and covering all games: totals, participation, completion, class average, best and hardest questions, each student, and objectives mastered or needing revision. Download as Excel or PDF. **"Plan the next revision"** builds a new plan focused on the weak objectives. |
| **My Revision Library** | Stores the original files, extracted text, question bank, games, session plan, your edits, difficulty settings and reports. You can search, filter, open, edit, duplicate, regenerate games, add questions, start a session, view previous results, download a report, delete, and back up or restore. |
| **Languages** | English and Arabic interface with full right-to-left layout. The lesson content stays in the language of your material. |
| **Privacy & security** | Students need no accounts, emails or passwords: they get invisible temporary IDs. The teacher dashboard requires a login. Database rules make sure only the teacher can control or read results, and that students can't see answers before the reveal or each other's answers. There's a "Remove session data" button. |

---

## Quick start (try it in 1 minute, no setup)

1. Download and unzip the project.
2. Serve the folder with any local web server. For example:
   - `npx serve .` (Node.js), or `python -m http.server 8000` (Python).
   - Then open `http://localhost:8000/teacher.html`.
3. You're in **Demo mode**. Everything works, but only between tabs on the same computer. Open the student link in another tab to play both roles.

To invite students **from home through Teams**, follow **[SETUP.md](SETUP.md)**. It takes about 15 minutes, and Firebase is free with no card.

## Files

```
index.html            landing page
teacher.html          Teacher Control Room (library, upload, bank, games, live session, reports)
join.html             Student Revision Room (the link you share)
css/                  design system, teacher and student styles, 20 game themes
js/config.js          ← put your free Firebase settings here
js/analyze.js         content analysis (rule-based, runs in the browser)
js/generate.js        question bank generator
js/games.js           game catalogue, game builder, scoring
js/render.js          question interactions and game scenes
js/host.js            live session engine (teacher side)
js/room.js            Control Room user interface
js/student.js         student app
js/report.js          reports, Excel writer and PDF print view
js/library.js         My Revision Library (IndexedDB + cloud copy)
js/extract.js         PDF / DOCX / PPTX / image extraction
js/db/                real-time backends: firebase.js (live), relay.js (testing), local.js (demo)
vendor/               PDF.js and JSZip (free, open-source, bundled)
database.rules.json   Firebase security rules
firebase.json         Firebase Hosting + rules deployment config
tools/relay-server.mjs  free local real-time test server (Node.js, no dependencies)
tests/                automated tests + screenshots of the test runs
samples/              a Grade 4 revision sheet as TXT, PDF, DOCX and PPTX
```

See **[TESTING.md](TESTING.md)** for the completed feature-testing checklist and **[FREE-SERVICES.md](FREE-SERVICES.md)** for every free service and its limits.
