// Interface language: English + Arabic (RTL). Lesson content stays in the
// language of the uploaded material.
const S = {
  en: {
    appTag: 'The ultimate revision classroom',
    yourName: 'Your first name or nickname', join: "Let's go!", joining: 'Joining…',
    joinTitle: 'Join the revision adventure', badLink: 'This link is not valid. Please ask your teacher for the joining link.',
    sessionClosed: 'This revision session has ended or is closed. Ask your teacher for a new link.',
    waiting: 'Waiting for your teacher to start the revision adventure!', joined: 'students have joined', hi: 'Hi',
    paused: 'Paused', pausedMsg: 'Your teacher paused the game. Eyes on the teacher!',
    waitQ: 'Get ready… your teacher will show the next question.', waitStart: 'Read the question. Your teacher will start answering soon.',
    send: 'Send answer', sent: 'Answer sent! Wait for your teacher.', locked: 'Answers are locked.',
    correct: 'Correct!', wrong: 'Not quite!', answerWas: 'Correct answer', explanation: 'Why?', hint: 'Hint',
    points: 'points', stars: 'stars', question: 'Question', of: 'of', game: 'Game', next: 'Next game coming…',
    leaderboard: 'Leaderboard', you: 'You', team: 'Team', typeHere: 'Type your answer…', reset: 'Clear',
    ended: 'Revision complete!', wellDone: 'Well done', yourScore: 'Your score', badges: 'Your badges', certificate: 'Certificate of Achievement',
    printCert: 'Print my certificate', thanks: 'Thank you for joining!', offline: 'Reconnecting…', online: 'Connected',
    tapWrong: 'Tap the wrong word', fixWord: 'Correct word (optional)', tapLeft: 'Tap a word, then its meaning', allMatched: 'All matched!',
    flips: 'Flips', found: 'Found', teacherMarks: 'Your teacher will mark this.', partial: 'Good try!', timeLeft: 'Time',
    gems: 'gems', doorOpen: 'The door is open!', bossHp: 'Dragon energy', yourCar: 'Your car', finish: 'Finish',
    surprise: { double: 'DOUBLE POINTS!', star: 'BONUS STAR!', bonus: 'BONUS +5 for everyone who answers!', hint: 'FREE HINT!' },
    lang: 'العربية', nameTaken: 'Please type a name (1–20 letters).', certLine: 'has completed the revision session', level: 'Level',
  },
  ar: {
    appTag: 'فصل المراجعة الممتع',
    yourName: 'اسمك الأول أو لقبك', join: 'هيا بنا!', joining: 'جارٍ الانضمام…',
    joinTitle: 'انضم إلى مغامرة المراجعة', badLink: 'هذا الرابط غير صالح. اطلب رابط الانضمام من معلمتك.',
    sessionClosed: 'انتهت جلسة المراجعة أو أُغلقت. اطلب رابطًا جديدًا من معلمتك.',
    waiting: 'بانتظار معلمتك لبدء مغامرة المراجعة!', joined: 'طالبًا انضموا', hi: 'مرحبًا',
    paused: 'متوقف مؤقتًا', pausedMsg: 'أوقفت المعلمة اللعبة مؤقتًا. انتبه للمعلمة!',
    waitQ: 'استعد… ستعرض المعلمة السؤال التالي.', waitStart: 'اقرأ السؤال. ستبدأ المعلمة الإجابة قريبًا.',
    send: 'أرسل الإجابة', sent: 'تم إرسال إجابتك! انتظر المعلمة.', locked: 'الإجابات مغلقة.',
    correct: 'إجابة صحيحة!', wrong: 'ليست صحيحة!', answerWas: 'الإجابة الصحيحة', explanation: 'لماذا؟', hint: 'تلميح',
    points: 'نقطة', stars: 'نجوم', question: 'سؤال', of: 'من', game: 'لعبة', next: 'اللعبة التالية قادمة…',
    leaderboard: 'لوحة المتصدرين', you: 'أنت', team: 'الفريق', typeHere: 'اكتب إجابتك…', reset: 'مسح',
    ended: 'اكتملت المراجعة!', wellDone: 'أحسنت', yourScore: 'نتيجتك', badges: 'أوسمتك', certificate: 'شهادة إنجاز',
    printCert: 'اطبع شهادتي', thanks: 'شكرًا لانضمامك!', offline: 'جارٍ إعادة الاتصال…', online: 'متصل',
    tapWrong: 'اضغط على الكلمة الخطأ', fixWord: 'الكلمة الصحيحة (اختياري)', tapLeft: 'اضغط على كلمة ثم على معناها', allMatched: 'تمت المطابقة!',
    flips: 'قلبات', found: 'وجدت', teacherMarks: 'ستصحح المعلمة هذه الإجابة.', partial: 'محاولة جيدة!', timeLeft: 'الوقت',
    gems: 'جواهر', doorOpen: 'فُتح الباب!', bossHp: 'طاقة التنين', yourCar: 'سيارتك', finish: 'النهاية',
    surprise: { double: 'نقاط مضاعفة!', star: 'نجمة إضافية!', bonus: '+5 لكل من يجيب!', hint: 'تلميح مجاني!' },
    lang: 'English', nameTaken: 'اكتب اسمًا (من 1 إلى 20 حرفًا).', certLine: 'أكمل جلسة المراجعة', level: 'المستوى',
  },
};

let lang = localStorage.getItem('rp-lang') || 'en';
export const getLang = () => lang;
export function setLang(l) {
  lang = S[l] ? l : 'en';
  localStorage.setItem('rp-lang', lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
export function t(k) {
  const parts = k.split('.');
  let v = S[lang];
  for (const p of parts) v = v && v[p];
  if (v == null) { v = S.en; for (const p of parts) v = v && v[p]; }
  return v == null ? k : v;
}
setLang(lang);
