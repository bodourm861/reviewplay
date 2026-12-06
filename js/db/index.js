import { FIREBASE_CONFIG } from '../config.js';

let instance = null;

async function relayAvailable() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 900);
    const r = await fetch('/__relay/ping', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    return r.ok && (await r.text()) === 'reviewplay-relay';
  } catch { return false; }
}

// Picks the backend: Firebase when configured, the local test relay when the
// page is served by tools/relay-server.mjs, otherwise single-computer demo mode.
export async function getDB() {
  if (instance) return instance;
  if (FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.databaseURL) {
    const { createFirebaseDB } = await import('./firebase.js');
    instance = await createFirebaseDB();
  } else if (await relayAvailable()) {
    const { createRelayDB } = await import('./relay.js');
    instance = createRelayDB();
  } else {
    const { createLocalDB } = await import('./local.js');
    instance = createLocalDB();
  }
  await instance.init();
  return instance;
}
