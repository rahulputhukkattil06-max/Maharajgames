import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Headphones,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { DEFAULT_APPEARANCE_SETTINGS, SupportMessage, UserProfile } from '../types';
import { getPlayerAvatarUrl } from '../utils/avatars';

interface LiveSupportPageProps {
  user: UserProfile;
  phoneToken: string | null;
  logoUrl?: string;
  onBack: () => void;
}

const QUICK_REPLIES = [
  { label: 'Deposit not credited', text: 'My deposit is not credited yet. How do I check status?' },
  { label: 'Withdrawal help', text: 'How long does withdrawal take and what is the range?' },
  { label: 'Gift code help', text: 'How do I claim a gift code in Gift Hub?' },
  { label: 'Contact Agent', text: 'I want to contact a live agent please.', highlight: true },
];

export function LiveSupportPage({
  user,
  phoneToken,
  logoUrl = DEFAULT_APPEARANCE_SETTINGS.logoUrl,
  onBack,
}: LiveSupportPageProps) {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [teamName, setTeamName] = useState('Maharaj Games Support');
  const [teamLogo, setTeamLogo] = useState(logoUrl || DEFAULT_APPEARANCE_SETTINGS.logoUrl);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [agentEscalated, setAgentEscalated] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadMessages = useCallback(async (silent = false) => {
    if (!phoneToken) return;
    if (!silent) setLoading(true);
    try {
      const resp = await fetch('/api/support/messages', {
        headers: { Authorization: `Bearer ${phoneToken}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        ok?: boolean;
        teamName?: string;
        teamLogo?: string;
        messages?: SupportMessage[];
        agentRequested?: boolean;
      };
      if (data.ok) {
        if (data.teamName) setTeamName(data.teamName);
        if (data.teamLogo) setTeamLogo(data.teamLogo);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        setAgentEscalated(Boolean(data.agentRequested));
      }
    } catch {
      // Keep current chat messages on transient blip
    } finally {
      if (!silent) setLoading(false);
    }
  }, [phoneToken]);

  useEffect(() => {
    void loadMessages(false);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadMessages(true);
      }
    }, 1500);
    return () => window.clearInterval(id);
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const sendMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !phoneToken || sending) return;
    const tempId = `temp_${Date.now()}`;
    const optimisticMsg: SupportMessage = {
      id: tempId,
      userId: user.uid,
      userUidNumber: user.uidNumber,
      userName: user.fullName,
      sender: 'member',
      text: clean,
      createdAtMs: Date.now(),
      readByAdmin: false,
      readByMember: true,
    };
    setError(null);
    setSending(true);
    setInput('');
    setMessages((prev) => [...prev, optimisticMsg]);
    try {
      const resp = await fetch('/api/support/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${phoneToken}`,
        },
        body: JSON.stringify({ text: clean }),
      });
      const rawBody = await resp.text();
      let data: {
        ok?: boolean;
        messages?: SupportMessage[];
        escalated?: boolean;
        error?: string;
      } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok || !data.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setError(data.error || 'Could not send message. Please try again.');
        setInput(clean);
        return;
      }
      if (Array.isArray(data.messages)) {
        setMessages(data.messages);
      } else {
        await loadMessages(true);
      }
      if (data.escalated) {
        setAgentEscalated(true);
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setError('Unable to reach support right now. Please try again.');
      setInput(clean);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="max-w-2xl mx-auto flex flex-col h-[calc(100vh-11.5rem)] lg:h-[calc(100vh-8.5rem)] min-h-[480px] bg-white border border-orange-200 rounded-3xl overflow-hidden shadow-lg">
      {/* Header */}
      <div className="royal-blue-gradient text-white px-4 py-3.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <img
            src={teamLogo}
            alt={teamName}
            className="w-10 h-10 rounded-full object-cover border-2 border-amber-300 bg-[#0B1B34] shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold truncate leading-tight">{teamName}</h1>
            <div className="text-[11px] text-orange-100 flex items-center gap-1.5 mt-0.5 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-300 shrink-0" />
              <span className="truncate">Live Support · UID {user.uidNumber}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void sendMessage('I want to contact a live agent please.')}
          disabled={sending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-300 hover:bg-amber-200 text-amber-950 text-[11px] font-extrabold cursor-pointer shrink-0 disabled:opacity-60"
        >
          <Headphones className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Contact Agent</span>
          <span className="sm:hidden">Agent</span>
        </button>
      </div>

      {/* Escalation Banner */}
      {agentEscalated && (
        <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 text-[11px] text-emerald-800 font-semibold flex items-center gap-2 shrink-0">
          <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Our live support team has been notified and will reply to you here shortly.</span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FFFBF5]">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading support chat...</div>
        ) : (
          <>
            {/* Welcome Card */}
            <div className="flex items-start gap-2.5">
              <img
                src={teamLogo}
                alt={teamName}
                className="w-8 h-8 rounded-full object-cover border border-orange-200 shrink-0 bg-[#0B1B34]"
              />
              <div className="bg-white border border-orange-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 max-w-[85%] shadow-xs space-y-1">
                <div className="text-[10px] font-bold text-[#EA580C] uppercase tracking-wide flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{teamName}</span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed">
                  Hello <strong>{user.fullName}</strong>! Ask us anything about deposits, withdrawals, wager, Gift Hub, or games. Tap <strong>Contact Agent</strong> anytime to reach our live support team directly.
                </p>
              </div>
            </div>

            {messages.map((msg) => {
              const isMember = msg.sender === 'member';
              const isAi = msg.sender === 'ai';
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isMember ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMember && (
                    isAi ? (
                      <div className="w-8 h-8 rounded-full bg-orange-100 border border-orange-200 text-[#EA580C] flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                    ) : (
                      <img
                        src={teamLogo}
                        alt={teamName}
                        className="w-8 h-8 rounded-full object-cover border border-orange-200 shrink-0 bg-[#0B1B34]"
                      />
                    )
                  )}

                  <div
                    className={`rounded-2xl px-3.5 py-2.5 max-w-[82%] shadow-xs space-y-1 ${
                      isMember
                        ? 'royal-blue-gradient text-white rounded-br-sm'
                        : isAi
                        ? 'bg-white border border-orange-200 text-slate-800 rounded-bl-sm'
                        : 'bg-[#0B1B34] text-white rounded-bl-sm'
                    }`}
                  >
                    {!isMember && (
                      <div
                        className={`text-[10px] font-bold uppercase tracking-wide ${
                          isAi ? 'text-[#EA580C]' : 'text-amber-300'
                        }`}
                      >
                        {isAi ? 'Maharaj Games Support' : 'Live Support Agent'}
                      </div>
                    )}
                    <div className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </div>
                    <div
                      className={`text-[9px] flex items-center gap-1.5 ${
                        isMember ? 'text-orange-100 justify-end' : isAi ? 'text-slate-400' : 'text-slate-300'
                      }`}
                    >
                      <span>
                        {new Date(msg.createdAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {isMember && msg.needsAgent && (
                        <span className="font-bold text-amber-200">· Agent Alerted</span>
                      )}
                    </div>
                  </div>

                  {isMember && (
                    <img
                      src={getPlayerAvatarUrl(user.avatarId)}
                      alt={user.fullName}
                      className="w-8 h-8 rounded-full object-cover border border-orange-200 shrink-0"
                    />
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 pl-10">
                <span className="w-2 h-2 rounded-full bg-[#EA580C] animate-bounce" />
                <span>Support is replying...</span>
              </div>
            )}
            <div ref={endRef} />
          </>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="px-3 py-2 bg-white border-t border-orange-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {QUICK_REPLIES.map((qr) => (
          <button
            key={qr.label}
            type="button"
            disabled={sending}
            onClick={() => void sendMessage(qr.text)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition-colors disabled:opacity-50 ${
              qr.highlight
                ? 'bg-[#EA580C] text-white hover:bg-[#C2410C]'
                : 'bg-orange-50 border border-orange-200 text-[#C2410C] hover:bg-orange-100'
            }`}
          >
            {qr.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-1.5 bg-red-50 border-t border-red-200 text-[11px] text-red-700 font-medium shrink-0">
          {error}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-white border-t border-orange-200 flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type your message (or ask for an agent)..."
          maxLength={1000}
          className="flex-1 px-4 py-2.5 rounded-full bg-slate-50 border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#EA580C]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="w-10 h-10 rounded-full royal-blue-gradient text-white flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
