// PRODUCTION adapter: Firebase Realtime Database + Firebase Authentication
// (both included in the free Spark plan). Loaded from Google's free CDN.
import { FIREBASE_CONFIG, FIREBASE_SDK_VERSION } from '../config.js';

const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;

export async function createFirebaseDB() {
  const [{ initializeApp }, A, D] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-database.js`),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = A.getAuth(app);
  const db = D.getDatabase(app);
  const r = p => D.ref(db, p);
  let user = null;
  const toUser = u => u ? { uid: u.uid, email: u.email, anonymous: u.isAnonymous } : null;
  let authReady; const authReadyP = new Promise(res => (authReady = res));
  A.onAuthStateChanged(auth, u => { user = toUser(u); authReady(); });

  return {
    mode: 'firebase', TS: D.serverTimestamp(), teacherAuthRequired: true,
    async init() { await authReadyP; },
    onAuth(cb) { return A.onAuthStateChanged(auth, u => cb(toUser(u))); },
    async teacherSignIn(email, pw) {
      await A.setPersistence(auth, A.browserLocalPersistence);
      const c = await A.signInWithEmailAndPassword(auth, email, pw); return toUser(c.user);
    },
    async teacherSignUp(email, pw) {
      await A.setPersistence(auth, A.browserLocalPersistence);
      const c = await A.createUserWithEmailAndPassword(auth, email, pw); return toUser(c.user);
    },
    async resetPassword(email) { await A.sendPasswordResetEmail(auth, email); },
    async signOut() { await A.signOut(auth); },
    async studentSignIn() {
      // Session persistence = each browser tab is its own student and survives a refresh.
      await A.setPersistence(auth, A.browserSessionPersistence);
      if (auth.currentUser && auth.currentUser.isAnonymous) return auth.currentUser.uid;
      const c = await A.signInAnonymously(auth); user = toUser(c.user); return c.user.uid;
    },
    currentUser() { return user; },
    async get(p) { const s = await D.get(r(p)); return s.exists() ? s.val() : null; },
    async set(p, v) { await D.set(r(p), v); },
    async update(p, obj) { await D.update(r(p), obj); },
    async remove(p) { await D.remove(r(p)); },
    async create(p, v) {
      // Write-once: the security rules also reject a second write (!data.exists()).
      try {
        const res = await D.runTransaction(r(p), cur => (cur === null ? v : undefined), { applyLocally: false });
        return res.committed;
      } catch (e) { console.warn('create rejected', p, e.message); return false; }
    },
    on(p, cb) { return D.onValue(r(p), s => cb(s.exists() ? s.val() : null), e => console.warn('listen denied', p, e.message)); },
    onDisconnect(p, obj) { D.onDisconnect(r(p)).update(obj); },
    onConnection(cb) { return D.onValue(r('.info/connected'), s => cb(!!s.val())); },
  };
}
