import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Download,
  Edit3,
  FileText,
  Gift,
  Globe,
  Headphones,
  Info,
  Lock,
  LogOut,
  MessageSquare,
  RefreshCw,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppearanceSettings,
  AppLanguage,
  AppPage,
  DEFAULT_APPEARANCE_SETTINGS,
  DepositRecord,
  GameBetRecord,
  TransactionItem,
  UserProfile,
} from '../types';
import { getCopy } from '../utils/i18n';
import { DEFAULT_AVATAR_ID, getPlayerAvatarUrl, PLAYER_AVATARS } from '../utils/avatars';
import { InstallGuideModal, useAppDownload } from './DownloadAppBar';

interface AccountPageProps {
  user: UserProfile;
  phoneToken?: string | null;
  appearance: AppearanceSettings;
  language: AppLanguage;
  transactions: TransactionItem[];
  deposits: DepositRecord[];
  withdrawalsCount?: number;
  gameBets: GameBetRecord[];
  onRefresh: () => Promise<void>;
  onToggleLanguage: () => void;
  onNavigatePage: (page: AppPage) => void;
  onNavigateWallet: (tab: 'deposit' | 'withdraw' | 'ledger') => void;
  onUserUpdated?: (partial: Partial<UserProfile>) => void;
  onSignOut: () => Promise<void>;
  apkDownloadUrl?: string;
  logoUrl?: string;
}

export function AccountPage({
  user,
  phoneToken,
  appearance,
  language,
  transactions,
  deposits,
  withdrawalsCount = 0,
  gameBets,
  onRefresh,
  onToggleLanguage,
  onNavigatePage,
  onNavigateWallet,
  onUserUpdated,
  onSignOut,
  apkDownloadUrl,
  logoUrl,
}: AccountPageProps) {
  const effectiveLogoUrl = logoUrl || appearance.logoUrl || DEFAULT_APPEARANCE_SETTINGS.logoUrl;
  const { triggerDownload, showGuideModal, setShowGuideModal } = useAppDownload(apkDownloadUrl);
  const [copiedUid, setCopiedUid] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'games' | 'stats' | null>(null);
  const [gameHistoryFilter, setGameHistoryFilter] = useState<'ALL' | 'Won' | 'Lost'>('ALL');
  const [gameHistoryQuery, setGameHistoryQuery] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [editName, setEditName] = useState(user.fullName);
  const [editAvatarId, setEditAvatarId] = useState(user.avatarId || DEFAULT_AVATAR_ID);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const t = getCopy(language).account;

  const openProfileEditor = () => {
    setEditName(user.fullName);
    setEditAvatarId(user.avatarId || DEFAULT_AVATAR_ID);
    setProfileNotice(null);
    setShowProfileModal(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = editName.trim();
    if (cleanName.length < 2 || cleanName.length > 32) {
      setProfileNotice({ type: 'error', text: 'Username must be between 2 and 32 characters.' });
      return;
    }
    if (!phoneToken) return;
    setSavingProfile(true);
    setProfileNotice(null);
    try {
      const resp = await fetch('/api/phone-user/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${phoneToken}`,
        },
        body: JSON.stringify({ fullName: cleanName, avatarId: editAvatarId }),
      });
      const data = (await resp.json()) as { ok?: boolean; user?: UserProfile; error?: string };
      if (!resp.ok || !data.ok || !data.user) {
        setProfileNotice({ type: 'error', text: data.error || 'Unable to update profile.' });
        return;
      }
      onUserUpdated?.(data.user);
      setShowProfileModal(false);
    } catch {
      setProfileNotice({ type: 'error', text: 'Network error while saving profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const copyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uidNumber);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 1500);
    } catch {
      // Safe fallback
    }
  };

  const totalBetVolume = gameBets.reduce((s, b) => s + b.amount, 0);
  const totalWonAmount = gameBets.reduce((s, b) => s + b.payout, 0);
  const lastLoginStr = user.lastLoginAtMs
    ? new Date(user.lastLoginAtMs).toLocaleString()
    : 'Just now';

  const serviceItems: { label: string; icon: typeof Settings; page: AppPage }[] = [
    { label: 'Live Support', icon: Headphones, page: 'support' },
    { label: t.feedback, icon: MessageSquare, page: 'service' },
    { label: t.announcement, icon: Bell, page: 'notifications' },
    { label: t.customerService, icon: Settings, page: 'service' },
    { label: t.beginnersGuide, icon: BookOpen, page: 'guide' },
    { label: t.aboutUs, icon: Info, page: 'about' },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Royal Blue Header Card */}
      <div className="royal-blue-gradient text-white rounded-3xl p-5 sm:p-6 space-y-5 shadow-lg">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={openProfileEditor}
            className="relative group shrink-0 cursor-pointer"
            title="Change Avatar"
          >
            <img
              src={getPlayerAvatarUrl(user.avatarId)}
              alt={user.fullName}
              className="w-16 h-16 rounded-full object-cover border-2 border-white shadow bg-white"
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-amber-400 text-slate-950 border-2 border-white flex items-center justify-center shadow">
              <Edit3 className="w-3 h-3" />
            </span>
          </button>
          <div className="min-w-0 space-y-1.5 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base sm:text-lg font-extrabold tracking-wide text-white truncate">
                {user.fullName}
              </span>
              <button
                type="button"
                onClick={openProfileEditor}
                className="px-2 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-2.5 h-2.5" />
                <span>Edit</span>
              </button>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold">
                VIP{user.vipLevel || 0}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void copyUid()}
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-white text-xs font-mono font-bold cursor-pointer hover:bg-white/25"
            >
              <span>UID | {user.uidNumber}</span>
              {copiedUid ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            <div className="text-[11px] font-medium text-orange-100 tabular-nums">
              {t.lastLogin}: {lastLoginStr}
            </div>
          </div>
        </div>

        {/* White Balance Panel + Enter Wallet + 3 Actions (Deposit, Withdraw, VIP) */}
        <div className="bg-white text-slate-900 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 font-medium">{t.totalBalance}</div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-2xl font-mono font-extrabold text-slate-900 tabular-nums">
                  ₹{user.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <button
                  type="button"
                  onClick={() => void onRefresh()}
                  className="text-[#EA580C] hover:text-orange-800 cursor-pointer"
                  title="Refresh balance"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateWallet('deposit')}
              className="px-4 py-2 rounded-full royal-blue-gradient text-white font-bold text-xs whitespace-nowrap cursor-pointer shadow-sm"
            >
              {t.enterWallet}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigateWallet('deposit')}
              className="flex flex-col items-center gap-1.5 py-2 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <ArrowDownToLine className="w-5 h-5" />
              </div>
              <span className="text-xs font-semibold text-slate-800">{t.deposit}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateWallet('withdraw')}
              className="flex flex-col items-center gap-1.5 py-2 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#EA580C] flex items-center justify-center">
                <ArrowUpFromLine className="w-5 h-5" />
              </div>
              <span className="text-xs font-semibold text-slate-800">{t.withdraw}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigatePage('vip')}
              className="flex flex-col items-center gap-1.5 py-2 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Crown className="w-5 h-5" />
              </div>
              <span className="text-xs font-semibold text-slate-800">{t.vip}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Download App Card */}
      <div className="bg-gradient-to-r from-[#0B1B34] via-[#102647] to-[#0B1B34] border border-amber-400/25 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 text-white shadow-lg">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={effectiveLogoUrl}
            alt="Maharaj Games"
            className="w-12 h-12 rounded-xl object-cover border border-amber-300/60 shadow shrink-0 bg-[#0b1f3a]"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm sm:text-base font-extrabold text-white leading-tight truncate">
              Download App
            </div>
            <div className="text-[11px] sm:text-xs text-slate-300 leading-snug">
              Download app for faster and smooth experience
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void triggerDownload()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#F97316] hover:brightness-105 text-[#1C1917] font-extrabold text-xs whitespace-nowrap cursor-pointer shadow-md shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{apkDownloadUrl ? 'Download APK' : 'Download'}</span>
        </button>
      </div>
      <InstallGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        logoUrl={effectiveLogoUrl}
      />

      {/* 2x2 Shortcut Grid */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setActiveDrawer(activeDrawer === 'games' ? null : 'games')}
          className="bg-white border border-orange-100 hover:border-[#F97316] rounded-2xl p-4 flex items-center gap-3 text-left cursor-pointer shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#EA580C] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">{t.gameHistory}</div>
            <div className="text-[11px] text-slate-500">
              {t.myGameHistory} ({gameBets.length})
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateWallet('ledger')}
          className="bg-white border border-orange-100 hover:border-[#F97316] rounded-2xl p-4 flex items-center gap-3 text-left cursor-pointer shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">{t.transaction}</div>
            <div className="text-[11px] text-slate-500">
              {t.myTransaction} ({transactions.length})
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateWallet('deposit')}
          className="bg-white border border-orange-100 hover:border-[#F97316] rounded-2xl p-4 flex items-center gap-3 text-left cursor-pointer shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#EA580C] flex items-center justify-center shrink-0">
            <ArrowDownToLine className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">{t.deposit}</div>
            <div className="text-[11px] text-slate-500">
              {t.myDeposit} ({deposits.length})
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateWallet('withdraw')}
          className="bg-white border border-orange-100 hover:border-[#F97316] rounded-2xl p-4 flex items-center gap-3 text-left cursor-pointer shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <ArrowUpFromLine className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">{t.withdraw}</div>
            <div className="text-[11px] text-slate-500">
              {t.myWithdraw} ({withdrawalsCount})
            </div>
          </div>
        </button>
      </div>

      {/* Expandable Full Game History Drawer */}
      {activeDrawer === 'games' && (() => {
        const filteredBets = gameBets.filter((b) => {
          const matchesStatus =
            gameHistoryFilter === 'ALL'
              ? true
              : gameHistoryFilter === 'Won'
              ? b.status === 'Won'
              : b.status !== 'Won' && b.status !== 'Pending';
          const q = gameHistoryQuery.trim().toLowerCase();
          const matchesQ =
            !q ||
            b.gameId.toLowerCase().includes(q) ||
            String(b.selection || '').toLowerCase().includes(q) ||
            String(b.periodId || '').toLowerCase().includes(q);
          return matchesStatus && matchesQ;
        });
        const netPnl = totalWonAmount - totalBetVolume;
        return (
          <div className="bg-white border border-orange-200 rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  {t.gameHistory} ({gameBets.length})
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  Bet ₹{totalBetVolume.toFixed(2)} · Won ₹{totalWonAmount.toFixed(2)} ·{' '}
                  <span className={netPnl >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                    {netPnl >= 0 ? `+₹${netPnl.toFixed(2)}` : `-₹${Math.abs(netPnl).toFixed(2)}`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="text-xs font-bold text-[#EA580C] cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={gameHistoryQuery}
                onChange={(e) => setGameHistoryQuery(e.target.value)}
                placeholder="Search game or round..."
                className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#EA580C]"
              />
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 border border-slate-200">
                {(['ALL', 'Won', 'Lost'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setGameHistoryFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      gameHistoryFilter === f ? 'royal-blue-gradient text-white' : 'text-slate-600'
                    }`}
                  >
                    {f === 'ALL' ? 'All' : f}
                  </button>
                ))}
              </div>
            </div>

            {filteredBets.length === 0 ? (
              <div className="text-xs text-slate-500 py-5 text-center">No game records found.</div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 text-xs pr-1">
                {filteredBets.map((b) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {b.gameId.toUpperCase()} · {b.selection}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        #{b.periodId}
                        {b.createdAtMs ? ` · ${new Date(b.createdAtMs).toLocaleString()}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-slate-800 font-semibold">Bet ₹{Number(b.amount || 0).toFixed(2)}</div>
                      <div
                        className={
                          b.status === 'Won'
                            ? 'text-emerald-600 font-extrabold'
                            : b.status === 'Pending'
                            ? 'text-amber-600 font-bold'
                            : 'text-rose-500 font-semibold'
                        }
                      >
                        {b.status === 'Won'
                          ? `+₹${Number(b.payout || 0).toFixed(2)}`
                          : b.status === 'Pending'
                          ? 'Pending'
                          : 'Lost'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {activeDrawer === 'stats' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-3 gap-3 text-center shadow-sm">
          <div>
            <div className="text-[11px] text-slate-500">Total Bet Volume</div>
            <div className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              ₹{totalBetVolume.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Total Payouts</div>
            <div className="text-base font-mono font-bold text-emerald-600 tabular-nums mt-0.5">
              ₹{totalWonAmount.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">VIP EXP</div>
            <div className="text-base font-mono font-bold text-[#EA580C] tabular-nums mt-0.5">
              {user.vipExp || 0}
            </div>
          </div>
        </div>
      )}

      {/* Menu List */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden shadow-sm">
        <button
          type="button"
          onClick={() => onNavigatePage('notifications')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          <span className="inline-flex items-center gap-3 font-medium">
            <Bell className="w-4 h-4 text-[#EA580C]" />
            {t.notification}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigatePage('gifts')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          <span className="inline-flex items-center gap-3 font-medium">
            <Gift className="w-4 h-4 text-[#EA580C]" />
            {t.gifts}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => setActiveDrawer(activeDrawer === 'stats' ? null : 'stats')}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          <span className="inline-flex items-center gap-3 font-medium">
            <BarChart3 className="w-4 h-4 text-[#EA580C]" />
            {t.gameStats}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={onToggleLanguage}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          <span className="inline-flex items-center gap-3 font-medium">
            <Globe className="w-4 h-4 text-[#EA580C]" />
            {t.language}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EA580C]">
            <span>{language === 'en' ? 'English' : 'हिन्दी'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </span>
        </button>
      </div>

      {/* Service Center Grid */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="text-sm font-bold text-slate-900">{t.serviceCenter}</div>
        <div className="grid grid-cols-3 gap-4 text-center">
          {serviceItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigatePage(item.page)}
                className="flex flex-col items-center gap-1.5 py-2 rounded-xl hover:bg-orange-50 cursor-pointer"
              >
                <Icon className="w-6 h-6 text-[#EA580C]" />
                <span className="text-[11px] font-medium text-slate-700">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Log Out */}
      <button
        type="button"
        onClick={() => void onSignOut()}
        className="w-full py-3.5 rounded-full bg-white border border-red-200 text-red-600 hover:bg-red-50 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
      >
        <LogOut className="w-4 h-4" />
        {t.logout}
      </button>

      {/* Profile Editor Modal: 5x5 Avatar Grid + Editable Username + Fixed UID */}
      {showProfileModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowProfileModal(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl border border-orange-200"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Edit Profile &amp; Avatar</h3>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-2xl bg-orange-50/60 border border-orange-200">
              <img
                src={getPlayerAvatarUrl(editAvatarId)}
                alt="Selected avatar"
                className="w-14 h-14 rounded-full object-cover border-2 border-[#EA580C] shrink-0 bg-white"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{editName || user.fullName}</div>
                <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1 mt-0.5">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>UID {user.uidNumber} (Fixed)</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Username</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Enter username"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">Choose Avatar (5 × 5)</div>
              <div className="grid grid-cols-5 gap-2">
                {PLAYER_AVATARS.map((av) => {
                  const selected = editAvatarId === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setEditAvatarId(av.id)}
                      title={av.label}
                      className={`p-0.5 rounded-full border-2 transition-all cursor-pointer ${
                        selected
                          ? 'border-[#EA580C] ring-2 ring-orange-200 scale-105'
                          : 'border-transparent hover:border-orange-300'
                      }`}
                    >
                      <img
                        src={av.dataUrl}
                        alt={av.label}
                        className="w-full aspect-square rounded-full object-cover block"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {profileNotice && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {profileNotice.text}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="flex-1 py-2.5 rounded-xl royal-blue-gradient text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
