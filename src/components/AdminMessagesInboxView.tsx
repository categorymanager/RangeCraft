import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  StickyNote,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ContactAdminRecord,
  ContactExternalReplyStatus,
  ContactMessageRecord,
  ContactMessageStatus,
  ContactPrivateNoteRecord,
  ContactReplyRecord,
  ContactTopic,
  UserProfile,
} from '../types';
import {
  CONTACT_TOPICS,
  PRIMARY_CONTACT_ADMIN_EMAIL,
  addContactPrivateNote,
  addExtraContactAdmin,
  buildFormattedReplyText,
  buildMailtoReplyHref,
  deleteContactMessage,
  deleteContactPrivateNote,
  fetchAllContactMessagesForAdmin,
  fetchContactPrivateNotes,
  fetchContactReplies,
  fetchExtraContactAdmins,
  postContactReply,
  removeExtraContactAdmin,
  updateContactExternalReplyStatus,
  updateContactMessageStatus,
} from '../lib/contactService';

interface AdminMessagesInboxViewProps {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  adminCheckReady: boolean;
  onOpenAuthModal: (message?: string) => void;
  showToast: (msg: string, type?: 'success' | 'info') => void;
}

const STATUS_OPTIONS: Array<{ value: ContactMessageStatus; label: string }> = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'replied', label: 'Replied' },
  { value: 'archived', label: 'Archived' },
];

const STATUS_TEXT_CLASS: Record<ContactMessageStatus, string> = {
  new: 'text-[var(--rc-accent-primary)]',
  in_progress: 'text-amber-600 dark:text-amber-400',
  replied: 'text-emerald-700 dark:text-emerald-400',
  archived: 'text-[var(--rc-ink-dim)]',
};

const EXTERNAL_LABELS: Record<ContactExternalReplyStatus, string> = {
  none: 'Not sent externally',
  copied: 'Copied to clipboard',
  sent_externally: 'Sent externally',
};

function formatMelbTime(iso?: string): string {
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

export const AdminMessagesInboxView: React.FC<AdminMessagesInboxViewProps> = ({
  user,
  isAuthenticated,
  isAdmin,
  isPrimaryAdmin,
  adminCheckReady,
  onOpenAuthModal,
  showToast,
}) => {
  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ContactMessageStatus>('all');
  const [topicFilter, setTopicFilter] = useState<'all' | ContactTopic>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [replies, setReplies] = useState<ContactReplyRecord[]>([]);
  const [notes, setNotes] = useState<ContactPrivateNoteRecord[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [copiedReply, setCopiedReply] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Admin allowlist panel (primary break-glass owner only)
  const [showAdminsModal, setShowAdminsModal] = useState(false);
  const [extraAdmins, setExtraAdmins] = useState<ContactAdminRecord[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingList(true);
    setListError(null);
    try {
      const list = await fetchAllContactMessagesForAdmin();
      setMessages(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err: any) {
      setListError(err?.message || 'Unable to load contact enquiries.');
    } finally {
      setLoadingList(false);
    }
  }, [isAdmin, selectedId]);

  useEffect(() => {
    if (adminCheckReady && isAdmin) {
      void loadInbox();
    }
  }, [adminCheckReady, isAdmin, loadInbox]);

  const loadDetail = useCallback(async (messageId: string) => {
    setLoadingThread(true);
    try {
      const [repList, noteList] = await Promise.all([
        fetchContactReplies(messageId),
        fetchContactPrivateNotes(messageId),
      ]);
      setReplies(repList);
      setNotes(noteList);
    } catch {
      setReplies([]);
      setNotes([]);
    } finally {
      setLoadingThread(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin && selectedId) {
      void loadDetail(selectedId);
    } else {
      setReplies([]);
      setNotes([]);
    }
    setReplyDraft('');
    setNoteDraft('');
    setCopiedReply(false);
    setConfirmDeleteId(null);
  }, [isAdmin, selectedId, loadDetail]);

  const loadExtraAdmins = useCallback(async () => {
    if (!isPrimaryAdmin) return;
    setAdminBusy(true);
    setAdminError(null);
    try {
      const list = await fetchExtraContactAdmins();
      setExtraAdmins(list);
    } catch (err: any) {
      setAdminError(err?.message || 'Could not load extra admins.');
    } finally {
      setAdminBusy(false);
    }
  }, [isPrimaryAdmin]);

  useEffect(() => {
    if (showAdminsModal && isPrimaryAdmin) {
      void loadExtraAdmins();
    }
  }, [showAdminsModal, isPrimaryAdmin, loadExtraAdmins]);

  const counts = useMemo(() => {
    const out = { all: messages.length, new: 0, in_progress: 0, replied: 0, archived: 0 };
    messages.forEach((m) => {
      out[m.status] += 1;
    });
    return out;
  }, [messages]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (topicFilter !== 'all' && m.topic !== topicFilter) return false;
      if (q) {
        const hay = `${m.refCode} ${m.name} ${m.email} ${m.company || ''} ${m.topic} ${m.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [messages, searchQuery, statusFilter, topicFilter]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedId) || null,
    [messages, selectedId]
  );

  const patchLocalMessage = (id: string, patch: Partial<ContactMessageRecord>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleStatusChange = async (status: ContactMessageStatus) => {
    if (!selectedMessage) return;
    try {
      const updatedAt = await updateContactMessageStatus(selectedMessage.id, status);
      patchLocalMessage(selectedMessage.id, { status, updatedAt });
      showToast(`Status updated to ${status.replace('_', ' ')}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update status.', 'info');
    }
  };

  const handleExternalStatusChange = async (next: ContactExternalReplyStatus) => {
    if (!selectedMessage) return;
    try {
      const res = await updateContactExternalReplyStatus(selectedMessage.id, next);
      patchLocalMessage(selectedMessage.id, {
        externalReplyStatus: next,
        externalReplyAt: res.externalReplyAt,
        updatedAt: res.updatedAt,
      });
      showToast(`Marked as: ${EXTERNAL_LABELS[next]}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update external reply status.', 'info');
    }
  };

  const handleSendInAppReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMessage || !replyDraft.trim()) return;
    setSendingReply(true);
    try {
      const result = await postContactReply({
        messageId: selectedMessage.id,
        currentReplyCount: selectedMessage.replyCount,
        body: replyDraft,
        authorRole: 'admin',
        authorName: user?.displayName || 'RangeCraft Team',
      });
      setReplies((prev) => [...prev, result.reply]);
      patchLocalMessage(selectedMessage.id, {
        status: result.nextStatus,
        replyCount: selectedMessage.replyCount + 1,
        lastReplyBy: 'admin',
        updatedAt: result.updatedAt,
      });
      setReplyDraft('');
      showToast('In-app reply sent and status set to Replied.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not send reply.', 'info');
    } finally {
      setSendingReply(false);
    }
  };

  const handleCopyReply = async () => {
    if (!selectedMessage) return;
    const textToCopy = buildFormattedReplyText(
      selectedMessage,
      replyDraft.trim() || 'Thanks for reaching out — we are looking into this now.'
    );
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedReply(true);
      setTimeout(() => setCopiedReply(false), 2000);
      await handleExternalStatusChange('copied');
    } catch {
      showToast('Clipboard blocked — copy manually from the reply box.', 'info');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMessage || !noteDraft.trim()) return;
    setSavingNote(true);
    try {
      const created = await addContactPrivateNote(selectedMessage.id, noteDraft);
      setNotes((prev) => [created, ...prev]);
      setNoteDraft('');
      showToast('Private note saved.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save internal note.', 'info');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!selectedMessage) return;
    try {
      await deleteContactPrivateNote(selectedMessage.id, noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast('Internal note removed.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not remove internal note.', 'info');
    }
  };

  const handleDeleteEnquiry = async (id: string) => {
    try {
      await deleteContactMessage(id);
      setMessages((prev) => prev.filter((m) => m.id !== id));
      if (selectedId === id) setSelectedId(null);
      setConfirmDeleteId(null);
      showToast('Enquiry deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Only the primary owner can delete enquiries.', 'info');
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAdminBusy(true);
    try {
      const created = await addExtraContactAdmin(newAdminEmail);
      setExtraAdmins((prev) => [created, ...prev.filter((a) => a.emailKey !== created.emailKey)]);
      setNewAdminEmail('');
      showToast(`Added ${created.email} as a contact admin.`, 'success');
    } catch (err: any) {
      setAdminError(err?.message || 'Could not add admin.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleRemoveAdmin = async (emailKey: string) => {
    setAdminBusy(true);
    try {
      await removeExtraContactAdmin(emailKey);
      setExtraAdmins((prev) => prev.filter((a) => a.emailKey !== emailKey));
      showToast(`Removed ${emailKey} from extra admins.`, 'info');
    } catch (err: any) {
      setAdminError(err?.message || 'Could not remove admin.');
    } finally {
      setAdminBusy(false);
    }
  };

  if (!adminCheckReady) {
    return (
      <div className="min-h-[55vh] flex items-center justify-center text-sm text-[var(--rc-ink-muted)]">
        Checking admin access…
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] text-[var(--rc-accent-primary)]">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-semibold text-[var(--rc-ink-primary)]">
          Admin Messages Inbox
        </h1>
        <p className="text-sm text-[var(--rc-ink-muted)] leading-relaxed">
          Sign in with your verified administrator account to review and reply to customer enquiries.
        </p>
        <button
          type="button"
          onClick={() => onOpenAuthModal('Sign in with your verified admin account.')}
          className="min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-sm font-semibold cursor-pointer"
        >
          Sign in
        </button>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-rose-500/15 text-rose-700 dark:text-rose-300">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-semibold text-[var(--rc-ink-primary)]">
          Access restricted
        </h1>
        <p className="text-sm text-[var(--rc-ink-muted)] leading-relaxed">
          Only verified RangeCraft administrators can access the customer messages inbox. Your current account ({user?.email || 'signed-in user'}) does not have admin permission.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--rc-border)] pb-5">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--rc-accent-primary)]">
            Admin Console · Private
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--rc-ink-primary)]">
            Messages Inbox
          </h1>
          <p className="text-sm text-[var(--rc-ink-muted)]">
            Review enquiries, reply in-app, or copy / draft responses for your email client.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPrimaryAdmin && (
            <button
              type="button"
              onClick={() => setShowAdminsModal(true)}
              className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-hover)] text-xs font-semibold text-[var(--rc-ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[var(--rc-accent-primary)]" />
              <span>Manage admins</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadInbox()}
            disabled={loadingList}
            className="min-h-[42px] px-4 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Refresh inbox</span>
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border)] w-fit">
          {(['all', 'new', 'in_progress', 'replied', 'archived'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                statusFilter === key
                  ? 'bg-[var(--rc-surface)] text-[var(--rc-ink-primary)] shadow-xs'
                  : 'text-[var(--rc-ink-muted)] hover:text-[var(--rc-ink-primary)]'
              }`}
            >
              {key === 'all' ? 'All' : key === 'in_progress' ? 'In progress' : key.charAt(0).toUpperCase() + key.slice(1)} ({counts[key]})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--rc-ink-dim)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search #RC code, name, email…"
              className="w-full sm:w-64 min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-xs text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40"
            />
          </div>

          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value as 'all' | ContactTopic)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface)] text-xs text-[var(--rc-ink-primary)] focus:outline-none"
          >
            <option value="all">All topics</option>
            {CONTACT_TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {listError && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {listError}
        </div>
      )}

      {/* Split pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left queue list */}
        <div className="lg:col-span-5 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] overflow-hidden divide-y divide-[var(--rc-border-subtle)] max-h-[75vh] overflow-y-auto">
          {loadingList && messages.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--rc-ink-muted)]">
              Loading enquiries…
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--rc-ink-muted)]">
              No enquiries match your current filters.
            </div>
          ) : (
            filteredMessages.map((item) => {
              const active = selectedMessage?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1 ${
                    active ? 'bg-[var(--rc-surface-subtle)]' : 'hover:bg-[var(--rc-surface-subtle)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-[var(--rc-ink-primary)] tabular-nums">
                      {item.refCode}
                    </span>
                    <span className={`font-semibold ${STATUS_TEXT_CLASS[item.status]}`}>
                      {STATUS_OPTIONS.find((s) => s.value === item.status)?.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--rc-ink-primary)] truncate">
                      {item.name}
                    </span>
                    <span className="text-[11px] text-[var(--rc-ink-dim)] shrink-0">
                      {item.submitterUid ? 'Signed in' : 'Guest'}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--rc-ink-muted)] truncate">
                    {item.topic}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-[var(--rc-ink-dim)] tabular-nums">
                    <span>{formatMelbTime(item.createdAt)}</span>
                    {item.externalReplyStatus !== 'none' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                          {EXTERNAL_LABELS[item.externalReplyStatus]}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right detail & reply panel */}
        <div className="lg:col-span-7 rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-5 sm:p-6 space-y-6">
          {!selectedMessage ? (
            <div className="py-12 text-center text-sm text-[var(--rc-ink-muted)]">
              Select an enquiry from the list to view details and respond.
            </div>
          ) : (
            <>
              {/* Metadata header */}
              <div className="space-y-3 border-b border-[var(--rc-border-subtle)] pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--rc-ink-muted)]">
                      <span className="font-mono font-bold text-[var(--rc-ink-primary)] tabular-nums">
                        {selectedMessage.refCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedMessage.topic}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedMessage.submitterUid ? 'Account linked (in-app enabled)' : 'Guest enquiry (email reply)'}</span>
                    </div>
                    <h2 className="font-display text-xl font-semibold text-[var(--rc-ink-primary)] mt-1">
                      {selectedMessage.name}
                      {selectedMessage.company ? ` · ${selectedMessage.company}` : ''}
                    </h2>
                    <div className="text-xs font-mono text-[var(--rc-ink-muted)] mt-0.5">
                      {selectedMessage.email} · {formatMelbTime(selectedMessage.createdAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Enquiry status"
                      value={selectedMessage.status}
                      onChange={(e) => void handleStatusChange(e.target.value as ContactMessageStatus)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs font-semibold text-[var(--rc-ink-primary)] focus:outline-none"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {isPrimaryAdmin && confirmDeleteId !== selectedMessage.id && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedMessage.id)}
                        aria-label="Delete enquiry"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--rc-border)] text-[var(--rc-ink-muted)] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {confirmDeleteId === selectedMessage.id && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-100">
                    <span className="font-semibold">Delete {selectedMessage.refCode} permanently?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-1 rounded-full border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEnquiry(selectedMessage.id)}
                        className="px-3 py-1 rounded-full bg-rose-600 text-white font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl bg-[var(--rc-surface-subtle)] border border-[var(--rc-border-subtle)] p-4 text-sm text-[var(--rc-ink-primary)] whitespace-pre-wrap leading-relaxed">
                  {selectedMessage.message}
                </div>
              </div>

              {/* Reply thread */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                    Thread ({replies.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--rc-ink-muted)]">
                    <span>External status:</span>
                    <select
                      aria-label="External reply status"
                      value={selectedMessage.externalReplyStatus}
                      onChange={(e) => void handleExternalStatusChange(e.target.value as ContactExternalReplyStatus)}
                      className="px-2 py-1 rounded-lg border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs font-medium text-[var(--rc-ink-primary)]"
                    >
                      <option value="none">Not sent externally</option>
                      <option value="copied">Copied to clipboard</option>
                      <option value="sent_externally">Sent externally</option>
                    </select>
                  </div>
                </div>

                {selectedMessage.externalReplyAt && selectedMessage.externalReplyStatus !== 'none' && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    {EXTERNAL_LABELS[selectedMessage.externalReplyStatus]} · {formatMelbTime(selectedMessage.externalReplyAt)}
                  </p>
                )}

                {loadingThread ? (
                  <div className="text-xs text-[var(--rc-ink-muted)] py-3">Loading conversation…</div>
                ) : replies.length === 0 ? (
                  <div className="text-xs text-[var(--rc-ink-muted)] py-2">
                    No in-app replies saved yet.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {replies.map((rep) => (
                      <div
                        key={rep.id}
                        className={`rounded-2xl p-3.5 border text-sm space-y-1 ${
                          rep.authorRole === 'admin'
                            ? 'bg-[var(--rc-surface-subtle)] border-[var(--rc-border)]'
                            : 'bg-[var(--rc-canvas)] border-[var(--rc-border-subtle)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--rc-ink-primary)]">
                            {rep.authorRole === 'admin' ? `${rep.authorName} · Admin` : rep.authorName}
                          </span>
                          <span className="font-mono text-[var(--rc-ink-dim)] tabular-nums">
                            {formatMelbTime(rep.createdAt)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed text-[var(--rc-ink-primary)]">
                          {rep.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reply composer */}
              <form onSubmit={handleSendInAppReply} className="space-y-3 pt-4 border-t border-[var(--rc-border-subtle)]">
                <label htmlFor="admin-reply-composer" className="block text-xs font-semibold text-[var(--rc-ink-primary)]">
                  Reply composer
                </label>
                <textarea
                  id="admin-reply-composer"
                  rows={4}
                  maxLength={3000}
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  placeholder={`Write your reply to ${selectedMessage.name}…`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-sm text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none focus:ring-2 focus:ring-[var(--rc-accent-primary)]/40 resize-y"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={sendingReply || !replyDraft.trim()}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingReply ? 'Sending…' : 'Send in-app reply'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyReply()}
                    className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-xs font-semibold text-[var(--rc-ink-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedReply ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedReply ? 'Copied' : 'Copy formatted reply'}</span>
                  </button>

                  <a
                    href={buildMailtoReplyHref(selectedMessage, replyDraft)}
                    onClick={() => void handleExternalStatusChange('sent_externally')}
                    className="min-h-[42px] px-4 py-2 rounded-full border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-xs font-semibold text-[var(--rc-ink-primary)] inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Draft in mail app</span>
                  </a>
                </div>
                {!selectedMessage.submitterUid && (
                  <p className="text-xs text-[var(--rc-ink-muted)]">
                    Guest enquiry: use <strong>Copy formatted reply</strong> or <strong>Draft in mail app</strong> to reply to {selectedMessage.email}.
                  </p>
                )}
              </form>

              {/* Private Admin-Only Internal Notes */}
              <div className="space-y-3 pt-4 border-t border-[var(--rc-border-subtle)]">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--rc-ink-dim)]">
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>Private admin notes (never shown to customers)</span>
                </div>

                <form onSubmit={handleAddNote} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={2000}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add an internal note for yourself or another admin…"
                    className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs text-[var(--rc-ink-primary)] placeholder:text-[var(--rc-ink-dim)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !noteDraft.trim()}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] hover:bg-[var(--rc-surface-hover)] text-xs font-semibold text-[var(--rc-ink-primary)] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save note</span>
                  </button>
                </form>

                {notes.length > 0 && (
                  <div className="space-y-2">
                    {notes.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-xl border border-amber-300/60 dark:border-amber-700/50 bg-amber-50/70 dark:bg-amber-950/25 px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[var(--rc-ink-primary)] whitespace-pre-wrap">{n.body}</div>
                          <div className="text-[11px] font-mono text-[var(--rc-ink-dim)] tabular-nums">
                            {n.authorEmail} · {formatMelbTime(n.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteNote(n.id)}
                          aria-label="Delete private note"
                          className="p-1 text-[var(--rc-ink-dim)] hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Manage Extra Admins Modal (Break-Glass Primary Owner Only) */}
      {showAdminsModal && isPrimaryAdmin && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAdminsModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Manage Contact Admins"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[var(--rc-border)] bg-[var(--rc-surface)] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rc-ink-primary)]">
                  Manage admin access
                </h2>
                <p className="text-xs text-[var(--rc-ink-muted)] mt-0.5">
                  Extra admins must sign in with a verified Google email matching the address below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminsModal(false)}
                aria-label="Close admin access modal"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full hover:bg-[var(--rc-surface-subtle)] text-[var(--rc-ink-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-[var(--rc-border)] bg-[var(--rc-surface-subtle)] px-4 py-3 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-mono font-semibold text-[var(--rc-ink-primary)] truncate">
                  {PRIMARY_CONTACT_ADMIN_EMAIL}
                </div>
                <div className="text-[11px] text-[var(--rc-ink-muted)]">
                  Primary break-glass owner (unremovable)
                </div>
              </div>
              <ShieldCheck className="w-4 h-4 text-[var(--rc-accent-primary)] shrink-0" />
            </div>

            <form onSubmit={handleAddAdmin} className="flex gap-2">
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="teammate@example.com"
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--rc-border)] bg-[var(--rc-canvas)] text-xs text-[var(--rc-ink-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={adminBusy || !newAdminEmail.trim()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--rc-accent-primary)] hover:bg-[var(--rc-accent-primary-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Add
              </button>
            </form>

            {adminError && (
              <div role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                {adminError}
              </div>
            )}

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {extraAdmins.length === 0 ? (
                <p className="text-xs text-[var(--rc-ink-muted)] py-2">
                  No extra admins added yet.
                </p>
              ) : (
                extraAdmins.map((adm) => (
                  <div
                    key={adm.emailKey}
                    className="rounded-xl border border-[var(--rc-border-subtle)] bg-[var(--rc-canvas)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-mono text-[var(--rc-ink-primary)] truncate">
                      {adm.email}
                    </span>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void handleRemoveAdmin(adm.emailKey)}
                      className="text-rose-600 hover:underline font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
