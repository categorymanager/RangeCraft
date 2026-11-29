import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { Store } from './store';

// Uses Application Default Credentials (automatic on Google Cloud; locally set GOOGLE_APPLICATION_CREDENTIALS).
function adminApp() {
  return getApps()[0] ?? initializeApp({ projectId: firebaseConfig.projectId });
}

export function createFirestoreStore(): Store {
  const db = getFirestore(adminApp(), firebaseConfig.firestoreDatabaseId);
  return {
    run: (fn) => db.runTransaction((t) => fn({
      get: async (p) => {
        const snap = await t.get(db.doc(p));
        return snap.exists ? (snap.data() as Record<string, any>) : null;
      },
      set: (p, d) => { t.set(db.doc(p), d, { merge: true }); },
    })),
  };
}

export interface AuthedUser { uid: string; email: string; emailVerified: boolean; name: string }

export async function verifyIdToken(token: string): Promise<AuthedUser> {
  const d = await getAuth(adminApp()).verifyIdToken(token);
  return { uid: d.uid, email: d.email || '', emailVerified: Boolean(d.email_verified), name: (d as any).name || '' };
}
