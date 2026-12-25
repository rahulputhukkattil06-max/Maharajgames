import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  HelpCircle,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GameBetRecord, UserProfile } from '../../types';
import { compute24HourPeriod, MiniGameId } from '../../utils/periodEngine';
import { getPlayerAvatarUrl, getRandomGlamAvatar, GLAM_AVATAR_URLS } from '../../utils/avatars';
import { CricketCrashGame } from './CricketCrashGame';

// ==========================================
// AVIATOR WEB AUDIO ENGINE (Takeoff, Flying Loop, Cashout, Fly-Away Whoosh)
// ==========================================
const AviatorAudio = {
  ctx: null as AudioContext | null,
  muted: false,
  flightOsc: null as OscillatorNode | null,
  flightSubOsc: null as OscillatorNode | null,
  propLfo: null as OscillatorNode | null,
  propFilter: null as BiquadFilterNode | null,
  flightGain: null as GainNode | null,
  padOscs: [] as OscillatorNode[],
  padGain: null as GainNode | null,
  ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  },
  playTakeoff() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Rising takeoff whoosh
      const len = Math.floor(ctx.sampleRate * 0.48);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.4, now);
      filter.frequency.setValueAtTime(240, now);
      filter.frequency.exponentialRampToValueAtTime(1180, now + 0.44);
      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.001, now);
      wGain.gain.linearRampToValueAtTime(0.11, now + 0.14);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.47);
      noise.connect(filter);
      filter.connect(wGain);
      wGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.48);

      // Subtle engine rev chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.34);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch {
      // Ignore autoplay blocks
    }
  },
  startFlightLoop() {
    this.stopFlightLoop();
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      // Authentic propeller engine hum (low saw + sub sine modulated by blade pulse LFO)
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(64, now);
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(128, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(13.5, now);
      lfoGain.gain.setValueAtTime(110, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, now);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.048, now + 0.35);

      osc.connect(filter);
      subOsc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      subOsc.start(now);
      lfo.start(now);

      this.flightOsc = osc;
      this.flightSubOsc = subOsc;
      this.propLfo = lfo;
      this.propFilter = filter;
      this.flightGain = gain;
    } catch {
      // Ignore autoplay blocks
    }
  },
  updateFlightPitch(mult: number) {
    if (this.muted || !this.flightOsc || !this.flightSubOsc || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const ratio = Math.min(2.15, 1 + Math.log10(Math.max(1, mult)) * 0.72);
      this.flightOsc.frequency.setTargetAtTime(64 * ratio, now, 0.09);
      this.flightSubOsc.frequency.setTargetAtTime(128 * ratio, now, 0.09);
      this.propLfo?.frequency.setTargetAtTime(13.5 * ratio, now, 0.1);
      this.propFilter?.frequency.setTargetAtTime(280 * ratio, now, 0.1);
    } catch {
      // Ignore
    }
  },
  stopFlightLoop() {
    try {
      if (this.flightGain && this.ctx) {
        const now = this.ctx.currentTime;
        this.flightGain.gain.cancelScheduledValues(now);
        this.flightGain.gain.setTargetAtTime(0.0001, now, 0.05);
      }
      const o1 = this.flightOsc;
      const o2 = this.flightSubOsc;
      const l = this.propLfo;
      this.flightOsc = null;
      this.flightSubOsc = null;
      this.propLfo = null;
      this.propFilter = null;
      this.flightGain = null;
      window.setTimeout(() => {
        try {
          o1?.stop();
          o2?.stop();
          l?.stop();
        } catch {
          // Ignore
        }
      }, 120);
    } catch {
      // Ignore
    }
  },
  playCashout() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [660, 880, 1175].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);
        gain.gain.setValueAtTime(0.001, now + idx * 0.065);
        gain.gain.linearRampToValueAtTime(0.09, now + idx * 0.065 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + 0.26);
      });
    } catch {
      // Ignore
    }
  },
  playFlyAway() {
    this.stopFlightLoop();
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const bufferSize = Math.floor(ctx.sampleRate * 0.65);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.6, now);
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.6);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.65);
    } catch {
      // Ignore
    }
  },
  startWaitingPad() {
    this.stopWaitingPad();
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.022, now + 0.6);
      filter.connect(gain);
      gain.connect(ctx.destination);
      const freqs = [110, 164.81, 220];
      const oscs = freqs.map((f) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, now);
        o.connect(filter);
        o.start(now);
        return o;
      });
      this.padOscs = oscs;
      this.padGain = gain;
    } catch {
      // Ignore autoplay blocks
    }
  },
  stopWaitingPad() {
    try {
      if (this.padGain && this.ctx) {
        const now = this.ctx.currentTime;
        this.padGain.gain.cancelScheduledValues(now);
        this.padGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      const list = this.padOscs;
      this.padOscs = [];
      this.padGain = null;
      window.setTimeout(() => {
        for (const o of list) {
          try {
            o.stop();
          } catch {
            // Ignore
          }
        }
      }, 180);
    } catch {
      // Ignore
    }
  },
};

interface MiniGamesProps {
  gameId: MiniGameId;
  user: UserProfile;
  phoneToken: string | null;
  gameBets: GameBetRecord[];
  onBack: () => void;
  onUserUpdated: (partial: Partial<UserProfile>) => void;
  onGameBetsUpdated: (bets: GameBetRecord[]) => void;
  onSyncAccount: () => Promise<void>;
  onNavigateWallet: (tab: 'deposit' | 'withdraw') => void;
}

interface MiniHistoryEntry {
  periodId: string;
  endTime24h: string;
  multiplier: number;
  outcome?: string;
}

type AviatorPhase = 'waiting' | 'flying' | 'crashed';

interface SimAviatorRow {
  id: string;
  masked: string;
  avatarUrl: string;
  bet: number;
  targetMult: number;
}

interface QueuedAviatorBet {
  amount: number;
  betId: string;
}

function getSecureRandomFloat(): number {
  const arr = new Uint32Array(1);
  window.crypto.getRandomValues(arr);
  return arr[0] / 4294967296;
}

function generateHashHex(seedStr: string): string {
  const bytes = new Uint8Array(24);
  window.crypto.getRandomValues(bytes);
  const tail = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${seedStr.slice(0, 6)}${tail}`.slice(0, 40);
}

function buildAviatorTenRoundBlock(): number[] {
  const block: number[] = Array(10).fill(1.25);
  const highSlots =
    getSecureRandomFloat() < 0.5 ? [0, 3, 6, 8] : [1, 3, 5, 8];
  const megaIdxInHigh = Math.floor(getSecureRandomFloat() * highSlots.length);
  const megaSlot = highSlots[megaIdxInHigh];

  for (let i = 0; i < 10; i++) {
    const r = getSecureRandomFloat();
    if (i === megaSlot) {
      const val = 10 + Math.pow(r, 2.2) * 690;
      block[i] = Number(val.toFixed(2));
    } else if (highSlots.includes(i)) {
      const val = 2.08 + r * 4.32;
      block[i] = Number(val.toFixed(2));
    } else {
      const val = 1.03 + r * 0.91;
      block[i] = Number(val.toFixed(2));
    }
  }
  return block;
}

const SIM_PLAYER_PREFIXES = ['9', '8', '7', '6', 'M', 'A', 'R', 'K', 'V', 'S', 'P', 'D'];
const SIM_PLAYER_STAKES = [200, 500, 800, 1000, 1500, 2500, 3500, 5000, 8000, 12000, 15000, 25000];

function buildSimulatedAviatorRows(roundSeed: number): SimAviatorRow[] {
  const count = 11;
  const rows: SimAviatorRow[] = [];
  for (let i = 0; i < count; i++) {
    const r1 = getSecureRandomFloat();
    const r2 = getSecureRandomFloat();
    const r3 = getSecureRandomFloat();
    const prefix = SIM_PLAYER_PREFIXES[Math.floor(r1 * SIM_PLAYER_PREFIXES.length)];
    const suffix = String(Math.floor(10 + r2 * 89));
    const bet = SIM_PLAYER_STAKES[Math.floor(r3 * SIM_PLAYER_STAKES.length)];
    const targetMult = Number((1.15 + Math.pow(getSecureRandomFloat(), 1.6) * 9.8).toFixed(2));
    rows.push({
      id: `sim_${roundSeed}_${i}`,
      masked: `${prefix}***${suffix}`,
      avatarUrl: getRandomGlamAvatar(`av_${roundSeed}_${i}_${prefix}${suffix}`),
      bet,
      targetMult,
    });
  }
  return rows;
}

function calcMinesMultiplier(minesCount: number, revealedSafe: number): number {
  if (revealedSafe <= 0) return 1;
  let prob = 1;
  for (let i = 0; i < revealedSafe; i++) {
    prob *= (25 - minesCount - i) / (25 - i);
  }
  const raw = 0.96 / Math.max(0.0001, prob);
  return Number(Math.max(1.05, raw).toFixed(2));
}

type PlinkoColor = 'GREEN' | 'YELLOW' | 'RED';
type PlinkoPins = 10 | 12 | 14;

const PLINKO_ROWS_BY_PINS: Record<PlinkoPins, Record<PlinkoColor, number[]>> = {
  14: {
    GREEN: [18, 3.2, 1.6, 1.3, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.3, 1.6, 3.2, 18],
    YELLOW: [55, 12, 5.6, 3.2, 1.6, 1, 0.7, 0.2, 0.7, 1, 1.6, 3.2, 5.6, 12, 55],
    RED: [353, 49, 14, 5.3, 2.1, 0.5, 0.2, 0, 0.2, 0.5, 2.1, 5.3, 14, 49, 353],
  },
  12: {
    GREEN: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
    YELLOW: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    RED: [170, 24, 8.1, 2, 0.7, 0.2, 0, 0.2, 0.7, 2, 8.1, 24, 170],
  },
  10: {
    GREEN: [5.6, 2.1, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 2.1, 5.6],
    YELLOW: [13, 3, 1.3, 0.7, 0.4, 0.2, 0.4, 0.7, 1.3, 3, 13],
    RED: [76, 10, 3, 0.9, 0.3, 0, 0.3, 0.9, 3, 10, 76],
  },
};

type CoinSide = 'Crown' | 'Star';

interface LoaderTheme {
  title: string;
  brand: string;
  accentHex: string;
  barBgClass: string;
}

const LOADER_THEMES: Record<string, LoaderTheme> = {
  aviator: {
    title: 'Aviator',
    brand: 'Aviator',
    accentHex: '#E50539',
    barBgClass: 'bg-[#E50539]',
  },
  cricket: {
    title: 'CRICKET',
    brand: 'CRICKET',
    accentHex: '#22C55E',
    barBgClass: 'bg-[#22C55E]',
  },
  mines: {
    title: 'MINES',
    brand: 'MINES',
    accentHex: '#38BDF8',
    barBgClass: 'bg-sky-400',
  },
  plinko: {
    title: 'PLINKO',
    brand: 'PLINKO',
    accentHex: '#2DD4BF',
    barBgClass: 'bg-teal-400',
  },
  coinflip: {
    title: 'COIN FLIP',
    brand: 'COIN FLIP',
    accentHex: '#FBBF24',
    barBgClass: 'bg-amber-400',
  },
};

function ProvablyFairLoading({
  gameId,
  progress,
}: {
  gameId: string;
  progress: number;
}) {
  const theme = LOADER_THEMES[gameId] || {
    title: gameId.toUpperCase(),
    brand: gameId.toUpperCase(),
    accentHex: '#38BDF8',
    barBgClass: 'bg-sky-400',
  };

  return (
    <div className="min-h-[460px] rounded-2xl bg-black text-white flex flex-col items-center justify-center p-6 text-center select-none border border-slate-900 shadow-2xl">
      <div className="space-y-4 max-w-md w-full flex flex-col items-center">
        {/* Colored Emblem Icon */}
        <div className="w-16 h-16 flex items-center justify-center">
          {gameId === 'aviator' && (
            <svg viewBox="0 0 88 48" className="w-24 h-14 drop-shadow-[0_4px_14px_rgba(229,5,57,0.45)]">
              <ellipse cx="77" cy="24" rx="2.6" ry="15" fill="rgba(255,255,255,0.6)" />
              <ellipse cx="77" cy="24" rx="1.4" ry="11" fill="#E50539" />
              <path d="M12 24 L4 9 L19 11 L25 22 Z" fill="#B8042E" />
              <path d="M9 26 L24 26 L18 31 L6 30 Z" fill="#FF3B66" />
              <path d="M12 24 L27 17 L52 16 L71 19 L76 24 L70 30 L32 31 L14 29 Z" fill="#E50539" />
              <path d="M39 17 L55 17 L61 21 L41 21 Z" fill="#4A0415" />
              <path d="M32 16 L49 5 L56 6 L43 17 Z" fill="#FF3B66" />
              <path d="M35 29 L51 42 L57 40 L45 29 Z" fill="#B8042E" />
              <circle cx="72" cy="24" r="2.2" fill="#FF8AA4" />
            </svg>
          )}
          {gameId === 'cricket' && (
            <svg viewBox="0 0 72 64" className="w-18 h-16 drop-shadow-[0_4px_14px_rgba(34,197,94,0.45)]">
              <path
                d="M14 26 C18 14, 30 8, 46 8 C40 12, 42 16, 52 14 C46 19, 48 23, 60 21 C54 27, 56 32, 65 32 C56 39, 48 48, 34 50 C20 51, 10 40, 14 26 Z"
                fill="#16A34A"
                opacity="0.35"
              />
              <path
                d="M22 18 C30 11, 44 10, 56 12 C48 16, 50 20, 62 20 C53 26, 54 32, 60 36 C50 40, 42 48, 30 48 C18 48, 12 36, 22 18 Z"
                fill="#22C55E"
              />
              <circle cx="29" cy="34" r="14" fill="#16A34A" stroke="#86EFAC" strokeWidth="2.2" />
              <path
                d="M19 25 Q29 34 39 43"
                fill="none"
                stroke="#052E16"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M21 23 Q31 32 41 41"
                fill="none"
                stroke="#BBF7D0"
                strokeWidth="1.4"
                strokeDasharray="2.5 2.5"
              />
            </svg>
          )}
          {gameId === 'mines' && (
            <svg viewBox="0 0 64 64" className="w-16 h-16 drop-shadow-[0_6px_14px_rgba(56,189,248,0.45)]">
              <defs>
                <radialGradient id="pfBombSphere" cx="38%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#64748B" />
                  <stop offset="45%" stopColor="#1E293B" />
                  <stop offset="100%" stopColor="#020617" />
                </radialGradient>
              </defs>
              <path d="M41 18 C46 11, 52 12, 55 8" fill="none" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
              <circle cx="55" cy="8" r="4" fill="#F43F5E" />
              <circle cx="55" cy="8" r="2" fill="#FEF08A" />
              <rect x="33" y="14" width="11" height="7" rx="2" transform="rotate(28 38 17)" fill="#475569" stroke={theme.accentHex} strokeWidth="1.8" />
              <circle cx="29" cy="37" r="19" fill="url(#pfBombSphere)" stroke={theme.accentHex} strokeWidth="2.5" />
              <ellipse cx="22" cy="29" rx="5.5" ry="3" transform="rotate(-30 22 29)" fill="rgba(255,255,255,0.45)" />
            </svg>
          )}
          {gameId === 'plinko' && (
            <svg viewBox="0 0 64 64" className="w-16 h-16">
              {[0, 1, 2, 3].map((r) =>
                Array.from({ length: r + 2 }, (_, c) => (
                  <circle
                    key={`${r}_${c}`}
                    cx={32 + (c - (r + 1) / 2) * 10}
                    cy={14 + r * 10}
                    r="2.8"
                    fill={theme.accentHex}
                  />
                ))
              )}
              <circle cx="32" cy="52" r="5" fill={theme.accentHex} />
            </svg>
          )}
          {gameId === 'coinflip' && (
            <svg viewBox="0 0 64 64" className="w-16 h-16">
              <circle cx="32" cy="32" r="22" fill="none" stroke={theme.accentHex} strokeWidth="3.5" />
              <circle cx="32" cy="32" r="15" fill="none" stroke={theme.accentHex} strokeWidth="1.5" strokeDasharray="3 2" />
              <text x="32" y="39" textAnchor="middle" fill={theme.accentHex} fontSize="20" fontWeight="900">
                ₹
              </text>
            </svg>
          )}
        </div>

        <div
          className={`text-3xl font-black ${
            gameId === 'aviator' ? 'italic tracking-tight' : 'tracking-wider uppercase'
          }`}
          style={{ color: theme.accentHex }}
        >
          {theme.title}
        </div>

        {/* Colored Progress Bar + Percentage */}
        <div className="w-56 flex items-center gap-3">
          <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className={`h-full ${theme.barBgClass} transition-all duration-100 rounded-full`}
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
          <span
            className="text-xs font-mono font-bold tabular-nums w-9 text-right"
            style={{ color: theme.accentHex }}
          >
            {Math.min(100, Math.round(progress))}%
          </span>
        </div>

        {/* Exact Provably Fair Guarantee Text */}
        <div className="pt-2 space-y-1.5 text-center">
          <div className="text-xs sm:text-sm font-bold text-white">
            <span style={{ color: theme.accentHex }}>{theme.brand}™</span> is a 100% provably fair game.
          </div>
          <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
            If you find that the game has modified the game results and submit relevant evidence to customer service, you can receive a maximum compensation of 100000 USDT
          </p>
        </div>
      </div>
    </div>
  );
}

export function MiniGames({
  gameId,
  user,
  phoneToken,
  gameBets,
  onBack,
  onUserUpdated,
  onGameBetsUpdated,
  onSyncAccount,
  onNavigateWallet,
}: MiniGamesProps) {
  const [loadingProgress, setLoadingProgress] = useState<number>(0);
  const [ready, setReady] = useState<boolean>(false);

  const [clockInfo, setClockInfo] = useState(() => compute24HourPeriod(gameId, 1));
  const [last10, setLast10] = useState<MiniHistoryEntry[]>([]);
  const [betAmount, setBetAmount] = useState<number>(10);
  const [betAmount2, setBetAmount2] = useState<number>(10);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Provably Fair Hash & Help modals
  const [pfHash, setPfHash] = useState<string>(() => generateHashHex(gameId));
  const [copiedHash, setCopiedHash] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showCoinPresets, setShowCoinPresets] = useState(false);

  // Autonomous Continuous Aviator State (2 concurrent boxes + gradual slow live crowd feed)
  const [aviatorPhase, setAviatorPhase] = useState<AviatorPhase>('waiting');
  const [aviatorWaitProgress, setAviatorWaitProgress] = useState<number>(100);
  const [aviatorWaitSec, setAviatorWaitSec] = useState<number>(5);
  const [aviatorMult, setAviatorMult] = useState<number>(1.0);
  const [aviatorRoundNo, setAviatorRoundNo] = useState<number>(1);
  const [simFeedRows, setSimFeedRows] = useState<SimAviatorRow[]>([]);
  const [simPlayerCount, setSimPlayerCount] = useState<number>(1842);
  const [simTotalBetsCount, setSimTotalBetsCount] = useState<number>(1420);

  const [box1Mode, setBox1Mode] = useState<'bet' | 'auto'>('bet');
  const [box2Mode, setBox2Mode] = useState<'bet' | 'auto'>('bet');
  const [autoCashout1, setAutoCashout1] = useState<number>(2.0);
  const [autoCashout2, setAutoCashout2] = useState<number>(3.0);
  const [box1Active, setBox1Active] = useState<boolean>(false);
  const [box2Active, setBox2Active] = useState<boolean>(false);
  const [box1Queued, setBox1Queued] = useState<QueuedAviatorBet | null>(null);
  const [box2Queued, setBox2Queued] = useState<QueuedAviatorBet | null>(null);
  const [box1StakedDisplay, setBox1StakedDisplay] = useState<number>(0);
  const [box2StakedDisplay, setBox2StakedDisplay] = useState<number>(0);
  const [sunburstAngle, setSunburstAngle] = useState<number>(0);
  const [aviatorTab, setAviatorTab] = useState<'all' | 'previous' | 'top'>('all');
  const [aviatorMuted, setAviatorMuted] = useState<boolean>(false);

  useEffect(() => {
    AviatorAudio.muted = aviatorMuted;
    if (aviatorMuted) {
      AviatorAudio.stopFlightLoop();
      AviatorAudio.stopWaitingPad();
    } else if (gameId === 'aviator' && aviatorPhaseRef.current === 'flying') {
      AviatorAudio.stopWaitingPad();
      AviatorAudio.startFlightLoop();
    } else if (gameId === 'aviator' && aviatorPhaseRef.current === 'waiting') {
      AviatorAudio.startWaitingPad();
    }
  }, [aviatorMuted, gameId]);

  useEffect(() => {
    return () => {
      AviatorAudio.stopFlightLoop();
      AviatorAudio.stopWaitingPad();
    };
  }, [gameId]);

  const aviatorPhaseRef = useRef<AviatorPhase>('waiting');
  const aviatorMultRef = useRef<number>(1.0);
  const aviatorCrashPointRef = useRef<number>(2.5);
  const aviatorBlockQueueRef = useRef<number[]>([]);
  const box1ActiveRef = useRef<boolean>(false);
  const box2ActiveRef = useRef<boolean>(false);
  const box1QueuedRef = useRef<QueuedAviatorBet | null>(null);
  const box2QueuedRef = useRef<QueuedAviatorBet | null>(null);
  const box1LockedRef = useRef<QueuedAviatorBet | null>(null);
  const box2LockedRef = useRef<QueuedAviatorBet | null>(null);
  const box1SettledRef = useRef<boolean>(true);
  const box2SettledRef = useRef<boolean>(true);
  const box1ModeRef = useRef<'bet' | 'auto'>('bet');
  const box2ModeRef = useRef<'bet' | 'auto'>('bet');
  const autoCashout1Ref = useRef<number>(2.0);
  const autoCashout2Ref = useRef<number>(3.0);
  const onUserUpdatedRef = useRef(onUserUpdated);
  const onGameBetsUpdatedRef = useRef(onGameBetsUpdated);
  const onSyncAccountRef = useRef(onSyncAccount);

  box1ModeRef.current = box1Mode;
  box2ModeRef.current = box2Mode;
  autoCashout1Ref.current = autoCashout1;
  autoCashout2Ref.current = autoCashout2;
  onUserUpdatedRef.current = onUserUpdated;
  onGameBetsUpdatedRef.current = onGameBetsUpdated;
  onSyncAccountRef.current = onSyncAccount;

  // Mines State (NO Last 10)
  const [minesCount, setMinesCount] = useState<number>(3);
  const [minesActive, setMinesActive] = useState<boolean>(false);
  const [minesOver, setMinesOver] = useState<boolean>(false);
  const [minePositions, setMinePositions] = useState<number[]>([]);
  const [revealedTiles, setRevealedTiles] = useState<number[]>([]);
  const [minesLockedBet, setMinesLockedBet] = useState<number>(10);
  const [minesAutoGame, setMinesAutoGame] = useState<boolean>(false);

  // Plinko State (14 Pins + GREEN/YELLOW/RED rows)
  const [plinkoPins, setPlinkoPins] = useState<PlinkoPins>(14);
  const [plinkoDropping, setPlinkoDropping] = useState<boolean>(false);
  const [plinkoBallPos, setPlinkoBallPos] = useState<{ row: number; col: number } | null>(null);
  const [plinkoLastSlot, setPlinkoLastSlot] = useState<{
    color: PlinkoColor;
    idx: number;
    mult: number;
  } | null>(null);

  // Coin Flip State
  const [coinPick, setCoinPick] = useState<CoinSide>('Crown');
  const [coinFlipping, setCoinFlipping] = useState<boolean>(false);
  const [coinResult, setCoinResult] = useState<{ side: CoinSide; won: boolean } | null>(null);
  const [coinSpinAngle, setCoinSpinAngle] = useState<number>(0);
  const [coinTurbo, setCoinTurbo] = useState<boolean>(false);
  const [coinStreak, setCoinStreak] = useState<number>(0);
  const [coinHistory, setCoinHistory] = useState<Array<{ side: CoinSide; won: boolean }>>([]);

  const miniTimersRef = useRef<number[]>([]);

  const clearMiniTimers = useCallback(() => {
    for (const id of miniTimersRef.current) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    miniTimersRef.current = [];
  }, []);

  // Provably Fair Black Loading Screen (~1.05s) on game entry/switch
  useEffect(() => {
    setReady(false);
    setLoadingProgress(12);
    setShowHelpModal(false);
    setShowCoinPresets(false);
    setPfHash(generateHashHex(gameId));

    let cur = 12;
    const iv = window.setInterval(() => {
      cur = Math.min(100, cur + 14);
      setLoadingProgress(cur);
      if (cur >= 100) {
        window.clearInterval(iv);
        window.setTimeout(() => setReady(true), 120);
      }
    }, 110);

    return () => window.clearInterval(iv);
  }, [gameId]);

  const gameLabelMap: Partial<Record<MiniGameId, string>> = {
    aviator: 'Aviator',
    cricket: 'Cricket',
    mines: 'Mines',
    plinko: 'Plinko',
    coinflip: 'Coin Flip',
  };

  const fetchHistory = useCallback(async () => {
    if (gameId === 'mines') {
      setLast10([]);
      return;
    }
    try {
      const resp = await fetch(`/api/games/history?game=${gameId}&interval=1`);
      if (resp.ok) {
        const data = (await resp.json()) as { last10?: MiniHistoryEntry[] };
        setLast10(data.last10 || []);
      }
    } catch {
      // Safe fallback
    }
  }, [gameId]);

  useEffect(() => {
    setClockInfo(compute24HourPeriod(gameId, 1));
    setBetAmount(gameId === 'mines' ? 1 : 10);
    setBetAmount2(10);
    setFeedback(null);
    clearMiniTimers();
    setPlinkoDropping(false);
    setPlinkoBallPos(null);
    setCoinFlipping(false);
    void fetchHistory();
    const timer = window.setInterval(() => {
      setClockInfo(compute24HourPeriod(gameId, 1));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      clearMiniTimers();
    };
  }, [gameId, fetchHistory, clearMiniTimers]);

  const handleCopyHash = async () => {
    try {
      await navigator.clipboard.writeText(pfHash);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const settleInstantBet = useCallback(
    async (
      selection: string,
      stake: number,
      won: boolean,
      multiplier: number,
      summary: string,
      appendCrashMult?: number,
      aviatorExtra?: { aviatorAction: 'cashout' | 'crash'; betId?: string }
    ) => {
      if (!phoneToken) {
        setFeedback({ type: 'error', text: 'Sign in with your mobile account to place bets.' });
        return false;
      }
      setSubmitting(true);
      try {
        const resp = await fetch('/api/games/bet', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${phoneToken}`,
          },
          body: JSON.stringify({
            gameId,
            periodId: compute24HourPeriod(gameId, 1).periodId,
            selection,
            amount: stake,
            instantResult: { won, multiplier, summary },
            ...(aviatorExtra || {}),
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          user?: UserProfile;
          gameBets?: GameBetRecord[];
          error?: string;
        };
        if (!resp.ok || !data.ok || !data.user) {
          throw new Error(data.error || 'Bet settlement failed.');
        }
        onUserUpdatedRef.current(data.user);
        if (data.gameBets) {
          onGameBetsUpdatedRef.current(data.gameBets);
        }
        void onSyncAccountRef.current();
        setPfHash(generateHashHex(gameId));

        if (gameId !== 'mines' && gameId !== 'aviator' && gameId !== 'cricket') {
          const entry: MiniHistoryEntry = {
            periodId: compute24HourPeriod(gameId, 1).periodId,
            endTime24h: compute24HourPeriod(gameId, 1).clock24h,
            multiplier: appendCrashMult ?? (won ? multiplier : 0),
            outcome: summary,
          };
          setLast10((prev) => [entry, ...prev].slice(0, 10));
        }

        const payout = won ? Number((stake * multiplier).toFixed(2)) : 0;
        setFeedback({
          type: won ? 'success' : 'error',
          text: won
            ? `Won ₹${payout.toLocaleString()} (${multiplier.toFixed(2)}x) · ${summary}`
            : `Settled (₹${stake}) · ${summary}`,
        });
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to settle bet.',
        });
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [gameId, phoneToken]
  );

  // =========================
  // AUTONOMOUS CONTINUOUS AVIATOR ENGINE
  // =========================
  const cashoutAviatorSlot = useCallback(
    async (slot: 1 | 2, mult: number) => {
      if (slot === 1 && (!box1ActiveRef.current || box1SettledRef.current)) return;
      if (slot === 2 && (!box2ActiveRef.current || box2SettledRef.current)) return;

      const locked = slot === 1 ? box1LockedRef.current : box2LockedRef.current;
      if (slot === 1) {
        box1SettledRef.current = true;
        box1ActiveRef.current = false;
        box1LockedRef.current = null;
        setBox1Active(false);
        setBox1StakedDisplay(0);
      } else {
        box2SettledRef.current = true;
        box2ActiveRef.current = false;
        box2LockedRef.current = null;
        setBox2Active(false);
        setBox2StakedDisplay(0);
      }

      if (!locked) return;
      AviatorAudio.playCashout();
      await settleInstantBet(
        `Slot ${slot} Cashout ${mult.toFixed(2)}x`,
        locked.amount,
        true,
        mult,
        `Slot ${slot} cashed out @ ${mult.toFixed(2)}x`,
        undefined,
        { aviatorAction: 'cashout', betId: locked.betId }
      );
    },
    [settleInstantBet]
  );

  const settleInstantBetRef = useRef(settleInstantBet);
  settleInstantBetRef.current = settleInstantBet;
  const cashoutAviatorSlotRef = useRef(cashoutAviatorSlot);
  cashoutAviatorSlotRef.current = cashoutAviatorSlot;

  useEffect(() => {
    if (gameId !== 'aviator' || !ready) return;

    let cancelled = false;
    let phaseTimerId: number | null = null;
    let frameTimerId: number | null = null;
    let dripTimerId: number | null = null;
    let roundCounter = 1;

    const runWaitingPhase = () => {
      if (cancelled) return;
      aviatorPhaseRef.current = 'waiting';
      setAviatorPhase('waiting');
      aviatorMultRef.current = 1.0;
      setAviatorMult(1.0);
      AviatorAudio.startWaitingPad();

      // Prepare simulated bets for this round and drip them in slowly & naturally (upward progression only)
      const fullPool = buildSimulatedAviatorRows(roundCounter);
      let shownCount = 1;
      setSimFeedRows(fullPool.slice(0, shownCount));

      const basePlayers = Math.floor(1520 + getSecureRandomFloat() * 680);
      let currentBets = Math.floor(1240 + getSecureRandomFloat() * 540);
      setSimPlayerCount(basePlayers);
      setSimTotalBetsCount(currentBets);

      if (dripTimerId) window.clearInterval(dripTimerId);
      dripTimerId = window.setInterval(() => {
        if (cancelled) return;
        shownCount = Math.min(fullPool.length, shownCount + 1);
        setSimFeedRows(fullPool.slice(0, shownCount));
        currentBets += Math.floor(2 + getSecureRandomFloat() * 5);
        setSimTotalBetsCount(currentBets);
        setSimPlayerCount((p) => p + Math.floor(1 + getSecureRandomFloat() * 4));
      }, 600);

      const waitDurationMs = 4500;
      const waitStart = Date.now();
      frameTimerId = window.setInterval(() => {
        if (cancelled) return;
        const elapsed = Date.now() - waitStart;
        const remMs = Math.max(0, waitDurationMs - elapsed);
        setAviatorWaitProgress(Math.round((remMs / waitDurationMs) * 100));
        setAviatorWaitSec(Math.ceil(remMs / 1000));
        setSunburstAngle((prev) => (prev + 0.35) % 360);

        if (elapsed >= waitDurationMs) {
          if (frameTimerId) {
            window.clearInterval(frameTimerId);
            frameTimerId = null;
          }
          if (dripTimerId) {
            window.clearInterval(dripTimerId);
            dripTimerId = null;
          }
          setSimFeedRows(fullPool);
          runFlyingPhase();
        }
      }, 80);
    };

    const runFlyingPhase = () => {
      if (cancelled) return;
      if (box1QueuedRef.current && box1QueuedRef.current.amount >= 1) {
        box1LockedRef.current = box1QueuedRef.current;
        box1QueuedRef.current = null;
        box1SettledRef.current = false;
        box1ActiveRef.current = true;
        setBox1Queued(null);
        setBox1Active(true);
        setBox1StakedDisplay(box1LockedRef.current.amount);
      } else {
        box1SettledRef.current = true;
        box1ActiveRef.current = false;
        box1LockedRef.current = null;
        setBox1Active(false);
        setBox1StakedDisplay(0);
      }

      if (box2QueuedRef.current && box2QueuedRef.current.amount >= 1) {
        box2LockedRef.current = box2QueuedRef.current;
        box2QueuedRef.current = null;
        box2SettledRef.current = false;
        box2ActiveRef.current = true;
        setBox2Queued(null);
        setBox2Active(true);
        setBox2StakedDisplay(box2LockedRef.current.amount);
      } else {
        box2SettledRef.current = true;
        box2ActiveRef.current = false;
        box2LockedRef.current = null;
        setBox2Active(false);
        setBox2StakedDisplay(0);
      }

      if (aviatorBlockQueueRef.current.length === 0) {
        aviatorBlockQueueRef.current = buildAviatorTenRoundBlock();
      }
      const crash = aviatorBlockQueueRef.current.shift() ?? 1.45;
      aviatorCrashPointRef.current = Number(crash.toFixed(2));
      aviatorMultRef.current = 1.0;
      aviatorPhaseRef.current = 'flying';
      setAviatorMult(1.0);
      setAviatorPhase('flying');
      AviatorAudio.stopWaitingPad();
      AviatorAudio.playTakeoff();
      AviatorAudio.startFlightLoop();

      const flyStart = Date.now();
      frameTimerId = window.setInterval(() => {
        if (cancelled) return;
        const elapsedSec = (Date.now() - flyStart) / 1000;
        const cur = Number(
          (1 + elapsedSec * 0.14 + Math.pow(elapsedSec, 1.45) * 0.06).toFixed(2)
        );
        setSunburstAngle((prev) => (prev + 0.45) % 360);

        if (
          box1ModeRef.current === 'auto' &&
          box1ActiveRef.current &&
          !box1SettledRef.current &&
          autoCashout1Ref.current >= 1.1 &&
          cur >= autoCashout1Ref.current &&
          autoCashout1Ref.current < aviatorCrashPointRef.current
        ) {
          void cashoutAviatorSlotRef.current(1, autoCashout1Ref.current);
        }
        if (
          box2ModeRef.current === 'auto' &&
          box2ActiveRef.current &&
          !box2SettledRef.current &&
          autoCashout2Ref.current >= 1.1 &&
          cur >= autoCashout2Ref.current &&
          autoCashout2Ref.current < aviatorCrashPointRef.current
        ) {
          void cashoutAviatorSlotRef.current(2, autoCashout2Ref.current);
        }

        if (cur >= aviatorCrashPointRef.current) {
          if (frameTimerId) {
            window.clearInterval(frameTimerId);
            frameTimerId = null;
          }
          runCrashedPhase(aviatorCrashPointRef.current);
          return;
        }

        aviatorMultRef.current = cur;
        setAviatorMult(cur);
        AviatorAudio.updateFlightPitch(cur);
      }, 75);
    };

    const runCrashedPhase = (crashMult: number) => {
      if (cancelled) return;
      aviatorPhaseRef.current = 'crashed';
      aviatorMultRef.current = crashMult;
      setAviatorMult(crashMult);
      setAviatorPhase('crashed');
      AviatorAudio.playFlyAway();

      const nowInfo = compute24HourPeriod('aviator', 1);
      const outcomePrefix = 'Flew away';
      setLast10((prev) => [
        {
          periodId: nowInfo.periodId,
          endTime24h: nowInfo.clock24h,
          multiplier: crashMult,
          outcome: `${outcomePrefix} @ ${crashMult.toFixed(2)}x`,
        },
        ...prev,
      ].slice(0, 10));

      if (box1ActiveRef.current && !box1SettledRef.current) {
        const locked1 = box1LockedRef.current;
        box1SettledRef.current = true;
        box1ActiveRef.current = false;
        box1LockedRef.current = null;
        setBox1Active(false);
        setBox1StakedDisplay(0);
        if (locked1) {
          void settleInstantBetRef.current(
            `Slot 1 Crashed @ ${crashMult.toFixed(2)}x`,
            locked1.amount,
            false,
            0,
            `${outcomePrefix} at ${crashMult.toFixed(2)}x`,
            crashMult,
            { aviatorAction: 'crash', betId: locked1.betId }
          );
        }
      }
      if (box2ActiveRef.current && !box2SettledRef.current) {
        const locked2 = box2LockedRef.current;
        box2SettledRef.current = true;
        box2ActiveRef.current = false;
        box2LockedRef.current = null;
        setBox2Active(false);
        setBox2StakedDisplay(0);
        if (locked2) {
          void settleInstantBetRef.current(
            `Slot 2 Crashed @ ${crashMult.toFixed(2)}x`,
            locked2.amount,
            false,
            0,
            `${outcomePrefix} at ${crashMult.toFixed(2)}x`,
            crashMult,
            { aviatorAction: 'crash', betId: locked2.betId }
          );
        }
      }

      phaseTimerId = window.setTimeout(() => {
        if (cancelled) return;
        roundCounter += 1;
        setAviatorRoundNo(roundCounter);
        runWaitingPhase();
      }, 2600);
    };

    runWaitingPhase();

    return () => {
      cancelled = true;
      AviatorAudio.stopFlightLoop();
      if (frameTimerId) window.clearInterval(frameTimerId);
      if (dripTimerId) window.clearInterval(dripTimerId);
      if (phaseTimerId) window.clearTimeout(phaseTimerId);
    };
  }, [gameId, ready]);

  // Immediate server wallet debit on Place Bet, immediate refund on Cancel
  const toggleAviatorQueue = async (slot: 1 | 2) => {
    const activeCrashId = 'aviator';
    const activeCrashLabel = 'Aviator';
    const currentQueued = slot === 1 ? box1QueuedRef.current : box2QueuedRef.current;
    if (!phoneToken) {
      setFeedback({ type: 'error', text: `Sign in with your mobile account to bet on ${activeCrashLabel}.` });
      return;
    }

    if (currentQueued !== null) {
      setSubmitting(true);
      try {
        const resp = await fetch('/api/games/bet', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${phoneToken}`,
          },
          body: JSON.stringify({
            gameId: activeCrashId,
            aviatorAction: 'cancel',
            betId: currentQueued.betId,
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          user?: UserProfile;
          gameBets?: GameBetRecord[];
          error?: string;
        };
        if (resp.ok && data.ok && data.user) {
          onUserUpdatedRef.current(data.user);
          if (data.gameBets) onGameBetsUpdatedRef.current(data.gameBets);
        }
        if (slot === 1) {
          box1QueuedRef.current = null;
          setBox1Queued(null);
        } else {
          box2QueuedRef.current = null;
          setBox2Queued(null);
        }
        setFeedback({ type: 'success', text: `Cancelled ₹${currentQueued.amount} bet and refunded to wallet.` });
      } catch {
        setFeedback({ type: 'error', text: `Unable to cancel ${activeCrashLabel} bet.` });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const stake = slot === 1 ? betAmount : betAmount2;
    if (stake < 10) {
      setFeedback({ type: 'error', text: `Minimum ${activeCrashLabel} bet is ₹10.` });
      return;
    }
    if (stake > user.balance) {
      setFeedback({ type: 'error', text: `Insufficient balance for this ${activeCrashLabel} bet.` });
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      const resp = await fetch('/api/games/bet', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${phoneToken}`,
        },
        body: JSON.stringify({
          gameId: activeCrashId,
          periodId: compute24HourPeriod(activeCrashId, 1).periodId,
          selection: `Slot ${slot} Bet`,
          amount: stake,
          aviatorAction: 'place',
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        betId?: string;
        user?: UserProfile;
        gameBets?: GameBetRecord[];
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.user || !data.betId) {
        throw new Error(data.error || `Could not place ${activeCrashLabel} bet.`);
      }

      onUserUpdatedRef.current(data.user);
      if (data.gameBets) onGameBetsUpdatedRef.current(data.gameBets);

      const q: QueuedAviatorBet = { amount: stake, betId: data.betId };
      if (slot === 1) {
        box1QueuedRef.current = q;
        setBox1Queued(q);
      } else {
        box2QueuedRef.current = q;
        setBox2Queued(q);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : `Unable to place ${activeCrashLabel} bet.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // =========================
  // MINES HANDLERS (NO Last 10)
  // =========================
  const startMinesRound = () => {
    if (!phoneToken) {
      setFeedback({ type: 'error', text: 'Sign in with your mobile account to play Mines.' });
      return;
    }
    if (betAmount < 1 || betAmount > user.balance) {
      setFeedback({ type: 'error', text: 'Insufficient balance for this Mines stake.' });
      return;
    }
    const indices = Array.from({ length: 25 }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(getSecureRandomFloat() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    setMinePositions(indices.slice(0, minesCount));
    setRevealedTiles([]);
    setMinesLockedBet(betAmount);
    setMinesActive(true);
    setMinesOver(false);
    setFeedback(null);
  };

  const revealMineTile = async (tileIdx: number) => {
    if (!minesActive || minesOver || revealedTiles.includes(tileIdx) || submitting) return;
    if (minePositions.includes(tileIdx)) {
      setMinesActive(false);
      setMinesOver(true);
      await settleInstantBet(
        `${minesCount} Mines · Tile ${tileIdx + 1}`,
        minesLockedBet,
        false,
        0,
        `Mine hit after ${revealedTiles.length} gems`
      );
    } else {
      const nextRevealed = [...revealedTiles, tileIdx];
      setRevealedTiles(nextRevealed);
      if (nextRevealed.length === 25 - minesCount) {
        const mult = calcMinesMultiplier(minesCount, nextRevealed.length);
        setMinesActive(false);
        setMinesOver(true);
        await settleInstantBet(
          `${minesCount} Mines · Full Clear`,
          minesLockedBet,
          true,
          mult,
          `Cleared all ${nextRevealed.length} safe gems`
        );
      }
    }
  };

  const cashoutMines = async () => {
    if (!minesActive || revealedTiles.length === 0 || submitting) return;
    const mult = calcMinesMultiplier(minesCount, revealedTiles.length);
    setMinesActive(false);
    setMinesOver(true);
    await settleInstantBet(
      `${minesCount} Mines · ${revealedTiles.length} Gems`,
      minesLockedBet,
      true,
      mult,
      `Cashed ${revealedTiles.length} gems @ ${mult}x`
    );
  };

  const pickRandomMineTile = () => {
    if (!minesActive) return;
    const unrevealed = Array.from({ length: 25 }, (_, i) => i).filter((i) => !revealedTiles.includes(i));
    if (unrevealed.length === 0) return;
    const pick = unrevealed[Math.floor(getSecureRandomFloat() * unrevealed.length)];
    void revealMineTile(pick);
  };

  // =========================
  // PLINKO HANDLER (Teal/Cyan Multi-Color Risk)
  // =========================
  const playPlinkoColor = (color: PlinkoColor) => {
    if (plinkoDropping || submitting) return;
    if (!phoneToken) {
      setFeedback({ type: 'error', text: 'Sign in with your mobile account to play Plinko.' });
      return;
    }
    if (betAmount < 10) {
      setFeedback({ type: 'error', text: 'Minimum Plinko bet is ₹10.' });
      return;
    }
    if (betAmount > user.balance) {
      setFeedback({ type: 'error', text: 'Insufficient balance for Plinko bet.' });
      return;
    }

    setFeedback(null);
    setPlinkoDropping(true);
    setPlinkoLastSlot(null);
    const steps: number[] = [];
    for (let r = 0; r < plinkoPins; r++) {
      steps.push(getSecureRandomFloat() < 0.5 ? 0 : 1);
    }

    let stepIdx = 0;
    let col = 0;
    setPlinkoBallPos({ row: 0, col: 0 });

    const intervalId = window.setInterval(() => {
      if (stepIdx < steps.length) {
        col += steps[stepIdx];
        stepIdx += 1;
        setPlinkoBallPos({ row: stepIdx, col });
      } else {
        window.clearInterval(intervalId);
        const buckets = PLINKO_ROWS_BY_PINS[plinkoPins][color];
        const slotIdx = Math.min(buckets.length - 1, Math.max(0, col));
        const mult = buckets[slotIdx];
        setPlinkoLastSlot({ color, idx: slotIdx, mult });
        setPlinkoDropping(false);
        void settleInstantBetRef.current(
          `${color} (${plinkoPins} Pins) · Slot ${slotIdx + 1}`,
          betAmount,
          mult > 0,
          mult,
          `${color} ball landed in ${mult}x`,
          mult
        );
      }
    }, 65);
    miniTimersRef.current.push(intervalId);
  };

  // =========================
  // COIN FLIP HANDLER
  // =========================
  const playCoinFlipRound = () => {
    if (coinFlipping || submitting) return;
    if (!phoneToken) {
      setFeedback({ type: 'error', text: 'Sign in with your mobile account to play Coin Flip.' });
      return;
    }
    if (betAmount < 10) {
      setFeedback({ type: 'error', text: 'Minimum Coin Flip bet is ₹10.' });
      return;
    }
    if (betAmount > user.balance) {
      setFeedback({ type: 'error', text: 'Insufficient balance for Coin Flip bet.' });
      return;
    }

    setFeedback(null);
    setCoinFlipping(true);
    const landedSide: CoinSide = getSecureRandomFloat() < 0.5 ? 'Crown' : 'Star';
    const pickedSide = coinPick;
    const betSnap = betAmount;
    const fullSpins = coinTurbo ? 720 : 1080;
    const currentMod = ((coinSpinAngle % 360) + 360) % 360;
    const targetMod = landedSide === 'Crown' ? 0 : 180;
    const deltaMod = (targetMod - currentMod + 360) % 360;
    const nextAngle = coinSpinAngle + fullSpins + deltaMod;
    setCoinSpinAngle(nextAngle);

    const flipDuration = coinTurbo ? 240 : 480;
    const tid = window.setTimeout(() => {
      const won = landedSide === pickedSide;
      setCoinFlipping(false);
      setCoinResult({ side: landedSide, won });
      setCoinStreak((prev) => (won ? prev + 1 : 0));
      setCoinHistory((prev) => [{ side: landedSide, won }, ...prev].slice(0, 12));
      void settleInstantBetRef.current(
        `Picked ${pickedSide}`,
        betSnap,
        won,
        won ? 1.94 : 0,
        `Coin landed on ${landedSide}`,
        won ? 1.94 : 0
      );
    }, flipDuration);
    miniTimersRef.current.push(tid);
  };

  const currentMinesMult = calcMinesMultiplier(minesCount, revealedTiles.length);
  const nextMinesMult = calcMinesMultiplier(minesCount, revealedTiles.length + 1);
  const myMiniBets = useMemo(() => gameBets.filter((b) => b.gameId === gameId), [gameBets, gameId]);

  const aviatorLiveStaked =
    (box1Queued ? box1Queued.amount : 0) +
    (box2Queued ? box2Queued.amount : 0) +
    box1StakedDisplay +
    box2StakedDisplay;

  // Aviator trajectory coords (SVG viewBox 600x280) with smooth high-altitude hovering swing
  const normProgress = aviatorPhase === 'flying' ? Math.min(1, Math.log10(Math.max(1, aviatorMult)) / Math.log10(4.2)) : 0;
  const hoverPhase = sunburstAngle * 0.19;
  const hoverAmplitude = normProgress > 0.35 ? (normProgress - 0.35) / 0.65 : 0;
  const hoverSwingY = aviatorPhase === 'flying' ? Math.sin(hoverPhase) * 20 * (0.28 + hoverAmplitude * 0.72) : 0;
  const hoverSwingX = aviatorPhase === 'flying' ? Math.sin(hoverPhase * 0.65) * 11 * hoverAmplitude : 0;
  const hoverPitch = aviatorPhase === 'flying' ? -13 + Math.cos(hoverPhase) * 5.2 * (0.3 + hoverAmplitude * 0.7) : -4;
  const planeX = aviatorPhase === 'waiting' ? 46 : 36 + normProgress * 444 + hoverSwingX;
  const planeY = aviatorPhase === 'waiting' ? 240 : 246 - Math.pow(normProgress, 0.9) * 172 + hoverSwingY;
  const ctrlX = 36 + (planeX - 36) * 0.54;
  const totalLiveWin = simFeedRows.reduce((sum, row) => {
    const won =
      (aviatorPhase === 'flying' || aviatorPhase === 'crashed') &&
      aviatorMult >= row.targetMult &&
      !(aviatorPhase === 'crashed' && row.targetMult > aviatorCrashPointRef.current);
    return sum + (won ? row.bet * row.targetMult : 0);
  }, 0);

  return (
    <div className="space-y-4">
      {/* White & Royal Blue Maharaj Games Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 hover:text-orange-700 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Back</span>
        </button>
        <div className="text-sm font-black tracking-tight text-orange-700">
          MAHARAJ GAMES · <span className="text-slate-900">{gameLabelMap[gameId]}</span>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-900 tabular-nums">
          <span>
            ₹{Number(user.balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <button
            type="button"
            onClick={() => onNavigateWallet('deposit')}
            className="px-3 py-1 rounded-full royal-blue-gradient text-white font-sans font-bold hover:opacity-95 cursor-pointer"
          >
            Deposit
          </button>
        </div>
      </div>

      {!ready ? (
        <ProvablyFairLoading gameId={gameId} progress={loadingProgress} />
      ) : (
        <>
          {/* ================================================= */}
          {/* AVIATOR (Exact Obsidian Video UI & Dual Green Panels) */}
          {/* ================================================= */}
          {gameId === 'aviator' && (
            <div className="bg-[#0E0E0E] border border-[#222325] rounded-2xl overflow-hidden text-white shadow-2xl">
              {/* Header Bar */}
              <div className="bg-[#1B1C1D] border-b border-[#2C2D30] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-[22px] font-black italic tracking-tight text-[#E50539] leading-none">
                    Aviator
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHelpModal((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#2C2D30] hover:bg-[#3A3B3F] text-zinc-200 text-[11px] font-semibold cursor-pointer"
                  >
                    <HelpCircle className="w-3 h-3 text-amber-400" />
                    <span>How to play?</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAviatorMuted((m) => !m)}
                    aria-label={aviatorMuted ? 'Unmute Aviator sound' : 'Mute Aviator sound'}
                    className="w-7 h-7 rounded-full bg-[#2C2D30] hover:bg-[#3A3B3F] text-zinc-200 flex items-center justify-center cursor-pointer"
                  >
                    {aviatorMuted ? <VolumeX className="w-3.5 h-3.5 text-zinc-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                  </button>
                </div>
                <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
                  {aviatorLiveStaked > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#E50539]/20 border border-[#E50539]/50 text-rose-200 text-[10px] font-bold">
                      Staked ₹{aviatorLiveStaked.toFixed(0)}
                    </span>
                  )}
                  <span className="font-bold text-[#28A909] text-sm">
                    {Number(user.balance || 0).toFixed(2)}{' '}
                    <span className="text-zinc-400 font-sans font-medium text-[11px]">INR</span>
                  </span>
                </div>
              </div>

              <div className="p-2 sm:p-3 space-y-2.5">
                {showHelpModal && (
                  <div className="p-3 rounded-xl bg-[#1B1C1D] border border-[#2C2D30] text-xs text-zinc-300">
                    Place one or two independent bets before takeoff. Cancel anytime before takeoff for an instant refund. Press <strong className="text-white">Cash Out</strong> before the plane flies away to lock your multiplier!
                  </div>
                )}

                {/* Top Multiplier Pill Ribbon + Quiet Round ID / Ping Strip */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {last10.slice(0, 16).map((item, idx) => (
                      <span
                        key={`${item.periodId}_${idx}`}
                        className={`px-2 py-0.5 rounded-full font-mono font-bold text-[11px] tabular-nums shrink-0 ${
                          item.multiplier >= 10
                            ? 'text-[#C017B4] bg-[#C017B4]/15'
                            : item.multiplier >= 2
                            ? 'text-[#913EF8] bg-[#913EF8]/15'
                            : 'text-[#34B4FF] bg-[#34B4FF]/10'
                        }`}
                      >
                        {Number(item.multiplier).toFixed(2)}x
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 px-0.5">
                    <span>Round ID: {last10[0]?.periodId || 'LIVE'}</span>
                    <span className="text-emerald-400/90">Ping 38ms</span>
                  </div>
                </div>

                {/* Black Sunburst Flight Stage */}
                <div className="relative h-64 sm:h-80 rounded-2xl overflow-hidden border border-[#232427] bg-black">
                  {/* Rotating Subtle Dark-Gray Sunburst from Bottom-Left */}
                  <div
                    className="absolute -left-[40%] -bottom-[55%] w-[210%] h-[210%] pointer-events-none"
                    style={{
                      background:
                        'repeating-conic-gradient(from 0deg at 50% 50%, #151618 0deg 6deg, #000000 6deg 12deg)',
                      transform: `rotate(${sunburstAngle * 0.2}deg)`,
                      transformOrigin: 'center center',
                      transition: 'transform 75ms linear',
                    }}
                  />
                  {/* Video-matched blue radial aura behind center multiplier */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        aviatorPhase === 'flying'
                          ? 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.18) 0%, rgba(14,165,233,0.06) 32%, rgba(0,0,0,0.48) 65%, rgba(0,0,0,0.88) 100%)'
                          : aviatorPhase === 'crashed'
                          ? 'radial-gradient(circle at 50% 48%, rgba(229,5,57,0.16) 0%, rgba(0,0,0,0.52) 60%, rgba(0,0,0,0.9) 100%)'
                          : 'radial-gradient(circle at 46% 48%, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.55) 75%, rgba(0,0,0,0.88) 100%)',
                    }}
                  />

                  <svg viewBox="0 0 600 280" className="w-full h-full absolute inset-0" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="aviatorAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgba(229, 5, 57, 0.38)" />
                        <stop offset="100%" stopColor="rgba(229, 5, 57, 0.08)" />
                      </linearGradient>
                    </defs>

                    {aviatorPhase === 'flying' && (
                      <>
                        <path
                          d={`M 0 264 Q ${ctrlX} 262 ${planeX} ${planeY} L ${planeX} 264 Z`}
                          fill="url(#aviatorAreaFill)"
                        />
                        <path
                          d={`M 0 264 Q ${ctrlX} 262 ${planeX} ${planeY}`}
                          fill="none"
                          stroke="#E50539"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />
                      </>
                    )}

                    {/* Larger Video-proportioned Crimson Propeller Plane with smooth high-altitude hover & fly-away */}
                    <g
                      style={{
                        transform:
                          aviatorPhase === 'crashed'
                            ? 'translate(780px, -110px) scale(1.06) rotate(-24deg)'
                            : `translate(${planeX}px, ${planeY - 12}px) scale(1.12) rotate(${hoverPitch}deg)`,
                        opacity: aviatorPhase === 'crashed' ? 0 : 1,
                        transition:
                          aviatorPhase === 'crashed'
                            ? 'transform 520ms cubic-bezier(0.25, 0.1, 0.25, 1), opacity 480ms ease-in'
                            : 'transform 75ms linear',
                      }}
                    >
                      {/* Spinning front propeller blur */}
                      <ellipse cx="32" cy="1" rx="2.6" ry="14" fill="rgba(255, 255, 255, 0.62)" />
                      <ellipse cx="32" cy="1" rx="1.3" ry="10.5" fill="#E50539" />
                      {/* Tail vertical fin with white accent stripe */}
                      <path d="M -30 2 L -39 -12 L -25 -10 L -19 1 Z" fill="#B8042E" />
                      <path d="M -35 -10 L -29 -9 L -26 0 L -30 0 Z" fill="#FF4D73" opacity="0.6" />
                      {/* Tail horizontal stabilizer */}
                      <path d="M -33 4 L -20 4 L -24 9 L -36 8 Z" fill="#FF3B66" />
                      {/* Landing gear strut & wheel */}
                      <path d="M 6 6 L 9 13 M 13 6 L 10 13" stroke="#7A031E" strokeWidth="1.6" />
                      <circle cx="9.5" cy="13.5" r="2.2" fill="#18181B" stroke="#E50539" strokeWidth="1" />
                      {/* Main fuselage */}
                      <path
                        d="M -30 2 L -17 -4 L 6 -5 L 24 -3 L 31 1 L 24 7 L -13 8 L -28 6 Z"
                        fill="#E50539"
                      />
                      {/* Sleek fuselage speed stripe */}
                      <path d="M -25 2.5 L 23 1.5 L 21 4 L -24 4.5 Z" fill="#FF8AA4" opacity="0.45" />
                      {/* Cockpit glass */}
                      <path d="M 1 -4 L 14 -3.5 L 18 0 L 2 0 Z" fill="#2A040E" />
                      <path d="M 4 -3 L 10 -3 L 12 -1 L 5 -1 Z" fill="#FCA5A5" opacity="0.55" />
                      {/* Upper biplane wing */}
                      <path d="M -6 -4 L 11 -14 L 18 -13 L 5 -3.5 Z" fill="#FF3B66" />
                      {/* Wing strut */}
                      <line x1="7" y1="-8" x2="8" y2="9" stroke="#7A031E" strokeWidth="1.5" />
                      {/* Lower biplane wing */}
                      <path d="M -3 6 L 11 18 L 18 16.5 L 6 5.5 Z" fill="#B8042E" />
                      {/* Nose spinner cone */}
                      <circle cx="29" cy="1" r="2.3" fill="#FF8AA4" />
                    </g>
                  </svg>

                  {/* Center Readout Overlay */}
                  <div className="relative z-10 h-full flex flex-col items-center justify-center p-4 text-center">
                    {aviatorPhase === 'waiting' && (
                      <div className="space-y-3 max-w-[250px] w-full flex flex-col items-center">
                        {/* UFC | Aviator Official Partners Lockup */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-center gap-2.5 leading-none">
                            <span className="text-xl sm:text-2xl font-black italic tracking-tighter text-white drop-shadow">
                              UFC
                            </span>
                            <span className="w-px h-5 bg-white/40" aria-hidden="true" />
                            <span className="text-xl sm:text-2xl font-black italic tracking-tight text-[#E50539] drop-shadow">
                              Aviator
                            </span>
                          </div>
                          <div className="text-[9px] font-bold uppercase tracking-[0.26em] text-zinc-400">
                            Official Partners
                          </div>
                        </div>

                        <div className="w-full max-w-[205px] space-y-1.5">
                          <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                            <div
                              className="h-full bg-[#E50539] transition-all duration-75 rounded-full"
                              style={{ width: `${aviatorWaitProgress}%` }}
                            />
                          </div>
                          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-300">
                            Waiting for next round ·{' '}
                            <span className="font-mono text-white tabular-nums">{aviatorWaitSec}s</span>
                          </div>
                        </div>

                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[9.5px] font-bold tracking-wider text-zinc-300">
                          <span className="text-white font-black">SPRIBE</span>
                          <span className="text-zinc-500">·</span>
                          <span>Official Game</span>
                        </div>
                      </div>
                    )}

                    {aviatorPhase === 'flying' && (
                      <div className="text-5xl sm:text-[62px] font-black font-sans tabular-nums tracking-tight text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.85)]">
                        {aviatorMult.toFixed(2)}x
                      </div>
                    )}

                    {aviatorPhase === 'crashed' && (
                      <div className="space-y-0.5">
                        <div className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-white drop-shadow">
                          FLEW AWAY!
                        </div>
                        <div className="text-5xl sm:text-[62px] font-black font-sans tabular-nums tracking-tight text-[#E50539] drop-shadow-[0_2px_20px_rgba(229,5,57,0.45)]">
                          {aviatorMult.toFixed(2)}x
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom-Right Live Player Portrait Avatar Stack */}
                  <div className="absolute bottom-2.5 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 border border-white/10 text-[11px] font-mono text-zinc-200 tabular-nums">
                    <span className="inline-flex -space-x-1.5">
                      {GLAM_AVATAR_URLS.slice(0, 3).map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt=""
                          className="w-5 h-5 rounded-full object-cover border border-black"
                        />
                      ))}
                    </span>
                    <span className="font-bold">{simPlayerCount.toLocaleString()}</span>
                  </div>
                </div>

                {/* Dual Independent Dark Bet / Auto Panels */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {([1, 2] as const).map((slot) => {
                    const isSlot1 = slot === 1;
                    const mode = isSlot1 ? box1Mode : box2Mode;
                    const setMode = isSlot1 ? setBox1Mode : setBox2Mode;
                    const amt = isSlot1 ? betAmount : betAmount2;
                    const setAmt = isSlot1 ? setBetAmount : setBetAmount2;
                    const active = isSlot1 ? box1Active : box2Active;
                    const queued = isSlot1 ? box1Queued : box2Queued;
                    const stakedDisp = isSlot1 ? box1StakedDisplay : box2StakedDisplay;
                    const autoX = isSlot1 ? autoCashout1 : autoCashout2;
                    const setAutoX = isSlot1 ? setAutoCashout1 : setAutoCashout2;

                    return (
                      <div key={slot} className="bg-[#1B1C1D] border border-[#2C2D30] rounded-2xl p-2.5 sm:p-3 space-y-2.5">
                        <div className="flex items-center justify-center">
                          <div className="inline-flex bg-[#0E0E0E] rounded-full p-0.5 border border-[#2C2D30]">
                            <button
                              type="button"
                              onClick={() => setMode('bet')}
                              className={`px-6 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                mode === 'bet' ? 'bg-[#2C2D30] text-white' : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              Bet
                            </button>
                            <button
                              type="button"
                              onClick={() => setMode('auto')}
                              className={`px-6 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                mode === 'auto' ? 'bg-[#2C2D30] text-white' : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              Auto
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-12 gap-2.5 items-center">
                          <div className="col-span-6 space-y-1.5">
                            <div className="flex items-center justify-between bg-[#0E0E0E] border border-[#2C2D30] rounded-full px-1.5 py-1 gap-1">
                              <button
                                type="button"
                                disabled={active || queued !== null}
                                onClick={() => setAmt((v) => Math.max(10, v - 10))}
                                className="w-6 h-6 rounded-full bg-[#2C2D30] text-zinc-200 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                inputMode="decimal"
                                min={10}
                                max={100000}
                                step="any"
                                disabled={active || queued !== null}
                                value={amt || ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw === '') {
                                    setAmt(0);
                                    return;
                                  }
                                  const parsed = Number(raw);
                                  if (Number.isFinite(parsed) && parsed >= 0) {
                                    setAmt(Math.min(100000, parsed));
                                  }
                                }}
                                onBlur={() => setAmt((v) => (v < 10 ? 10 : Number(v.toFixed(2))))}
                                aria-label={`Aviator slot ${slot} bet amount`}
                                className="w-full min-w-0 bg-transparent font-mono font-bold text-xs text-white text-center outline-none tabular-nums"
                              />
                              <button
                                type="button"
                                disabled={active || queued !== null}
                                onClick={() => setAmt((v) => Math.min(100000, (v < 10 ? 0 : v) + 10))}
                                className="w-6 h-6 rounded-full bg-[#2C2D30] text-zinc-200 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-1">
                              {[10, 100, 500, 1000].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  disabled={active || queued !== null}
                                  onClick={() => setAmt(preset)}
                                  className={`py-0.5 rounded-full font-mono text-[11px] font-semibold cursor-pointer tabular-nums ${
                                    amt === preset
                                      ? 'bg-[#3A3B3F] text-white border border-zinc-500'
                                      : 'bg-[#141517] text-zinc-300 border border-[#2C2D30] hover:bg-[#232427]'
                                  }`}
                                >
                                  {preset.toLocaleString()}
                                </button>
                              ))}
                            </div>
                            {mode === 'auto' && (
                              <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                                <span>Auto Cashout</span>
                                <input
                                  type="number"
                                  step="0.1"
                                  min="1.1"
                                  value={autoX}
                                  onChange={(e) => setAutoX(Math.max(1.1, Number(e.target.value) || 2))}
                                  className="w-16 px-2 py-0.5 rounded bg-[#0E0E0E] border border-[#2C2D30] font-mono text-white text-right"
                                />
                              </div>
                            )}
                          </div>

                          <div className="col-span-6">
                            {aviatorPhase === 'flying' && active ? (
                              <button
                                type="button"
                                onClick={() => void cashoutAviatorSlot(slot, aviatorMult)}
                                className="w-full h-[78px] rounded-2xl bg-[#D07206] hover:bg-[#E07F0E] border border-[#FFBD69]/60 text-white font-bold text-sm flex flex-col items-center justify-center shadow-lg cursor-pointer"
                              >
                                <span className="uppercase tracking-wide text-xs font-extrabold">Cash Out</span>
                                <span className="font-mono text-base font-black tabular-nums">
                                  {(stakedDisp * aviatorMult).toFixed(2)} INR
                                </span>
                              </button>
                            ) : queued !== null ? (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void toggleAviatorQueue(slot)}
                                className="w-full h-[78px] rounded-2xl bg-[#CB011A] hover:bg-[#DC0C25] border border-[#FF6B7D]/50 text-white font-bold text-sm flex flex-col items-center justify-center shadow-lg cursor-pointer"
                              >
                                <span className="uppercase tracking-wide text-sm font-extrabold">Cancel</span>
                                <span className="font-mono text-[11px] text-rose-100 tabular-nums">
                                  {aviatorPhase === 'waiting' ? 'Staked' : 'Next Round'} · {queued.amount.toFixed(0)} INR
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void toggleAviatorQueue(slot)}
                                className="w-full h-[78px] rounded-2xl bg-[#28A909] hover:bg-[#31BF0D] border border-[#B2F2A3]/40 text-white font-bold flex flex-col items-center justify-center shadow-lg disabled:opacity-50 cursor-pointer"
                              >
                                <span className="text-base font-extrabold leading-tight">
                                  {aviatorPhase === 'waiting' ? 'Bet' : 'Bet'}
                                </span>
                                <span className="font-mono text-xs sm:text-sm font-bold tabular-nums">
                                  {amt.toFixed(2)} INR
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Dark Live Bets Table */}
                <div className="bg-[#1B1C1D] border border-[#2C2D30] rounded-2xl overflow-hidden">
                  <div className="px-3 pt-2.5 pb-2 space-y-2 border-b border-[#2C2D30]">
                    <div className="flex items-center justify-center">
                      <div className="inline-flex bg-[#0E0E0E] rounded-full p-0.5 border border-[#2C2D30]">
                        {(
                          [
                            { id: 'all', label: 'All Bets' },
                            { id: 'previous', label: 'Previous' },
                            { id: 'top', label: 'Top' },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setAviatorTab(t.id)}
                            className={`px-5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                              aviatorTab === t.id ? 'bg-[#2C2D30] text-white' : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs px-1">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex -space-x-1.5">
                          {GLAM_AVATAR_URLS.slice(3, 6).map((src, i) => (
                            <img
                              key={i}
                              src={src}
                              alt=""
                              className="w-6 h-6 rounded-full object-cover border border-[#1B1C1D]"
                            />
                          ))}
                        </span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {simTotalBetsCount.toLocaleString()} Bets
                        </span>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-extrabold text-sm text-white tabular-nums">
                          {totalLiveWin.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] text-zinc-400">Total win INR</div>
                      </div>
                    </div>
                  </div>

                  {aviatorTab === 'all' && (
                    <div className="text-xs">
                      <div className="grid grid-cols-12 px-3 py-1.5 text-[10px] font-semibold text-zinc-500 bg-[#141517]">
                        <span className="col-span-4">Player</span>
                        <span className="col-span-3 text-right">Bet INR</span>
                        <span className="col-span-2 text-center">X</span>
                        <span className="col-span-3 text-right">Win INR</span>
                      </div>
                      <div className="divide-y divide-[#252629] max-h-80 overflow-y-auto">
                        {myMiniBets.slice(0, 3).map((b) => (
                          <div
                            key={b.id}
                            className={`grid grid-cols-12 items-center px-3 py-2 ${
                              b.status === 'Won' ? 'bg-[#123405]' : 'bg-[#23191A]'
                            }`}
                          >
                            <div className="col-span-4 flex items-center gap-2 min-w-0">
                              <img
                                src={getPlayerAvatarUrl(user.avatarId)}
                                alt={user.fullName}
                                className="w-6 h-6 rounded-full object-cover border border-white/20 shrink-0"
                              />
                              <span className="font-bold text-white truncate">{user.fullName}</span>
                            </div>
                            <span className="col-span-3 text-right font-mono text-zinc-200 tabular-nums">
                              {b.amount.toFixed(2)}
                            </span>
                            <span className="col-span-2 text-center">
                              {b.multiplier > 0 ? (
                                <span className="px-1.5 py-0.5 rounded-full bg-black/50 text-[#34B4FF] font-mono font-bold text-[10px]">
                                  {b.multiplier}x
                                </span>
                              ) : (
                                <span className="text-zinc-500">—</span>
                              )}
                            </span>
                            <span
                              className={`col-span-3 text-right font-mono font-bold tabular-nums ${
                                b.status === 'Won' ? 'text-[#28A909]' : 'text-zinc-400'
                              }`}
                            >
                              {b.status === 'Won' ? b.payout.toFixed(2) : b.status === 'Pending' ? 'Live' : '0.00'}
                            </span>
                          </div>
                        ))}
                        {simFeedRows.map((row) => {
                          const cashedOut =
                            (aviatorPhase === 'flying' || aviatorPhase === 'crashed') &&
                            aviatorMult >= row.targetMult &&
                            !(aviatorPhase === 'crashed' && row.targetMult > aviatorCrashPointRef.current);
                          const rowPayout = cashedOut ? row.bet * row.targetMult : 0;
                          return (
                            <div
                              key={row.id}
                              className={`grid grid-cols-12 items-center px-3 py-1.5 transition-colors ${
                                cashedOut ? 'bg-[#123405] border-l-2 border-[#28A909]' : 'bg-[#141517]'
                              }`}
                            >
                              <div className="col-span-4 flex items-center gap-2 min-w-0">
                                <img
                                  src={row.avatarUrl}
                                  alt=""
                                  className="w-6 h-6 rounded-full object-cover border border-white/15 shrink-0"
                                />
                                <span className="font-mono text-zinc-300 truncate">{row.masked}</span>
                              </div>
                              <span className="col-span-3 text-right font-mono text-zinc-200 tabular-nums">
                                {row.bet.toFixed(2)}
                              </span>
                              <span className="col-span-2 text-center">
                                {cashedOut ? (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-full font-mono font-bold text-[10px] ${
                                      row.targetMult >= 10
                                        ? 'text-[#C017B4] bg-black/50'
                                        : row.targetMult >= 2
                                        ? 'text-[#913EF8] bg-black/50'
                                        : 'text-[#34B4FF] bg-black/50'
                                    }`}
                                  >
                                    {row.targetMult.toFixed(2)}x
                                  </span>
                                ) : (
                                  <span className="text-zinc-600">—</span>
                                )}
                              </span>
                              <span
                                className={`col-span-3 text-right font-mono font-bold tabular-nums ${
                                  cashedOut ? 'text-[#28A909]' : 'text-zinc-500'
                                }`}
                              >
                                {cashedOut ? rowPayout.toFixed(2) : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {aviatorTab === 'previous' && (
                    <div className="divide-y divide-[#252629] text-xs bg-[#141517] max-h-80 overflow-y-auto">
                      {last10.slice(0, 12).map((entry, idx) => (
                        <div key={idx} className="px-4 py-2.5 flex items-center justify-between">
                          <span className="font-mono text-zinc-400">{entry.periodId}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono font-bold text-[11px] ${
                              entry.multiplier >= 10
                                ? 'text-[#C017B4] bg-[#C017B4]/15'
                                : entry.multiplier >= 2
                                ? 'text-[#913EF8] bg-[#913EF8]/15'
                                : 'text-[#34B4FF] bg-[#34B4FF]/10'
                            }`}
                          >
                            {Number(entry.multiplier).toFixed(2)}x
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {aviatorTab === 'top' && (
                    <div className="divide-y divide-[#252629] text-xs bg-[#141517] max-h-80 overflow-y-auto">
                      {[...last10]
                        .sort((a, b) => b.multiplier - a.multiplier)
                        .slice(0, 12)
                        .map((entry, idx) => (
                          <div key={idx} className="px-4 py-2.5 flex items-center justify-between">
                            <span className="font-mono text-zinc-400">
                              #{idx + 1} · {entry.periodId}
                            </span>
                            <span className="px-2 py-0.5 rounded-full font-mono font-bold text-[11px] text-[#C017B4] bg-[#C017B4]/15">
                              {Number(entry.multiplier).toFixed(2)}x
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                {/* Provably Fair Footer */}
                <div className="flex items-center justify-between px-2 pt-0.5 text-[10px] text-zinc-500">
                  <span>Provably Fair · Round #{aviatorRoundNo}</span>
                  <span>Maharaj Games</span>
                </div>
              </div>
            </div>
          )}

          {/* ================================================= */}
          {/* CRICKET CRASH (Canvas + Synth Audio + Real Wallet) */}
          {/* ================================================= */}
          {gameId === 'cricket' && (
            <CricketCrashGame
              user={user}
              phoneToken={phoneToken}
              gameBets={gameBets}
              onUserUpdated={onUserUpdated}
              onGameBetsUpdated={onGameBetsUpdated}
              onSyncAccount={onSyncAccount}
            />
          )}

          {/* ================================================= */}
          {/* MINES (Upgraded Provably-Fair Edition, NO Last 10) */}
          {/* ================================================= */}
          {gameId === 'mines' && (
            <div className="rounded-2xl overflow-hidden bg-gradient-to-b from-[#073B7A] via-[#0B4EA8] to-[#062C5E] border border-sky-400/25 p-4 sm:p-5 space-y-4 text-white shadow-xl">
              {/* Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-3.5 py-1 rounded-full bg-[#0964D3] border border-sky-300/30 text-sm font-black tracking-wide">
                    MINES
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHelpModal((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    How to Play?
                  </button>
                </div>
                <div className="px-3.5 py-1 rounded-full bg-[#05295C] border border-sky-300/25 font-mono font-bold text-xs tabular-nums text-amber-300">
                  Next Win: {minesActive ? (minesLockedBet * nextMinesMult).toFixed(2) : (betAmount * nextMinesMult).toFixed(2)} INR ({nextMinesMult}x)
                </div>
              </div>

              {showHelpModal && (
                <div className="p-3 rounded-xl bg-[#05295C] border border-sky-300/25 text-xs text-sky-100 leading-relaxed">
                  Select how many hidden bombs (1–24) to place on the 5×5 board, set your bet, and press <strong>BET</strong>. Uncover emerald gems to climb the multiplier ladder, and press <strong>CASHOUT</strong> anytime before hitting a mine!
                </div>
              )}

              {/* Encrypted Result Hash Bar */}
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#05295C]/80 border border-sky-300/20 text-[11px]">
                <span className="text-sky-200 truncate font-mono">
                  Encrypted Result: <span className="text-white">{pfHash.slice(0, 26)}...</span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyHash()}
                    title="Copy hash"
                    className="w-6 h-6 rounded-md bg-[#0B4EA8] border border-sky-300/30 flex items-center justify-center cursor-pointer"
                  >
                    {copiedHash ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPfHash(generateHashHex(gameId))}
                    title="Rotate seed"
                    className="w-6 h-6 rounded-md bg-[#0B4EA8] border border-sky-300/30 flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Quick Mines Presets + Info Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  {[1, 3, 5, 10, 20].map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={minesActive}
                      onClick={() => setMinesCount(m)}
                      className={`px-2.5 py-1 rounded-full font-mono text-[11px] font-bold cursor-pointer border ${
                        minesCount === m
                          ? 'bg-amber-400 text-slate-950 border-white'
                          : 'bg-[#06326E] text-sky-100 border-sky-300/20 hover:border-amber-300'
                      }`}
                    >
                      {m} {m === 1 ? 'Mine' : 'Mines'}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-sky-100 text-[11px]">
                  Safe Found: <strong className="text-emerald-300">{revealedTiles.length}</strong>/{25 - minesCount}
                </span>
              </div>

              {/* 5x5 Upgraded 3D Mines Board */}
              <div className="max-w-md mx-auto grid grid-cols-5 gap-2.5 bg-[#041D42] p-3.5 rounded-2xl border border-sky-400/25 shadow-[inset_0_4px_20px_rgba(0,0,0,0.65)]">
                {Array.from({ length: 25 }).map((_, idx) => {
                  const isRevealed = revealedTiles.includes(idx);
                  const isMine = minePositions.includes(idx);
                  const showMine = minesOver && isMine;
                  const showSafe = isRevealed && !isMine;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!minesActive || isRevealed}
                      onClick={() => void revealMineTile(idx)}
                      className={`aspect-square rounded-xl flex items-center justify-center font-bold transition-all cursor-pointer border-b-4 shadow-lg ${
                        showMine
                          ? 'bg-gradient-to-b from-rose-500 via-red-600 to-red-800 border-red-950 text-white scale-95 shadow-rose-500/30'
                          : showSafe
                          ? 'bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-700 border-emerald-900 text-white shadow-emerald-500/30'
                          : minesOver
                          ? 'bg-[#082B59] border-[#041733] text-sky-400/30'
                          : 'bg-gradient-to-b from-[#1A73E8] via-[#1359B8] to-[#0C408A] border-[#06224D] hover:brightness-115 active:translate-y-0.5 text-sky-100/75'
                      }`}
                    >
                      {showMine ? (
                        <svg viewBox="0 0 40 40" className="w-8 h-8 drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]">
                          <path d="M25,11 C28,7 31,7 33,5" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                          <circle cx="33.5" cy="5" r="2.8" fill="#EF4444" />
                          <circle cx="33.5" cy="5" r="1.4" fill="#FEF08A" />
                          <rect x="20" y="9" width="7" height="4.5" rx="1.2" transform="rotate(28 23 11)" fill="#475569" stroke="#FCA5A5" strokeWidth="1" />
                          <circle cx="18" cy="24" r="11.5" fill="#0F172A" stroke="#FCA5A5" strokeWidth="1.6" />
                          <ellipse cx="14" cy="19" rx="3.2" ry="1.8" transform="rotate(-30 14 19)" fill="rgba(255,255,255,0.45)" />
                        </svg>
                      ) : showSafe ? (
                        <svg viewBox="0 0 40 40" className="w-8 h-8 drop-shadow-[0_3px_6px_rgba(16,185,129,0.45)]">
                          <polygon points="20,4 35,15 29,35 11,35 5,15" fill="#A7F3D0" stroke="#FFFFFF" strokeWidth="1.6" />
                          <polygon points="20,9 29,16 25,30 15,30 11,16" fill="#059669" />
                          <polygon points="20,4 29,16 20,20 11,16" fill="rgba(255,255,255,0.45)" />
                        </svg>
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-b from-sky-200/40 to-sky-400/10 shadow-inner border border-white/10" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={!minesActive}
                  onClick={pickRandomMineTile}
                  className="px-4 py-1.5 rounded-full bg-[#0C5BC0] border border-sky-300/30 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  RANDOM TILE
                </button>

                <button
                  type="button"
                  onClick={() => setMinesAutoGame((v) => !v)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0C5BC0] border border-sky-300/30 cursor-pointer"
                >
                  <span
                    className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                      minesAutoGame ? 'bg-emerald-400 justify-end' : 'bg-slate-600 justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white" />
                  </span>
                  <span>Auto Pick</span>
                </button>

                <div className="flex items-center gap-1.5 bg-[#0C5BC0] border border-sky-300/30 rounded-full px-3 py-1">
                  <span>Mines:</span>
                  <select
                    disabled={minesActive}
                    value={minesCount}
                    onChange={(e) => setMinesCount(Number(e.target.value))}
                    className="bg-transparent font-mono font-bold text-white focus:outline-none"
                  >
                    {[1, 2, 3, 5, 7, 10, 15, 20, 24].map((m) => (
                      <option key={m} value={m} className="bg-[#0B4EA8]">
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Unified Bottom Pill Bet Bar */}
              <div className="bg-[#05295C] border border-sky-300/20 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2 bg-[#07387D] border border-sky-300/25 rounded-full px-3 py-1">
                    <div className="text-left pr-1">
                      <div className="text-[9px] text-sky-200 leading-none">Bet INR</div>
                      <div className="flex items-center">
                        <span className="text-[10px] font-bold text-sky-200 mr-0.5">₹</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={1}
                          max={100000}
                          step="any"
                          disabled={minesActive}
                          value={betAmount || ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              setBetAmount(0);
                              return;
                            }
                            const parsed = Number(raw);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              setBetAmount(Math.min(100000, parsed));
                            }
                          }}
                          onBlur={() => setBetAmount((v) => (v < 1 ? 1 : Number(v.toFixed(2))))}
                          aria-label="Mines bet amount"
                          className="w-16 bg-transparent font-mono font-bold text-xs text-white outline-none tabular-nums"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={minesActive}
                      onClick={() => setBetAmount((v) => (v <= 10 ? Math.max(1, v - 1) : v - 10))}
                      className="w-7 h-7 rounded-full bg-[#0E5BB5] border border-sky-300/30 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={minesActive}
                      onClick={() => setShowCoinPresets((v) => !v)}
                      title="Quick stakes"
                      className="w-7 h-7 rounded-full bg-[#0E5BB5] border border-sky-300/30 flex items-center justify-center cursor-pointer"
                    >
                      <Coins className="w-3.5 h-3.5 text-amber-300" />
                    </button>
                    <button
                      type="button"
                      disabled={minesActive}
                      onClick={() => setBetAmount((v) => Math.min(100000, v < 10 ? v + 1 : v + 10))}
                      className="w-7 h-7 rounded-full bg-[#0E5BB5] border border-sky-300/30 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {minesActive ? (
                  <button
                    type="button"
                    disabled={revealedTiles.length === 0 || submitting}
                    onClick={() => void cashoutMines()}
                    className="flex-1 sm:flex-none px-8 py-3 rounded-full bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 disabled:opacity-50 cursor-pointer tabular-nums shadow-lg"
                  >
                    CASHOUT {(minesLockedBet * currentMinesMult).toFixed(2)} INR ({currentMinesMult}x)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={startMinesRound}
                    className="flex-1 sm:flex-none px-12 py-3 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 hover:brightness-105 text-white font-black text-sm shadow-lg cursor-pointer"
                  >
                    BET
                  </button>
                )}
              </div>

              {!minesActive && (
                <div className="flex flex-wrap gap-1.5 justify-start">
                  {[10, 30, 50, 100, 300, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setBetAmount(amt)}
                      className={`px-3 py-1 rounded-full font-mono text-xs font-bold cursor-pointer ${
                        betAmount === amt ? 'bg-amber-400 text-slate-950' : 'bg-[#05295C] text-sky-100 border border-sky-300/25'
                      }`}
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================= */}
          {/* PLINKO (Upgraded Studio Cabinet + ₹10 Minimum)    */}
          {/* ================================================= */}
          {gameId === 'plinko' && (
            <div className="rounded-2xl overflow-hidden bg-gradient-to-b from-[#071A26] via-[#0B2D3D] to-[#06151E] border border-teal-400/30 p-4 sm:p-5 space-y-4 text-white shadow-2xl">
              {/* Top Pill Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-4 py-1 rounded-full bg-[#0E5E73] border border-teal-300/35 text-xs sm:text-sm font-black tracking-wide shadow">
                    PLINKO
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHelpModal((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    How to Play?
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center bg-[#062836] border border-teal-300/30 rounded-full p-0.5 text-[11px] font-bold">
                    <span className="px-2 text-teal-200">Pins:</span>
                    {([10, 12, 14] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        disabled={plinkoDropping}
                        onClick={() => setPlinkoPins(p)}
                        className={`px-2.5 py-0.5 rounded-full font-mono cursor-pointer ${
                          plinkoPins === p ? 'bg-teal-400 text-slate-950' : 'text-teal-100 hover:text-white'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono font-bold text-xs tabular-nums text-emerald-300">
                    {Number(user.balance || 0).toFixed(2)} INR
                  </span>
                </div>
              </div>

              {showHelpModal && (
                <div className="p-3 rounded-xl bg-[#072633] border border-teal-300/25 text-xs text-teal-100 leading-relaxed">
                  Minimum bet is ₹10. Choose your stake at the bottom and tap <strong>GREEN</strong> (steady payouts), <strong>YELLOW</strong> (balanced risk), or <strong>RED</strong> (up to 353x mega jackpot!). Each ball bounces down the {plinkoPins}-row pin pyramid into the matching colored row.
                </div>
              )}

              {/* Studio Obsidian Pyramid Peg Stage */}
              <div className="relative rounded-2xl bg-[radial-gradient(circle_at_50%_32%,#0F4C63_0%,#082534_55%,#040F17_100%)] border border-teal-400/25 p-3 sm:p-5 space-y-3 overflow-hidden shadow-[inset_0_8px_30px_rgba(0,0,0,0.65)]">
                <svg viewBox="0 0 420 270" className="w-full max-w-lg mx-auto block">
                  <defs>
                    <radialGradient id="plinkoPegGrad" cx="35%" cy="35%" r="65%">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="70%" stopColor="#CBD5E1" />
                      <stop offset="100%" stopColor="#64748B" />
                    </radialGradient>
                    <radialGradient id="plinkoBallGrad" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="#FEF08A" />
                      <stop offset="55%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#B45309" />
                    </radialGradient>
                  </defs>
                  {Array.from({ length: plinkoPins }).map((_, r) => {
                    const pegCount = r + 3;
                    const rowSpacingY = 235 / plinkoPins;
                    const y = 18 + r * rowSpacingY;
                    const spacing = Math.min(28, 360 / (plinkoPins + 2));
                    const startX = 210 - ((pegCount - 1) * spacing) / 2;
                    return Array.from({ length: pegCount }).map((__, c) => (
                      <circle
                        key={`peg_${r}_${c}`}
                        cx={startX + c * spacing}
                        cy={y}
                        r={3.1}
                        fill="url(#plinkoPegGrad)"
                      />
                    ));
                  })}

                  {plinkoBallPos && (
                    <>
                      <circle
                        cx={
                          210 +
                          (plinkoBallPos.col - plinkoBallPos.row / 2) * Math.min(28, 360 / (plinkoPins + 2))
                        }
                        cy={12 + plinkoBallPos.row * (235 / plinkoPins)}
                        r={10.5}
                        fill="rgba(251,191,36,0.28)"
                      />
                      <circle
                        cx={
                          210 +
                          (plinkoBallPos.col - plinkoBallPos.row / 2) * Math.min(28, 360 / (plinkoPins + 2))
                        }
                        cy={12 + plinkoBallPos.row * (235 / plinkoPins)}
                        r={6.8}
                        fill="url(#plinkoBallGrad)"
                        stroke="#FEF3C7"
                        strokeWidth={1.6}
                      />
                    </>
                  )}
                </svg>

                {/* 3 Stacked GREEN / YELLOW / RED Multiplier Buckets Row */}
                <div className="space-y-1 max-w-xl mx-auto">
                  {(['GREEN', 'YELLOW', 'RED'] as const).map((rowColor) => {
                    const mults = PLINKO_ROWS_BY_PINS[plinkoPins][rowColor];
                    const rowBg =
                      rowColor === 'GREEN'
                        ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 border-b-2 border-emerald-800'
                        : rowColor === 'YELLOW'
                        ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 border-b-2 border-amber-700'
                        : 'bg-gradient-to-b from-rose-500 to-red-700 text-white border-b-2 border-red-900';

                    return (
                      <div
                        key={rowColor}
                        className="grid gap-1"
                        style={{ gridTemplateColumns: `repeat(${mults.length}, minmax(0, 1fr))` }}
                      >
                        {mults.map((m, idx) => {
                          const isHit = plinkoLastSlot?.color === rowColor && plinkoLastSlot?.idx === idx;
                          return (
                            <div
                              key={`${rowColor}_${idx}`}
                              className={`py-1 rounded-[5px] text-center font-mono text-[9px] sm:text-[10px] font-black tabular-nums transition-transform shadow-sm ${rowBg} ${
                                isHit ? 'ring-2 ring-white scale-115 z-10 shadow-lg' : ''
                              }`}
                            >
                              {m}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Control Bar: Bet Pill + Green/Yellow/Red Launch Buttons */}
              <div className="bg-[#06222E] border border-teal-300/20 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 bg-[#093446] border border-teal-300/30 rounded-full px-3 py-1">
                  <div className="pr-1">
                    <div className="text-[9px] text-teal-200 leading-none">Bet INR</div>
                    <div className="flex items-center">
                      <span className="text-[10px] font-bold text-teal-200 mr-0.5">₹</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={10}
                        max={100000}
                        step="any"
                        disabled={plinkoDropping}
                        value={betAmount || ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setBetAmount(0);
                            return;
                          }
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            setBetAmount(Math.min(100000, parsed));
                          }
                        }}
                        onBlur={() => setBetAmount((v) => (v < 10 ? 10 : Number(v.toFixed(2))))}
                        aria-label="Plinko bet amount"
                        className="w-16 bg-transparent font-mono font-bold text-xs text-white outline-none tabular-nums"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={plinkoDropping}
                    onClick={() => setBetAmount((v) => Math.max(10, v - 10))}
                    className="w-7 h-7 rounded-full bg-[#0E566E] flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={plinkoDropping}
                    onClick={() => setShowCoinPresets((v) => !v)}
                    className="w-7 h-7 rounded-full bg-[#0E566E] flex items-center justify-center cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                  </button>
                  <button
                    type="button"
                    disabled={plinkoDropping}
                    onClick={() => setBetAmount((v) => Math.min(100000, (v < 10 ? 0 : v) + 10))}
                    className="w-7 h-7 rounded-full bg-[#0E566E] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-1 sm:flex-none items-center gap-2 justify-end">
                  <button
                    type="button"
                    disabled={plinkoDropping || submitting}
                    onClick={() => playPlinkoColor('GREEN')}
                    className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 text-white font-black text-xs shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    GREEN
                  </button>
                  <button
                    type="button"
                    disabled={plinkoDropping || submitting}
                    onClick={() => playPlinkoColor('YELLOW')}
                    className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 font-black text-xs shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    YELLOW
                  </button>
                  <button
                    type="button"
                    disabled={plinkoDropping || submitting}
                    onClick={() => playPlinkoColor('RED')}
                    className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-gradient-to-b from-red-500 to-red-700 text-white font-black text-xs shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    RED
                  </button>
                </div>
              </div>

              {!plinkoDropping && (
                <div className="flex flex-wrap gap-1.5">
                  {[10, 30, 50, 100, 300, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setBetAmount(amt)}
                      className={`px-3 py-1 rounded-full font-mono text-xs font-bold cursor-pointer ${
                        betAmount === amt ? 'bg-amber-400 text-slate-950' : 'bg-[#072633] text-teal-100 border border-teal-300/25'
                      }`}
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================= */}
          {/* COIN FLIP (Fast 3D Two-Sided Orange-Slate Arena)  */}
          {/* ================================================= */}
          {gameId === 'coinflip' && (
            <div className="rounded-2xl overflow-hidden bg-gradient-to-b from-[#1A0D07] via-[#261209] to-[#120804] border border-orange-400/35 p-4 sm:p-5 space-y-4 text-white shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-3.5 py-1 rounded-full bg-gradient-to-r from-[#EA580C] to-[#C2410C] border border-orange-300/35 text-sm font-black tracking-wide shadow">
                    COIN FLIP
                  </span>
                  <button
                    type="button"
                    onClick={() => setCoinTurbo((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition-colors ${
                      coinTurbo
                        ? 'bg-amber-400 text-slate-950 border-amber-200 shadow'
                        : 'bg-[#2C140A] text-orange-200 border-orange-300/30 hover:border-amber-300'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    {coinTurbo ? 'Turbo ON' : 'Turbo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHelpModal((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-amber-200 text-[11px] font-bold cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Rules
                  </button>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  {coinStreak > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold">
                      {coinStreak}W Streak
                    </span>
                  )}
                  <span className="font-bold text-amber-300">
                    1.94x · Win ₹{(betAmount * 1.94).toFixed(2)}
                  </span>
                </div>
              </div>

              {showHelpModal && (
                <div className="p-3 rounded-xl bg-[#140803] border border-orange-300/25 text-xs text-orange-100 leading-relaxed">
                  Pick <strong>Crown (Heads)</strong> or <strong>Star (Tails)</strong>, enter any stake from ₹10+, and tap <strong>FLIP</strong> for an instant <strong>1.94x</strong> payout. Enable <strong>Turbo</strong> for rapid 240ms flips!
                </div>
              )}

              {/* Recent Flips History Strip */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#140803]/90 border border-orange-300/20">
                <span className="text-[10px] font-bold uppercase tracking-wider text-orange-200/80 shrink-0">
                  Recent
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {coinHistory.length === 0 ? (
                    <span className="text-[11px] text-orange-200/50 font-mono">Flip to start streak</span>
                  ) : (
                    coinHistory.map((item, idx) => (
                      <span
                        key={idx}
                        className={`w-6 h-6 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 border ${
                          item.side === 'Crown'
                            ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 border-amber-200'
                            : 'bg-gradient-to-br from-orange-500 to-orange-700 text-white border-orange-300'
                        } ${item.won ? 'ring-1 ring-emerald-400' : 'opacity-75'}`}
                        title={`${item.side} (${item.won ? 'Win' : 'Miss'})`}
                      >
                        {item.side === 'Crown' ? 'H' : 'T'}
                      </span>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyHash()}
                  className="text-[10px] font-mono text-orange-200 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Copy provably-fair hash"
                >
                  {copiedHash ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  Hash
                </button>
              </div>

              {/* 3D Two-Sided Coin Stage */}
              <div
                className={`relative rounded-2xl p-6 flex flex-col items-center justify-center space-y-5 border transition-colors duration-200 overflow-hidden ${
                  !coinFlipping && coinResult?.won === true
                    ? 'bg-[radial-gradient(circle_at_50%_40%,rgba(16,185,129,0.28)_0%,rgba(15,8,4,0.96)_72%)] border-emerald-400/50'
                    : !coinFlipping && coinResult?.won === false
                    ? 'bg-[radial-gradient(circle_at_50%_40%,rgba(244,63,94,0.25)_0%,rgba(15,8,4,0.96)_72%)] border-rose-400/45'
                    : 'bg-[radial-gradient(circle_at_50%_40%,rgba(234,88,12,0.26)_0%,rgba(15,8,4,0.96)_72%)] border-orange-400/25'
                }`}
              >
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="relative w-32 h-32 sm:w-36 sm:h-36"
                    style={{ perspective: '900px' }}
                  >
                    <div
                      className="w-full h-full relative"
                      style={{
                        transformStyle: 'preserve-3d',
                        transform: `translateY(${coinFlipping ? '-18px' : '0px'}) rotateY(${coinSpinAngle}deg) scale(${coinFlipping ? 1.08 : 1})`,
                        transition: `transform ${coinTurbo ? 240 : 480}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                      }}
                    >
                      {/* Front Face: CROWN (HEADS) */}
                      <div
                        className="absolute inset-0 rounded-full border-[5px] border-amber-200 bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 flex flex-col items-center justify-center text-slate-950 shadow-[inset_0_2px_10px_rgba(255,255,255,0.65),0_12px_30px_rgba(245,158,11,0.45)]"
                        style={{ backfaceVisibility: 'hidden' }}
                      >
                        <div className="w-[82%] h-[82%] rounded-full border-2 border-dashed border-amber-800/40 flex flex-col items-center justify-center gap-0.5">
                          <Crown className="w-11 h-11 drop-shadow-xs" />
                          <span className="text-[11px] font-black tracking-widest uppercase">CROWN</span>
                          <span className="text-[9px] font-bold opacity-75 tracking-wider">HEADS</span>
                        </div>
                      </div>

                      {/* Back Face: STAR (TAILS) */}
                      <div
                        className="absolute inset-0 rounded-full border-[5px] border-orange-200 bg-gradient-to-br from-orange-400 via-[#EA580C] to-[#9A3412] flex flex-col items-center justify-center text-white shadow-[inset_0_2px_10px_rgba(255,255,255,0.35),0_12px_30px_rgba(234,88,12,0.5)]"
                        style={{
                          backfaceVisibility: 'hidden',
                          transform: 'rotateY(180deg)',
                        }}
                      >
                        <div className="w-[82%] h-[82%] rounded-full border-2 border-dashed border-white/35 flex flex-col items-center justify-center gap-0.5">
                          <Star className="w-11 h-11 fill-amber-200 text-amber-200 drop-shadow-xs" />
                          <span className="text-[11px] font-black tracking-widest uppercase">STAR</span>
                          <span className="text-[9px] font-bold text-orange-100 tracking-wider">TAILS</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic floor shadow */}
                  <div
                    className="h-3 rounded-full bg-black/55 blur-md transition-all"
                    style={{
                      width: coinFlipping ? '72px' : '112px',
                      opacity: coinFlipping ? 0.45 : 0.75,
                      transitionDuration: `${coinTurbo ? 240 : 480}ms`,
                    }}
                  />

                  {/* Crisp instant result label */}
                  <div className="h-5 flex items-center justify-center">
                    {coinFlipping ? (
                      <span className="text-xs font-mono font-bold text-amber-200 tracking-wider">
                        {coinTurbo ? 'TURBO FLIP...' : 'SPINNING...'}
                      </span>
                    ) : coinResult ? (
                      <span
                        className={`text-xs font-mono font-black tracking-wide ${
                          coinResult.won ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {coinResult.won
                          ? `${coinResult.side.toUpperCase()}! +₹${(betAmount * 1.94).toFixed(2)}`
                          : `${coinResult.side.toUpperCase()} · TRY AGAIN`}
                      </span>
                    ) : (
                      <span className="text-xs font-mono text-orange-200/75">
                        Selected: {coinPick.toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Pick buttons */}
                <div className="grid grid-cols-2 gap-3 w-full max-w-sm">
                  {(
                    [
                      { id: 'Crown' as const, label: 'Crown · Heads', Icon: Crown },
                      { id: 'Star' as const, label: 'Star · Tails', Icon: Star },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = coinPick === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={coinFlipping}
                        onClick={() => setCoinPick(id)}
                        className={`py-3 px-4 rounded-xl border font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all ${
                          active
                            ? id === 'Crown'
                              ? 'bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 border-white shadow-lg scale-[1.02]'
                              : 'bg-gradient-to-r from-orange-500 to-[#C2410C] text-white border-amber-200 shadow-lg scale-[1.02]'
                            : 'bg-[#1D0C05] text-orange-100 border-orange-300/25 hover:border-amber-300/60'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stake & Fast Flip Controls */}
              <div className="bg-[#140803] border border-orange-300/20 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 bg-[#2B1209] border border-orange-300/25 rounded-full px-3 py-1">
                  <div className="pr-1">
                    <div className="text-[9px] text-orange-200 leading-none">Bet INR</div>
                    <div className="flex items-center">
                      <span className="text-[10px] font-bold text-orange-200 mr-0.5">₹</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={10}
                        max={100000}
                        step="any"
                        disabled={coinFlipping}
                        value={betAmount || ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setBetAmount(0);
                            return;
                          }
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            setBetAmount(Math.min(100000, parsed));
                          }
                        }}
                        onBlur={() => setBetAmount((v) => (v < 10 ? 10 : Number(v.toFixed(2))))}
                        aria-label="Coin flip bet amount"
                        className="w-16 bg-transparent font-mono font-bold text-xs text-white outline-none tabular-nums"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={coinFlipping}
                    onClick={() => setBetAmount((v) => Math.max(10, Number((v / 2).toFixed(0))))}
                    className="px-2 h-7 rounded-full bg-[#4A1C0A] hover:bg-[#5E2510] text-[10px] font-bold cursor-pointer"
                    title="Half bet"
                  >
                    ½
                  </button>
                  <button
                    type="button"
                    disabled={coinFlipping}
                    onClick={() => setBetAmount((v) => Math.min(100000, Math.max(10, v * 2)))}
                    className="px-2 h-7 rounded-full bg-[#4A1C0A] hover:bg-[#5E2510] text-[10px] font-bold cursor-pointer"
                    title="Double bet"
                  >
                    2×
                  </button>
                  <button
                    type="button"
                    disabled={coinFlipping}
                    onClick={() => setShowCoinPresets((v) => !v)}
                    className="w-7 h-7 rounded-full bg-[#C2410C] flex items-center justify-center cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={coinFlipping || submitting}
                  onClick={playCoinFlipRound}
                  className="flex-1 sm:flex-none px-10 py-3 rounded-full bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-black text-sm shadow-lg cursor-pointer disabled:opacity-60 hover:brightness-105 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-1.5"
                >
                  {coinTurbo && <Zap className="w-4 h-4" />}
                  {coinFlipping ? 'FLIPPING...' : `FLIP ₹${betAmount || 10}`}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[10, 30, 50, 100, 300, 500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={coinFlipping}
                    onClick={() => setBetAmount(amt)}
                    className={`px-3 py-1 rounded-full font-mono text-xs font-bold cursor-pointer transition-colors ${
                      betAmount === amt
                        ? 'bg-amber-400 text-slate-950 shadow'
                        : 'bg-[#140803] text-orange-100 border border-orange-300/25 hover:border-amber-300/60'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
