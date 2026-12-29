import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  MapPin,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  ContactMessageRecord,
  ContactReplyRecord,
  ContactTopic,
  UserProfile,
} from '../types';
import {
  CONTACT_TOPICS,
  fetchContactReplies,
  fetchMyContactMessages,
  postContactReply,
  submitContactMessage,
} from '../lib/contactService';

interface ContactPageViewProps {
  user: UserProfile | null;
  isAuthenticated: boolean;
  initialTopic?: ContactTopic;
  onOpenAuthModal: (message?: string) => void;
  showToast: (msg: string, type?: 'success' | 'info') => void;
  isContactAdmin?: boolean;
  onOpenAdminInbox?: () => void;
}

const STATUS_LABELS: Record<ContactMessageRecord['status'], string> = {
  new: 'New',
  in_progress: 'In progress',
  replied: 'Replied',
  archived: 'Archived',
};

const STATUS_TEXT_CLASS: Record<ContactMessageRecord['status'], string> = {
  new: 'text-[var(--rc-accent-primary)]',
  in_progress: 'text-amber-600 dark:text-amber-400',
  replied: 'text-emerald-700 dark:text-emerald-400',
  archived: 'text-[var(--rc-ink-dim)]',
};

function formatMelbTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-AU', {
    timeZone: 'Australia/Melbourne',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const ContactPageView: React.FC<ContactPageViewProps> = ({
  user,
  isAuthenticated,
  initialTopic,
  onOpenAuthModal,
  showToast,
  isContactAdmin = false,
  onOpenAdminInbox,
}) => {
  const [activeView, setActiveView] = useState<'form' | 'messages'>('form');

  // Contact form state
  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [company, setCompany] = useState(user?.companyName || '');
  const [topic, setTopic] = useState<ContactTopic>(initialTopic || CONTACT_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ContactMessageRecord | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // My Messages state (signed-in only)
  const [myMessages, setMyMessages] = useState<ContactMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [replies, setReplies] = useState<ContactReplyRecord[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user) {
      setName((prev) => prev || user.displayName || '');
      setEmail((prev) => prev || user.email || '');
      setCompany((prev) => prev || user.companyName || '');
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (initialTopic && CONTACT_TOPICS.includes(initialTopic)) {
      setTopic(initialTopic);
    }
  }, [initialTopic]);

  const loadMyMessages = useCallback(async () => {
    if (!isAuthenticated) {
      setMyMessages([]);
      return;
    }
    setLoadingMessages(true);
    setMessagesError(null);
    try {
      const items = await fetchMyContactMessages();
      setMyMessages(items);
      if (items.length > 0 && !selectedMessageId) {
        setSelectedMessageId(items[0].id);
      }
    } catch (err: any) {
      setMessagesError(err?.message || 'Could not load your enquiries right now.');
    } finally {
      setLoadingMessages(false);
    }
  }, [isAuthenticated, selectedMessageId]);

  useEffect(() => {
    if (activeView === 'messages' && isAuthenticated) {
      void loadMyMessages();
    }
  }, [activeView, isAuthenticated, loadMyMessages]);

  const loadThreadReplies = useCallback(async (messageId: string) => {
    setLoadingReplies(true);
    try {
      const list = await fetchContactReplies(messageId);
      setReplies(list);
    } catch {
      setReplies([]);
    } finally {
      setLoadingReplies(false);
    }
  }, []);

  useEffect(() => {
    if (activeView === 'messages' && selectedMessageId && isAuthenticated) {
      void loadThreadReplies(selectedMessageId);
    } else {
      setReplies([]);
    }
  }, [activeView, selectedMessageId, isAuthenticated, loadThreadReplies]);

  const selectedMessage = myMessages.find((m) => m.id === selectedMessageId) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 5) {
      setFormError('Please write a short message so we can help you properly.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await submitContactMessage({
        name,
        email,
        company,
        topic,
        message,
        honeypot,
      });
      setReceipt(saved);
      setMessage('');
      setHoneypot('');
      if (isAuthenticated) {
        setMyMessages((prev) => [saved, ...prev]);
        setSelectedMessageId(saved.id);
      }
      showToast(`Enquiry received (${saved.refCode}).`, 'success');
    } catch (err: any) {
      setFormError(err?.message || 'We could not send your message right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRef = async (refCode: string) => {
    try {
      await navigator.clipboard.writeText(refCode);
      setCopiedRef(true);
      showToast(`Copied reference ${refCode}.`, 'success');
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      showToast('Select and copy the reference ID above.', 'info');
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMessage || !replyDraft.trim() || !isAuthenticated) return;
    setSendingReply(true);
    try {
      const result = await postContactReply({
        messageId: selectedMessage.id,
        currentReplyCount: selectedMessage.replyCount,
        body: replyDraft,
        authorRole: 'user',
        authorName: user?.displayName || selectedMessage.name || 'Customer',
      });
      setReplies((prev) => [...prev, result.reply]);
      setMyMessages((prev) =>
        prev.map((m) =>
          m.id === selectedMessage.id
            ? {
                ...m,
                status: result.nextStatus,
                replyCount: m.replyCount + 1,
                lastReplyBy: 'user',
                updatedAt: result.updatedAt,
              }
            : m
        )
      );
      setReplyDraft('');
      showToast('Follow-up message sent.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not send your follow-up reply.', 'info');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="rc-public-page min-h-[75vh] py-10 sm:py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Top editorial header + segmented switch */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[var(--rc-border)] pb-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--rc-accent-primary)]">
              Melbourne, Australia
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--rc-ink-primary)]">
              Contact RangeCraft
            </h1>
            <p className="text-base text-[var(--rc-ink-muted)] leading-relaxed">
              Send a message straight to our team about pricing, SKU setup, promo calendars, or technical support. Every message receives a reference number and a 1-business-day Melbourne reply.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Contact view selector"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'form'}
                onClick={() => setActiveView('form')}
                className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeView === 'form'
                    ? 'bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                Send a message
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'messages'}
                onClick={() => setActiveView('messages')}
                className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeView === 'messages'
                    ? 'bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-xs'
                    : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
                }`}
              >
                My messages{myMessages.length > 0 ? ` (${myMessages.length})` : ''}
              </button>
            </div>

            {isContactAdmin && onOpenAdminInbox && (
              <button
                type="button"
                onClick={onOpenAdminInbox}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] text-sm font-semibold text-[var(--rc-accent-primary)] transition-colors cursor-pointer whitespace-nowrap"
              >
                Open Admin Inbox
              </button>
            )}
          </div>
        </div>

        {activeView === 'form' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Left trust column */}
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-5 text-sm sm:text-base text-[var(--rc-ink-muted)]">
                <div className="flex items-start gap-3.5">
                  <Clock className="w-5 h-5 text-[var(--rc-accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--rc-ink-primary)]">
                      1-business-day Melbourne reply
                    </h2>
                    <p className="text-sm text-[var(--rc-ink-muted)] mt-1 leading-relaxed">
                      Enquiries are reviewed directly by the RangeCraft founder and team in Melbourne (AEST/AEDT), Monday to Friday.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 pt-4 border-t border-[var(--rc-border-subtle)]">
                  <MessageSquare className="w-5 h-5 text-[var(--rc-accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--rc-ink-primary)]">
                      Direct in-app reply threads
                    </h2>
                    <p className="text-sm text-[var(--rc-ink-muted)] mt-1 leading-relaxed">
                      Signed-in customers can view replies and send follow-ups right inside the My messages tab. Guests receive a reference number and a reply to the email address entered below.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 pt-4 border-t border-[var(--rc-border-subtle)]">
                  <ShieldCheck className="w-5 h-5 text-[var(--rc-accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--rc-ink-primary)]">
                      Private and never shared
                    </h2>
                    <p className="text-sm text-[var(--rc-ink-muted)] mt-1 leading-relaxed">
                      Your message is stored securely and visible only to the RangeCraft admin team (and your signed-in account if you submit while logged in).
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5 pt-4 border-t border-[var(--rc-border-subtle)]">
                  <MapPin className="w-5 h-5 text-[var(--rc-accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--rc-ink-primary)]">
                      RangeCraft B2B Commercial Trade Platform
                    </h2>
                    <p className="text-sm text-[var(--rc-ink-muted)] mt-1">
                      Melbourne, VIC 3000 · Australia
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right form / confirmation surface */}
            <div className="lg:col-span-7">
              {receipt ? (
                <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 sm:p-8 space-y-6">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--rc-ink-primary)]">
                        Message received
                      </h2>
                      <p className="text-sm text-[var(--rc-ink-muted)] leading-relaxed">
                        Thanks, {receipt.name}. We typically reply within 1 business day (Melbourne, AEST/AEDT).
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border-subtle)] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-medium text-[var(--rc-ink-dim)]">
                          Reference number
                        </div>
                        <div className="font-mono text-2xl font-bold text-[var(--rc-ink-primary)] tabular-nums mt-0.5">
                          {receipt.refCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyRef(receipt.refCode)}
                        className="min-h-[40px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] text-xs font-semibold text-[var(--rc-ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedRef ? 'Copied' : 'Copy reference'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--rc-ink-muted)] pt-2 border-t border-[var(--rc-border-subtle)]">
                      <span>{receipt.topic}</span>
                      <span aria-hidden="true">·</span>
                      <span>{receipt.email}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatMelbTime(receipt.createdAt)}</span>
                    </div>
                  </div>

                  {isAuthenticated ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMessageId(receipt.id);
                          setActiveView('messages');
                        }}
                        className="min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <span>View in My messages</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReceipt(null)}
                        className="min-h-[44px] px-5 py-2.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-sm font-semibold text-[var(--rc-ink-primary)] cursor-pointer"
                      >
                        Send another message
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] p-4 flex items-start gap-3">
                        <Lock className="w-4 h-4 text-[var(--rc-accent-primary)] shrink-0 mt-0.5" />
                        <p className="text-sm text-[var(--rc-ink-muted)] leading-relaxed">
                          <strong className="text-[var(--rc-ink-primary)]">In-app message threads require signing in.</strong>{' '}
                          We saved your enquiry with reference <span className="font-mono font-semibold text-[var(--rc-ink-primary)]">{receipt.refCode}</span> and will respond to{' '}
                          <span className="font-medium text-[var(--rc-ink-primary)]">{receipt.email}</span>. Sign in if you would like to track and reply inside RangeCraft on future messages.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onOpenAuthModal('Sign in to view and reply to future enquiries in-app.')}
                          className="min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <span>Sign in for in-app threads</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setReceipt(null)}
                          className="min-h-[44px] px-5 py-2.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-sm font-semibold text-[var(--rc-ink-primary)] cursor-pointer"
                        >
                          Send another message
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 sm:p-8 space-y-5"
                >
                  {/* Honeypot field hidden from assistive tech and human visitors */}
                  <div aria-hidden="true" className="hidden">
                    <label htmlFor="contact-website-field">Website</label>
                    <input
                      id="contact-website-field"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-name" className="block text-sm font-semibold text-[var(--rc-ink-primary)]">
                        Full name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        maxLength={120}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Taylor"
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="contact-email" className="block text-sm font-semibold text-[var(--rc-ink-primary)]">
                        Email address <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        maxLength={254}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="alex@yourbrand.com.au"
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-topic" className="block text-sm font-semibold text-[var(--rc-ink-primary)]">
                        Topic <span className="text-rose-600">*</span>
                      </label>
                      <select
                        id="contact-topic"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value as ContactTopic)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40"
                      >
                        {CONTACT_TOPICS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="contact-company" className="block text-sm font-semibold text-[var(--rc-ink-primary)]">
                        Company or brand <span className="text-[var(--rc-ink-dim)] font-normal">(optional)</span>
                      </label>
                      <input
                        id="contact-company"
                        type="text"
                        maxLength={160}
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="e.g. Southern Pantry Co."
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="contact-message" className="block text-sm font-semibold text-[var(--rc-ink-primary)]">
                        Message <span className="text-rose-600">*</span>
                      </label>
                      <span className="text-xs font-mono text-[var(--rc-ink-dim)] tabular-nums">
                        {message.length}/3000
                      </span>
                    </div>
                    <textarea
                      id="contact-message"
                      required
                      rows={5}
                      maxLength={3000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Tell us what you are trying to plan, how many products you manage, or what issue you ran into."
                      className="w-full px-3.5 py-3 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40 resize-y min-h-[130px]"
                    />
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
                    >
                      {formError}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                    <p className="text-xs text-[var(--rc-ink-muted)] leading-relaxed">
                      Replies usually arrive within 1 business day (Melbourne time).
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[48px] px-7 py-3 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submitting ? 'Sending…' : 'Send message'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        ) : !isAuthenticated ? (
          <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 sm:p-10 text-center max-w-xl mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] text-[var(--rc-accent-primary)]">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-semibold text-[var(--rc-ink-primary)]">
              Sign in to view your message threads
            </h2>
            <p className="text-sm text-[var(--rc-ink-muted)] leading-relaxed">
              In-app message threads and follow-up replies require signing in so only you and the RangeCraft team can read your conversations.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuthModal('Sign in to view your RangeCraft enquiries and replies.')}
                className="min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-semibold cursor-pointer"
              >
                Sign in with Google
              </button>
              <button
                type="button"
                onClick={() => setActiveView('form')}
                className="min-h-[44px] px-5 py-2.5 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-sm font-semibold text-[var(--rc-ink-primary)] cursor-pointer"
              >
                Send a message as guest
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-[var(--rc-ink-muted)]">
                Showing enquiries submitted from your signed-in account.
              </p>
              <button
                type="button"
                onClick={() => void loadMyMessages()}
                disabled={loadingMessages}
                className="min-h-[40px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] text-xs font-semibold text-[var(--rc-ink-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {messagesError && (
              <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {messagesError}
              </div>
            )}

            {loadingMessages && myMessages.length === 0 ? (
              <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center text-sm text-[var(--rc-ink-muted)]">
                Loading your messages…
              </div>
            ) : myMessages.length === 0 ? (
              <div className="rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center space-y-4">
                <h2 className="font-display text-lg font-semibold text-[var(--rc-ink-primary)]">
                  No messages yet
                </h2>
                <p className="text-sm text-[var(--rc-ink-muted)] max-w-md mx-auto">
                  When you send an enquiry while signed in, it will appear here so you can read replies and follow up in one thread.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('form')}
                  className="min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-semibold cursor-pointer"
                >
                  Send your first message
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Thread list */}
                <div className="lg:col-span-5 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] divide-y divide-[var(--rc-border-subtle)] overflow-hidden">
                  {myMessages.map((item) => {
                    const isSelected = selectedMessage?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedMessageId(item.id)}
                        className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1 ${
                          isSelected
                            ? 'bg-[var(--rc-surface-subtle)]'
                            : 'hover:bg-[var(--rc-surface-subtle)]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-bold text-[var(--rc-ink-primary)] tabular-nums">
                            {item.refCode}
                          </span>
                          <span className={`font-semibold ${STATUS_TEXT_CLASS[item.status]}`}>
                            {STATUS_LABELS[item.status]}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[var(--rc-ink-primary)] truncate">
                          {item.topic}
                        </div>
                        <p className="text-xs text-[var(--rc-ink-muted)] line-clamp-2">
                          {item.message}
                        </p>
                        <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--rc-ink-dim)] tabular-nums pt-0.5">
                          <span>{formatMelbTime(item.updatedAt || item.createdAt)}</span>
                          {item.replyCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.replyCount} {item.replyCount === 1 ? 'reply' : 'replies'}</span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected thread detail */}
                <div className="lg:col-span-7 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 sm:p-6 space-y-5">
                  {selectedMessage ? (
                    <>
                      <div className="space-y-1.5 border-b border-[var(--rc-border-subtle)] pb-4">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--rc-ink-muted)]">
                          <span className="font-mono font-bold text-[var(--rc-ink-primary)] tabular-nums">
                            {selectedMessage.refCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${STATUS_TEXT_CLASS[selectedMessage.status]}`}>
                            {STATUS_LABELS[selectedMessage.status]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatMelbTime(selectedMessage.createdAt)}
                          </span>
                        </div>
                        <h2 className="font-display text-lg font-semibold text-[var(--rc-ink-primary)]">
                          {selectedMessage.topic}
                        </h2>
                        <p className="text-sm text-[var(--rc-ink-primary)] whitespace-pre-wrap leading-relaxed pt-2">
                          {selectedMessage.message}
                        </p>
                      </div>

                      <div className="space-y-3">
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                          Conversation
                        </div>
                        {loadingReplies ? (
                          <div className="text-sm text-[var(--rc-ink-muted)] py-4">Loading replies…</div>
                        ) : replies.length === 0 ? (
                          <div className="text-sm text-[var(--rc-ink-muted)] py-3">
                            No replies yet. Our Melbourne team typically replies within 1 business day.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {replies.map((rep) => (
                              <div
                                key={rep.id}
                                className={`rounded-2xl p-4 border text-sm space-y-1.5 ${
                                  rep.authorRole === 'admin'
                                    ? 'bg-[var(--rc-surface-subtle)] border-[var(--rc-border)]'
                                    : 'bg-[var(--rc-canvas)] border-[var(--rc-border-subtle)]'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-[var(--rc-ink-primary)]">
                                    {rep.authorRole === 'admin' ? `${rep.authorName} · RangeCraft Team` : rep.authorName}
                                  </span>
                                  <span className="font-mono text-[var(--rc-ink-dim)] tabular-nums">
                                    {formatMelbTime(rep.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[var(--rc-ink-primary)] whitespace-pre-wrap leading-relaxed">
                                  {rep.body}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <form onSubmit={handleSendFollowUp} className="space-y-3 pt-3 border-t border-[var(--rc-border-subtle)]">
                        <label htmlFor="contact-followup-input" className="block text-xs font-semibold text-[var(--rc-ink-primary)]">
                          Add a follow-up reply
                        </label>
                        <textarea
                          id="contact-followup-input"
                          rows={3}
                          maxLength={3000}
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder="Write an update or question for our team…"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40 resize-y"
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={sendingReply || !replyDraft.trim()}
                            className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{sendingReply ? 'Sending…' : 'Send reply'}</span>
                          </button>
                        </div>
                      </form>
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
