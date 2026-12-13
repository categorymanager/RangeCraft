import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json';

// Uses only projectId; verifying Firebase ID tokens needs no IAM roles and works on Starter Tier.
export function adminApp() {
  return getApps().length ? getApp() : initializeApp({ projectId: firebaseConfig.projectId });
}

export interface AuthedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export async function verifyIdToken(token: string): Promise<AuthedUser> {
  const decoded = await getAuth(adminApp()).verifyIdToken(token);
  return {
    uid: decoded.uid,
    email: decoded.email || '',
    emailVerified: Boolean(decoded.email_verified),
    name: (decoded as any).name || '',
  };
}
