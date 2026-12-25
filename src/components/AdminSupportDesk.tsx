import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Bot,
  Check,
  Copy,
  Headphones,
  Lock,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { DEFAULT_APPEARANCE_SETTINGS, SupportMessage, SupportThreadSummary } from '../types';
import { getPlayerAvatarUrl } from '../utils/avatars';
import { copyToClipboard } from '../utils/appDomain';

interface AdminSupportDeskProps {
  adminToken?: string | null;
  logoUrl?: string;
  standalone?: boolean;
  onBack?: () => void;
  onUnreadCountChange?: (count: number) => void;
}

const ADMIN_TOKEN_STORAGE_KEY = 'maharaj_admin_token';

export function AdminSupportDesk({
  adminToken: externalToken,
  logoUrl = DEFAULT_APPEARANCE_SETTINGS.logoUrl,
  standalone = false,
  onBack,
  onUnreadCountChange,
}: AdminSupportDeskProps) {
  const [token, setToken] = useState<string | null>(() => {
    if (externalToken) return externalToken;
    try {
      return window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [threads, setThreads] = useState<SupportThreadSummary[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'agent'>('all');
  const [search, setSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (externalToken) setToken(externalToken);
  }, [externalToken]);

  const loadThreads = useCallback(async (silent = false) => {
    if (!token) return;
    if (!silent) setLoadingThreads(true);
    try {
      const resp = await fetch('/api/admin/support/threads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        if (standalone) setToken(null);
        return;
      }
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        ok?: boolean;
        threads?: SupportThreadSummary[];
        unreadAgentAlerts?: number;
      };
      if (data.ok && Array.isArray(data.threads)) {
        setThreads(data.threads);
        if (typeof data.unreadAgentAlerts === 'number') {
          onUnreadCountChange?.(data.unreadAgentAlerts);
        }
        setSelectedUid((prev) => prev || (data.threads && data.threads[0]?.userId) || null);
      }
    } catch {
      // Keep previous list on network blip
    } finally {
      if (!silent) setLoadingThreads(false);
    }
  }, [token, standalone, onUnreadCountChange]);

  const loadMessages = useCallback(
    async (uid: string, markRead = true) => {
      if (!token || !uid) return;
      setLoadingMessages(true);
      try {
        const resp = await fetch(`/api/admin/support/threads/${encodeURIComponent(uid)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          ok?: boolean;
          messages?: SupportMessage[];
        };
        if (data.ok && Array.isArray(data.messages)) {
          setMessages(data.messages);
          if (markRead) {
            await fetch(`/api/admin/support/threads/${encodeURIComponent(uid)}/read`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => undefined);
            void loadThreads(true);
          }
        }
      } catch {
        // Ignore transient failure
      } finally {
        setLoadingMessages(false);
      }
    },
    [token, loadThreads]
  );

  useEffect(() => {
    if (!token) return;
    void loadThreads(false);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadThreads(true);
      }
    }, 1800);
    return () => window.clearInterval(id);
  }, [token, loadThreads]);

  useEffect(() => {
    if (!token || !selectedUid) return;
    void loadMessages(selectedUid, true);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadMessages(selectedUid, false);
      }
    }, 1800);
    return () => window.clearInterval(id);
  }, [token, selectedUid, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await resp.json()) as { ok?: boolean; token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || 'Invalid owner passcode.');
        return;
      }
      setToken(data.token);
      try {
        window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, data.token);
      } catch {
        // Ignore storage error
      }
    } catch {
      setAuthError('Network error signing in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedUid || !replyText.trim() || sending) return;
    const text = replyText.trim();
    const tempId = `temp_adm_${Date.now()}`;
    const optimisticReply: SupportMessage = {
      id: tempId,
      userId: selectedUid,
      userUidNumber: 'ADMIN',
      userName: 'Maharaj Games Support',
      sender: 'admin',
      text,
      createdAtMs: Date.now(),
      readByAdmin: true,
      readByMember: false,
    };
    setSending(true);
    setReplyText('');
    setMessages((prev) => [...prev, optimisticReply]);
    try {
      const resp = await fetch(`/api/admin/support/threads/${encodeURIComponent(selectedUid)}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text }),
      });
      const data = (await resp.json()) as { ok?: boolean; messages?: SupportMessage[] };
      if (resp.ok && data.ok && Array.isArray(data.messages)) {
        setMessages(data.messages);
        void loadThreads(true);
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setReplyText(text);
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setReplyText(text);
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (key: string, val: string) => {
    const ok = await copyToClipboard(val);
    if (!ok) return;
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  if (!token) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="bg-white border border-orange-200 rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-lg"
        >
          <div className="flex items-center gap-3">
            <img
              src={logoUrl}
              alt="Maharaj Games"
              className="w-12 h-12 rounded-2xl object-cover border border-orange-200 bg-[#0B1B34]"
            />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Support Desk Login</h2>
              <p className="text-[11px] text-slate-500">Enter owner passcode to reply to members</p>
            </div>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Owner dashboard passcode"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#EA580C]"
            />
          </div>
          {authError && (
            <div className="text-xs text-red-600 font-medium bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {authError}
            </div>
          )}
          <button
            type="submit"
            disabled={authLoading}
            className="w-full py-2.5 rounded-xl royal-blue-gradient text-white text-xs font-extrabold cursor-pointer"
          >
            {authLoading ? 'Unlocking...' : 'Open Support Desk'}
          </button>
        </form>
      </div>
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://maharajgames.online';
  const memberSupportUrl = `${origin}/support`;
  const deskSupportUrl = `${origin}/support-desk`;

  const agentAlertCount = threads.filter((t) => t.needsAgentCount > 0).length;
  const visibleThreads = threads.filter((t) => {
    if (filterMode === 'agent' && !t.needsAgent) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      t.fullName.toLowerCase().includes(q) ||
      t.uidNumber.toLowerCase().includes(q) ||
      t.mobile.toLowerCase().includes(q)
    );
  });

  const activeThread = threads.find((t) => t.userId === selectedUid) || null;

  return (
    <div className="space-y-3">
      {/* Top Bar with Shareable Support Links */}
      <div className="bg-white border border-orange-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          {standalone && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl bg-orange-50 text-[#EA580C] hover:bg-orange-100 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <img
            src={logoUrl}
            alt="Maharaj Games Support"
            className="w-10 h-10 rounded-xl object-cover border border-orange-200 bg-[#0B1B34] shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <span>Maharaj Games · Live Support Desk</span>
              {agentAlertCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                  <BellRing className="w-3 h-3" />
                  {agentAlertCount} Agent Request{agentAlertCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500">
              AI answers automatically · Dashboard alerts only trigger when a member asks for a live agent
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy('member', memberSupportUrl)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 border border-orange-200 text-[#C2410C] text-[11px] font-bold hover:bg-orange-100 cursor-pointer"
          >
            {copiedKey === 'member' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Copy Member Link (/support)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('desk', deskSupportUrl)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold hover:bg-slate-200 cursor-pointer"
          >
            {copiedKey === 'desk' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Copy Desk Link (/support-desk)</span>
          </button>
          <button
            type="button"
            onClick={() => void loadThreads(false)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#EA580C] cursor-pointer"
            title="Refresh chats"
          >
            <RefreshCw className={`w-4 h-4 ${loadingThreads ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Split Layout: Left Member List + Right Chat Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-orange-200 rounded-3xl overflow-hidden shadow-md min-h-[560px] lg:h-[640px]">
        {/* Left: Member Threads */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-orange-100 flex flex-col bg-[#FFFBF5]">
          <div className="p-3 space-y-2 border-b border-orange-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member name, UID, phone..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  filterMode === 'all'
                    ? 'royal-blue-gradient text-white'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                All Chats ({threads.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('agent')}
                className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  filterMode === 'agent'
                    ? 'bg-red-600 text-white'
                    : 'bg-white border border-red-200 text-red-600'
                }`}
              >
                Agent Alerts ({agentAlertCount})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-orange-100 max-h-[260px] lg:max-h-none">
            {visibleThreads.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                <MessageCircle className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                {filterMode === 'agent'
                  ? 'No members waiting for a live agent right now.'
                  : 'No support conversations yet.'}
              </div>
            ) : (
              visibleThreads.map((t) => {
                const active = t.userId === selectedUid;
                return (
                  <button
                    key={t.userId}
                    type="button"
                    onClick={() => setSelectedUid(t.userId)}
                    className={`w-full p-3 flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                      active ? 'bg-orange-100/80' : 'hover:bg-orange-50'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={getPlayerAvatarUrl(t.avatarId)}
                        alt={t.fullName}
                        className="w-10 h-10 rounded-full object-cover border border-orange-200"
                      />
                      <span
                        className={`w-2.5 h-2.5 rounded-full border-2 border-white absolute bottom-0 right-0 ${
                          t.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 truncate">
                          {t.fullName}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {new Date(t.lastMessageAtMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        UID {t.uidNumber} · {t.mobile}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {t.lastSender === 'ai' ? 'AI: ' : t.lastSender === 'admin' ? 'You: ' : ''}
                        {t.lastMessageText}
                      </div>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {t.needsAgentCount > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold">
                            Agent Requested ({t.needsAgentCount})
                          </span>
                        ) : t.needsAgent ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                            Agent History
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-semibold inline-flex items-center gap-0.5">
                            <Bot className="w-2.5 h-2.5" /> AI Handled
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Chat Conversation */}
        <div className="lg:col-span-8 flex flex-col bg-white">
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 space-y-2">
              <Headphones className="w-10 h-10 text-orange-300" />
              <div className="text-sm font-bold text-slate-700">Select a member conversation</div>
              <div className="text-xs max-w-xs">
                Messages handled by AI stay quiet. You receive an alert badge only when a member asks to contact a live agent.
              </div>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-orange-100 flex items-center justify-between gap-3 bg-orange-50/50 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={getPlayerAvatarUrl(activeThread.avatarId)}
                    alt={activeThread.fullName}
                    className="w-9 h-9 rounded-full object-cover border border-orange-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {activeThread.fullName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      UID {activeThread.uidNumber} · {activeThread.mobile} ·{' '}
                      {activeThread.isOnline ? 'Online' : 'Offline'}
                    </div>
                  </div>
                </div>
                {activeThread.needsAgent && (
                  <span className="px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-[10px] font-extrabold shrink-0">
                    Member Asked for Agent
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FFFBF5]">
                {loadingMessages && messages.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">Loading messages...</div>
                ) : (
                  messages.map((msg) => {
                    const isAdmin = msg.sender === 'admin';
                    const isAi = msg.sender === 'ai';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`rounded-2xl px-3.5 py-2.5 max-w-[80%] text-xs space-y-1 shadow-xs ${
                            isAdmin
                              ? 'bg-[#0B1B34] text-white rounded-br-sm'
                              : isAi
                              ? 'bg-orange-50 border border-orange-200 text-slate-800 rounded-bl-sm'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                          }`}
                        >
                          <div
                            className={`text-[9px] font-bold uppercase tracking-wide ${
                              isAdmin
                                ? 'text-amber-300'
                                : isAi
                                ? 'text-[#EA580C]'
                                : msg.needsAgent
                                ? 'text-red-600'
                                : 'text-slate-400'
                            }`}
                          >
                            {isAdmin
                              ? 'You (Support Agent)'
                              : isAi
                              ? 'AI Assistant'
                              : msg.needsAgent
                              ? 'Member · Requested Agent'
                              : 'Member'}
                          </div>
                          <div className="whitespace-pre-wrap break-words leading-relaxed">
                            {msg.text}
                          </div>
                          <div
                            className={`text-[9px] ${
                              isAdmin ? 'text-slate-300 text-right' : 'text-slate-400'
                            }`}
                          >
                            {new Date(msg.createdAtMs).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSendReply}
                className="p-3 border-t border-orange-200 bg-white flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${activeThread.fullName}...`}
                  maxLength={1000}
                  className="flex-1 px-4 py-2.5 rounded-full bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#EA580C]"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full royal-blue-gradient text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
