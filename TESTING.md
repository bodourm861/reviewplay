# ✅ ReviewPlay – Feature-testing checklist

## How it was tested

| Suite | What it does | Result |
|---|---|---|
| `tests/generator.test.mjs` | Unit tests for extraction analysis and the question generator. Every generated answer key is fed back into the scoring engine. | **27 / 27 passed** |
| `tests/e2e.mjs` | **1 teacher browser + 3 completely separate student browsers** (isolated Chrome contexts, one at phone size). They talk through a real HTTP/SSE real-time server that enforces the same read/write rules as `database.rules.json`. Runs a full session from PDF upload to the end report. | **100 / 100 passed** |
| `tests/e2e-games.mjs` | **Every one of the 21 activities** in one session, from a Word (.docx) upload. Team mode, Arabic interface, writing task marked by the teacher, 50:50, Ask the Class, Spin, Jeopardy and Mystery Box picking. | **55 / 55 passed** |
| Demo-mode smoke test | PowerPoint upload. Teacher tab and student tab on one computer with no server. | Passed |
| Extraction test | The same revision sheet as TXT, PDF, DOCX and PPTX, run through the in-browser extractors. TXT, PDF and DOCX give identical results (172 questions, 1 flagged). | Passed |

Screenshots from the runs are in `tests/screenshots/` and `tests/screenshots/games/`.

## Final acceptance criteria

| # | Criterion | Status | Evidence |
|---|---|---|---|
| 1 | I can upload my existing revision materials | ✅ | PDF, DOCX, PPTX and TXT uploaded through the real upload screen in the tests |
| 2 | The website can extract their educational content | ✅ | 7 objectives, 8 vocabulary items, 4 rules, 9 examples, 1 passage, 12 questions, answer key, 8 spelling words and 1 writing task found |
| 3 | It can generate a complete revision session | ✅ | 172 questions, automatic 7-stage plan |
| 4 | It can create multiple genuinely different games | ✅ | 20 games from one sheet. All 21 activities played live. |
| 5 | I can edit and approve the questions | ✅ | Edit, add own question and approve flagged questions were tested |
| 6 | I can save everything in My Revision Library | ✅ | Saved, reopened, report stored under "Previous results" |
| 7 | Students can join from home through a link | ✅* | Unique link, name only. Tested with separate browsers over HTTP. *Firebase mode: see "Please check" below. |
| 8 | I can see students joining in real time | ✅ | Names appear in the teacher lobby live. Waiting room shows the count. |
| 9 | I can monitor their individual answers | ✅ | Each student's actual answer with ✔/✖, plus "still thinking" |
| 10 | I can control the session from my device | ✅ | Every control button was exercised |
| 11 | All student screens synchronise with my controls | ✅ | Same question on all screens, simultaneous NEXT, PREVIOUS, PAUSE, HIDE, SHOW, REVEAL, NEXT ACTIVITY and END |
| 12 | Scores and reports are saved | ✅ | Teacher and student scores identical. Excel file downloaded. Report saved in the library. |
| 13 | Works on mobile devices and computers | ✅* | Phone-size (390×844) and desktop layouts tested in Chrome. *Real iPad and Android devices still need checking: see below. |
| 14 | No paid APIs or subscriptions | ✅ | See FREE-SERVICES.md |
| 15 | Tested with multiple separate student browser sessions | ✅ | 3 isolated student browsers (suite 1) and 2 (suite 2) |

## Teacher control – every button

| Control | Tested | What was verified |
|---|---|---|
| START SESSION | ✅ | First activity appears on all screens. A student's attempt to start the session is **rejected by the server (HTTP 403)**. |
| SHOW / HIDE QUESTION | ✅ | Question appears and disappears on every student screen |
| START ANSWERING / LOCK / UNLOCK | ✅ | After LOCK, a late submission is **rejected by the server** |
| REVEAL HINT | ✅ | Hint appears for everyone |
| REVEAL ANSWER | ✅ | Correct answer stays hidden until clicked: the student browsers never received it, which was checked inside each student's data. Each student then gets right or wrong feedback. |
| SHOW EXPLANATION | ✅ | Included in the reveal |
| RESET QUESTION | ✅ | Answers and points cleared, so students can answer again |
| NEXT / PREVIOUS QUESTION | ✅ | All students move together, with the same question number |
| NEXT / PREVIOUS ACTIVITY, END ACTIVITY, RESET GAME | ✅ | Same link, names and scores kept across all 21 activities |
| PAUSE / RESUME | ✅ | Pause overlay blocks interaction on all screens |
| END SESSION | ✅ | All students get the completion screen and certificate |
| Spin, 50:50, Ask the Class, board picking | ✅ | Wheel lands on the same question everywhere. 50:50 removes options for all students. |

## Security and fairness

| Check | Status |
|---|---|
| Students cannot see future questions or unrevealed answers | ✅ (their browser data contains no answer key before the reveal) |
| Students cannot see other students' answers | ✅ |
| Students cannot advance, reveal, change or reset the session | ✅ (server rejects the write) |
| Duplicate answer submissions prevented | ✅ (server rejects a second answer) |
| Student refresh or reconnect keeps the same identity and score | ✅ |
| Teacher refresh mid-session recovers the Control Room, students and scores | ✅ |
| Teacher-only access to the library and reports | ✅ by rules design. Needs your Firebase check below. |

## ⚠️ Please check on your side (these could not be run in my build environment)

My build environment had **no internet access**. That means:

1. **Firebase live mode** was not run against a real Firebase project. The Firebase adapter (`js/db/firebase.js`) has the same interface as the test server, and the test server enforces the same rules. Even so, please run the **5-minute live check in SETUP.md §9** once, after you set up Firebase.
2. **Photo OCR** (Tesseract.js from the jsDelivr CDN) could not be downloaded, so photo uploads are untested. PDFs with selectable text, Word, PowerPoint and text files are all tested.
3. **Real tablets and phones** (iPad Safari, Android Chrome) were not tested. Phone-size layouts were tested in Chrome only.

## Known limitations (honest list)

- Question generation is **rule-based**, not AI. It works best on structured sheets: word – meaning lists, "Example:" sentences, numbered exercises and an answer key. Free-form prose produces fewer questions. Anything uncertain is flagged rather than guessed. Always skim the bank before class.
- Grammar "mistake" questions are created by changing one word (is↔are, a↔an, has↔have, he goes↔he go, irregular past forms and so on). Rare edge cases are possible, so preview them.
- The Arabic interface covers the whole student room, plus the teacher's navigation and Control Panel buttons. The rest of the teacher screens are in English.
- The PDF report uses the browser's **Save as PDF** print dialog.
- Original uploaded files live in the browser where they were uploaded, because Cloud Storage requires the paid Blaze plan. Use **Export backup** to move your library to another computer. The question banks, games and reports themselves are also copied to your private Firebase area.
