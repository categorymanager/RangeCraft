import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureAuthInitialized,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  ContactAdminRecord,
  ContactExternalReplyStatus,
  ContactMessageRecord,
  ContactMessageStatus,
  ContactPrivateNoteRecord,
  ContactReplyRecord,
  ContactTopic,
} from '../types';

export const PRIMARY_CONTACT_ADMIN_EMAIL = 'jzaf666@gmail.com';

export const CONTACT_TOPICS: ContactTopic[] = [
  'Enterprise / custom pricing',
  'SKU range & promo calendar',
  'CSV import / onboarding help',
  'Bug report / support',
  'Partnership',
];

const CONTACT_COOLDOWN_KEY = 'rangecraft_last_contact_submit_ms';
const CONTACT_COOLDOWN_MS = 20_000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isPermissionDenied(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
}

export function generateContactRefCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `#RC-${suffix}`;
}

export function isPrimaryContactAdminEmail(email?: string | null, emailVerified?: boolean): boolean {
  return Boolean(
    emailVerified &&
      email &&
      email.trim().toLowerCase() === PRIMARY_CONTACT_ADMIN_EMAIL
  );
}

export function normalizeContactEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidContactEmail(email: string): boolean {
  const normalized = normalizeContactEmail(email);
  return normalized.length >= 5 && normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

export function getContactCooldownRemainingSeconds(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const last = Number(window.localStorage.getItem(CONTACT_COOLDOWN_KEY) || '0');
    if (!Number.isFinite(last) || last <= 0) return 0;
    const elapsed = Date.now() - last;
    return elapsed < CONTACT_COOLDOWN_MS ? Math.ceil((CONTACT_COOLDOWN_MS - elapsed) / 1000) : 0;
  } catch {
    return 0;
  }
}

function markContactSubmittedNow(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONTACT_COOLDOWN_KEY, String(Date.now()));
  } catch {
    // ignore storage quota errors
  }
}

export function buildFormattedReplyText(
  enquiry: Pick<ContactMessageRecord, 'name' | 'refCode' | 'topic'>,
  replyBody: string
): string {
  const cleanBody = replyBody.trim();
  const firstName = enquiry.name.trim().split(/\s+/)[0] || 'there';
  return [
    `Hi ${firstName},`,
    '',
    cleanBody,
    '',
    `Reference: ${enquiry.refCode} (${enquiry.topic})`,
    'RangeCraft AU Team · Melbourne, Australia',
  ].join('\n');
}

export function buildMailtoReplyHref(
  enquiry: Pick<ContactMessageRecord, 'email' | 'name' | 'refCode' | 'topic'>,
  replyBody: string
): string {
  const subject = `Re: [${enquiry.refCode}] ${enquiry.topic} — RangeCraft AU`;
  const body = buildFormattedReplyText(enquiry, replyBody || 'Thanks for reaching out to RangeCraft AU.');
  return `mailto:${encodeURIComponent(enquiry.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function checkCurrentUserContactAdminStatus(): Promise<{
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
}> {
  await ensureAuthInitialized();
  const current = auth.currentUser;
  if (!current || !current.email || !current.emailVerified) {
    return { isAdmin: false, isPrimaryAdmin: false };
  }
  const emailLower = current.email.trim().toLowerCase();
  if (emailLower === PRIMARY_CONTACT_ADMIN_EMAIL) {
    return { isAdmin: true, isPrimaryAdmin: true };
  }

  try {
    const adminRef = doc(db, 'contactAdmins', emailLower);
    const snap = await getDoc(adminRef);
    const active = snap.exists() && snap.data()?.active === true;
    return { isAdmin: active, isPrimaryAdmin: false };
  } catch {
    return { isAdmin: false, isPrimaryAdmin: false };
  }
}

export interface SubmitContactMessageInput {
  name: string;
  email: string;
  company?: string;
  topic: ContactTopic;
  message: string;
  honeypot?: string;
}

export async function submitContactMessage(
  input: SubmitContactMessageInput
): Promise<ContactMessageRecord> {
  if (input.honeypot && input.honeypot.trim().length > 0) {
    throw new Error('Unable to process this request. Please refresh and try again.');
  }

  const name = input.name.trim().slice(0, 120);
  const email = normalizeContactEmail(input.email).slice(0, 254);
  const company = (input.company || '').trim().slice(0, 160);
  const message = input.message.trim().slice(0, 3000);
  const topic = input.topic;

  if (name.length < 2) {
    throw new Error('Please enter your name (at least 2 characters).');
  }
  if (!isValidContactEmail(email)) {
    throw new Error('Please enter a valid email address so we can reply.');
  }
  if (!CONTACT_TOPICS.includes(topic)) {
    throw new Error('Please choose a valid enquiry topic.');
  }
  if (message.length < 5) {
    throw new Error('Please enter a brief message (at least 5 characters).');
  }

  const waitSec = getContactCooldownRemainingSeconds();
  if (waitSec > 0) {
    throw new Error(`Please wait ${waitSec}s before sending another message.`);
  }

  await ensureAuthInitialized();
  const submitterUid = auth.currentUser ? auth.currentUser.uid : null;
  const id = generateId('msg');
  const refCode = generateContactRefCode();
  const now = new Date().toISOString();

  const payload: Record<string, unknown> = {
    refCode,
    name,
    email,
    topic,
    message,
    status: 'new' as ContactMessageStatus,
    submitterUid,
    replyCount: 0,
    lastReplyBy: 'none',
    externalReplyStatus: 'none' as ContactExternalReplyStatus,
    createdAt: now,
    updatedAt: now,
  };
  if (company.length > 0) {
    payload.company = company;
  }

  const path = `contactMessages/${id}`;
  try {
    await setDoc(doc(db, 'contactMessages', id), payload);
    markContactSubmittedNow();
    return {
      id,
      refCode,
      name,
      email,
      company: company || undefined,
      topic,
      message,
      status: 'new',
      submitterUid,
      replyCount: 0,
      lastReplyBy: 'none',
      externalReplyStatus: 'none',
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    throw err;
  }
}

function mapMessageDoc(id: string, data: Record<string, any>): ContactMessageRecord {
  return {
    id,
    refCode: String(data.refCode || '#RC-0000'),
    name: String(data.name || ''),
    email: String(data.email || ''),
    company: typeof data.company === 'string' && data.company ? data.company : undefined,
    topic: (CONTACT_TOPICS.includes(data.topic) ? data.topic : 'Bug report / support') as ContactTopic,
    message: String(data.message || ''),
    status: (['new', 'in_progress', 'replied', 'archived'].includes(data.status)
      ? data.status
      : 'new') as ContactMessageStatus,
    submitterUid: typeof data.submitterUid === 'string' ? data.submitterUid : null,
    replyCount: Number(data.replyCount || 0),
    lastReplyBy: (['none', 'user', 'admin'].includes(data.lastReplyBy)
      ? data.lastReplyBy
      : 'none') as 'none' | 'user' | 'admin',
    externalReplyStatus: (['none', 'copied', 'sent_externally'].includes(data.externalReplyStatus)
      ? data.externalReplyStatus
      : 'none') as ContactExternalReplyStatus,
    externalReplyAt: typeof data.externalReplyAt === 'string' ? data.externalReplyAt : undefined,
    createdAt: String(data.createdAt || ''),
    updatedAt: String(data.updatedAt || data.createdAt || ''),
  };
}

export async function fetchMyContactMessages(): Promise<ContactMessageRecord[]> {
  await ensureAuthInitialized();
  const current = auth.currentUser;
  if (!current) return [];

  const path = 'contactMessages';
  try {
    const q = query(
      collection(db, 'contactMessages'),
      where('submitterUid', '==', current.uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapMessageDoc(d.id, d.data() as Record<string, any>))
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
    throw err;
  }
}

export async function fetchAllContactMessagesForAdmin(): Promise<ContactMessageRecord[]> {
  await ensureAuthInitialized();
  const path = 'contactMessages';
  try {
    const q = query(
      collection(db, 'contactMessages'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapMessageDoc(d.id, d.data() as Record<string, any>));
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
    throw err;
  }
}

export async function fetchContactReplies(messageId: string): Promise<ContactReplyRecord[]> {
  await ensureAuthInitialized();
  const path = `contactMessages/${messageId}/replies`;
  try {
    const q = query(
      collection(db, 'contactMessages', messageId, 'replies'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        authorRole: data.authorRole === 'admin' ? 'admin' : 'user',
        authorUid: String(data.authorUid || ''),
        authorName: String(data.authorName || ''),
        body: String(data.body || ''),
        createdAt: String(data.createdAt || ''),
      };
    });
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
    throw err;
  }
}

export async function postContactReply(params: {
  messageId: string;
  currentReplyCount: number;
  body: string;
  authorRole: 'user' | 'admin';
  authorName: string;
}): Promise<{ reply: ContactReplyRecord; nextStatus: ContactMessageStatus; updatedAt: string }> {
  await ensureAuthInitialized();
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Please sign in to send a reply.');
  }

  const body = params.body.trim().slice(0, 3000);
  if (body.length < 1) {
    throw new Error('Please type a reply message first.');
  }

  const replyId = generateId('rep');
  const now = new Date().toISOString();
  const safeAuthorName = params.authorName.trim().slice(0, 120) || (params.authorRole === 'admin' ? 'RangeCraft Team' : 'Customer');
  const nextStatus: ContactMessageStatus = params.authorRole === 'admin' ? 'replied' : 'new';

  const parentRef = doc(db, 'contactMessages', params.messageId);
  const replyRef = doc(db, 'contactMessages', params.messageId, 'replies', replyId);
  const batch = writeBatch(db);

  batch.set(replyRef, {
    authorRole: params.authorRole,
    authorUid: current.uid,
    authorName: safeAuthorName,
    body,
    createdAt: now,
  });

  batch.update(parentRef, {
    status: nextStatus,
    replyCount: Math.min(500, Math.max(0, Math.floor(params.currentReplyCount)) + 1),
    lastReplyBy: params.authorRole,
    updatedAt: now,
  });

  const path = `contactMessages/${params.messageId}/replies/${replyId}`;
  try {
    await batch.commit();
    return {
      reply: {
        id: replyId,
        authorRole: params.authorRole,
        authorUid: current.uid,
        authorName: safeAuthorName,
        body,
        createdAt: now,
      },
      nextStatus,
      updatedAt: now,
    };
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    throw err;
  }
}

export async function updateContactMessageStatus(
  messageId: string,
  status: ContactMessageStatus
): Promise<string> {
  await ensureAuthInitialized();
  const now = new Date().toISOString();
  const path = `contactMessages/${messageId}`;
  try {
    await updateDoc(doc(db, 'contactMessages', messageId), {
      status,
      updatedAt: now,
    });
    return now;
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function updateContactExternalReplyStatus(
  messageId: string,
  externalReplyStatus: ContactExternalReplyStatus
): Promise<{ externalReplyAt?: string; updatedAt: string }> {
  await ensureAuthInitialized();
  const now = new Date().toISOString();
  const path = `contactMessages/${messageId}`;
  const patch: Record<string, string> = {
    externalReplyStatus,
    updatedAt: now,
    externalReplyAt: externalReplyStatus === 'none' ? '' : now,
  };
  try {
    await updateDoc(doc(db, 'contactMessages', messageId), patch);
    return {
      externalReplyAt: externalReplyStatus === 'none' ? undefined : now,
      updatedAt: now,
    };
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function deleteContactMessage(messageId: string): Promise<void> {
  await ensureAuthInitialized();
  const path = `contactMessages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'contactMessages', messageId));
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    throw err;
  }
}

export async function fetchContactPrivateNotes(messageId: string): Promise<ContactPrivateNoteRecord[]> {
  await ensureAuthInitialized();
  const path = `contactMessages/${messageId}/privateNotes`;
  try {
    const q = query(
      collection(db, 'contactMessages', messageId, 'privateNotes'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        authorEmail: String(data.authorEmail || ''),
        body: String(data.body || ''),
        createdAt: String(data.createdAt || ''),
      };
    });
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
    throw err;
  }
}

export async function addContactPrivateNote(
  messageId: string,
  body: string
): Promise<ContactPrivateNoteRecord> {
  await ensureAuthInitialized();
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('Verified admin sign-in required.');
  }
  const cleanBody = body.trim().slice(0, 2000);
  if (!cleanBody) {
    throw new Error('Write an internal note before saving.');
  }
  const noteId = generateId('note');
  const now = new Date().toISOString();
  const authorEmail = current.email.trim().toLowerCase();
  const path = `contactMessages/${messageId}/privateNotes/${noteId}`;
  try {
    await setDoc(doc(db, 'contactMessages', messageId, 'privateNotes', noteId), {
      authorEmail,
      body: cleanBody,
      createdAt: now,
    });
    return { id: noteId, authorEmail, body: cleanBody, createdAt: now };
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    throw err;
  }
}

export async function deleteContactPrivateNote(messageId: string, noteId: string): Promise<void> {
  await ensureAuthInitialized();
  const path = `contactMessages/${messageId}/privateNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'contactMessages', messageId, 'privateNotes', noteId));
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    throw err;
  }
}

export async function fetchExtraContactAdmins(): Promise<ContactAdminRecord[]> {
  await ensureAuthInitialized();
  const path = 'contactAdmins';
  try {
    const q = query(collection(db, 'contactAdmins'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        emailKey: d.id,
        email: String(data.email || d.id),
        addedBy: String(data.addedBy || PRIMARY_CONTACT_ADMIN_EMAIL),
        active: Boolean(data.active),
        createdAt: String(data.createdAt || ''),
      };
    });
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
    throw err;
  }
}

export async function addExtraContactAdmin(rawEmail: string): Promise<ContactAdminRecord> {
  await ensureAuthInitialized();
  const email = normalizeContactEmail(rawEmail);
  if (!isValidContactEmail(email)) {
    throw new Error('Please enter a valid admin email address.');
  }
  if (email === PRIMARY_CONTACT_ADMIN_EMAIL) {
    throw new Error('jzaf666@gmail.com is already the unremovable primary owner.');
  }
  const now = new Date().toISOString();
  const path = `contactAdmins/${email}`;
  try {
    await setDoc(doc(db, 'contactAdmins', email), {
      email,
      addedBy: PRIMARY_CONTACT_ADMIN_EMAIL,
      active: true,
      createdAt: now,
    });
    return {
      emailKey: email,
      email,
      addedBy: PRIMARY_CONTACT_ADMIN_EMAIL,
      active: true,
      createdAt: now,
    };
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    throw err;
  }
}

export async function removeExtraContactAdmin(emailKey: string): Promise<void> {
  if (emailKey.trim().toLowerCase() === PRIMARY_CONTACT_ADMIN_EMAIL) {
    throw new Error('Primary break-glass admin jzaf666@gmail.com cannot be removed.');
  }
  await ensureAuthInitialized();
  const path = `contactAdmins/${emailKey}`;
  try {
    await deleteDoc(doc(db, 'contactAdmins', emailKey));
  } catch (err) {
    if (isPermissionDenied(err)) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    throw err;
  }
}
