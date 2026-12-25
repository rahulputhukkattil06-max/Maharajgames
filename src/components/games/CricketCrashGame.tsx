import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, Minus, Plus, Volume2, VolumeX } from 'lucide-react';
import { GameBetRecord, UserProfile } from '../../types';
import { compute24HourPeriod } from '../../utils/periodEngine';
import { getPlayerAvatarUrl, getRandomGlamAvatar, GLAM_AVATAR_URLS } from '../../utils/avatars';
import cricketCountdownBg from '../../assets/images/cricket_countdown_bg_1798163290542.jpg';
import cricketStadiumStrip from '../../assets/images/cricket_stadium_strip_1798163290080.jpg';
import cricketBatsmanCutout from '../../assets/images/cricket_batsman_cutout_1798163291324.jpg';
import cricketBallHd from '../../assets/images/cricket_ball_hd_1798163292320.jpg';

type GamePhase = 'COUNTDOWN' | 'FLYING' | 'CRASHED';

interface CricketCrashGameProps {
  user: UserProfile;
  phoneToken: string | null;
  gameBets?: GameBetRecord[];
  onUserUpdated: (partial: Partial<UserProfile>) => void;
  onGameBetsUpdated: (bets: GameBetRecord[]) => void;
  onSyncAccount: () => Promise<void>;
}

interface ActiveBetRecord {
  amount: number;
  betId: string;
}

interface SimCricketRow {
  id: string;
  masked: string;
  avatarUrl: string;
  bet: number;
  targetMult: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

// Exact scale stops matching reference screenshots
const SCALE_STOPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] as const;
const SCALE_LABELS = ['1', '2', '5', '10', '20', '50', '100', '200', '500', '∞'] as const;

function getScaleProgress(mult: number): number {
  if (mult <= 1) return 0;
  if (mult >= 1000) return 1;
  for (let i = 0; i < SCALE_STOPS.length - 1; i++) {
    const a = SCALE_STOPS[i];
    const b = SCALE_STOPS[i + 1];
    if (mult >= a && mult <= b) {
      const segFrac = (mult - a) / (b - a);
      return (i + segFrac) / (SCALE_STOPS.length - 1);
    }
  }
  return 0;
}

// ==========================================
// 1. CRICKET WEB AUDIO ENGINE
// Willow Bat-Hit Crack · Wind Whoosh + Tension Hum · Cash Out Chime · Crowd Groan / Out Whistle
// ==========================================
const CricketAudio = {
  ctx: null as AudioContext | null,
  muted: false,
  humOsc: null as OscillatorNode | null,
  humSubOsc: null as OscillatorNode | null,
  humGain: null as GainNode | null,
  windSource: null as AudioBufferSourceNode | null,
  windFilter: null as BiquadFilterNode | null,
  windGain: null as GainNode | null,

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

  playTick() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(380, t + 0.06);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.075);
    } catch {
      // ignore autoplay block
    }
  },

  playHit() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      // 1. Crisp wooden willow snap (short bandpass noise transient)
      const snapLen = Math.floor(ctx.sampleRate * 0.08);
      const snapBuf = ctx.createBuffer(1, snapLen, ctx.sampleRate);
      const snapData = snapBuf.getChannelData(0);
      for (let i = 0; i < snapLen; i++) {
        snapData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.012));
      }
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = snapBuf;
      const snapFilter = ctx.createBiquadFilter();
      snapFilter.type = 'bandpass';
      snapFilter.frequency.setValueAtTime(1450, t);
      snapFilter.Q.setValueAtTime(2.1, t);
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.75, t);
      snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      snapSrc.connect(snapFilter);
      snapFilter.connect(snapGain);
      snapGain.connect(ctx.destination);
      snapSrc.start(t);

      // 2. Hollow English-willow body thwack
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(420, t);
      bodyOsc.frequency.exponentialRampToValueAtTime(92, t + 0.11);
      bodyGain.gain.setValueAtTime(0.48, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.005, t + 0.12);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      bodyOsc.start(t);
      bodyOsc.stop(t + 0.13);

      // 3. Initial stadium cheer swell
      const cheerLen = Math.floor(ctx.sampleRate * 0.75);
      const cheerBuf = ctx.createBuffer(1, cheerLen, ctx.sampleRate);
      const cheerData = cheerBuf.getChannelData(0);
      for (let i = 0; i < cheerLen; i++) cheerData[i] = (Math.random() * 2 - 1) * 0.3;
      const cheerSrc = ctx.createBufferSource();
      cheerSrc.buffer = cheerBuf;
      const cheerFilter = ctx.createBiquadFilter();
      cheerFilter.type = 'bandpass';
      cheerFilter.frequency.setValueAtTime(880, t);
      cheerFilter.frequency.exponentialRampToValueAtTime(1250, t + 0.3);
      cheerFilter.Q.setValueAtTime(0.85, t);
      const cheerGain = ctx.createGain();
      cheerGain.gain.setValueAtTime(0.001, t);
      cheerGain.gain.linearRampToValueAtTime(0.14, t + 0.1);
      cheerGain.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
      cheerSrc.connect(cheerFilter);
      cheerFilter.connect(cheerGain);
      cheerGain.connect(ctx.destination);
      cheerSrc.start(t);
      cheerSrc.stop(t + 0.76);
    } catch {
      // ignore autoplay block
    }
  },

  startFlightLoop() {
    this.stopFlightLoop();
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Subtle rising tension hum
      const hum = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const humGain = ctx.createGain();
      hum.type = 'sine';
      hum.frequency.setValueAtTime(118, now);
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(177, now);
      humGain.gain.setValueAtTime(0.001, now);
      humGain.gain.linearRampToValueAtTime(0.032, now + 0.3);
      hum.connect(humGain);
      sub.connect(humGain);
      humGain.connect(ctx.destination);
      hum.start(now);
      sub.start(now);

      // Continuous wind / whoosh air noise
      const noiseLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < noiseLen; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }
      const wind = ctx.createBufferSource();
      wind.buffer = noiseBuf;
      wind.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(360, now);
      filter.Q.setValueAtTime(1.2, now);
      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.001, now);
      wGain.gain.linearRampToValueAtTime(0.11, now + 0.25);
      wind.connect(filter);
      filter.connect(wGain);
      wGain.connect(ctx.destination);
      wind.start(now);

      this.humOsc = hum;
      this.humSubOsc = sub;
      this.humGain = humGain;
      this.windSource = wind;
      this.windFilter = filter;
      this.windGain = wGain;
    } catch {
      // ignore
    }
  },

  updateFlightPitch(mult: number) {
    if (!this.ctx || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const factor = Math.min(2.4, 1 + Math.log10(Math.max(1, mult)) * 0.78);
      if (this.humOsc) this.humOsc.frequency.setTargetAtTime(118 * factor, now, 0.08);
      if (this.humSubOsc) this.humSubOsc.frequency.setTargetAtTime(177 * factor, now, 0.08);
      if (this.windFilter) this.windFilter.frequency.setTargetAtTime(360 + factor * 340, now, 0.08);
    } catch {
      // ignore
    }
  },

  stopFlightLoop() {
    try {
      const h = this.humOsc;
      const s = this.humSubOsc;
      const w = this.windSource;
      const hg = this.humGain;
      const wg = this.windGain;
      if (this.ctx) {
        const now = this.ctx.currentTime;
        hg?.gain.setTargetAtTime(0.0001, now, 0.04);
        wg?.gain.setTargetAtTime(0.0001, now, 0.04);
      }
      this.humOsc = null;
      this.humSubOsc = null;
      this.humGain = null;
      this.windSource = null;
      this.windFilter = null;
      this.windGain = null;
      window.setTimeout(() => {
        try {
          h?.stop();
          s?.stop();
          w?.stop();
        } catch {
          // ignore
        }
      }, 90);
    } catch {
      // ignore
    }
  },

  playCashout() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = ctx.currentTime + i * 0.055;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.006, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    } catch {
      // ignore
    }
  },

  playCrash() {
    this.stopFlightLoop();
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      // 1. Short umpire "OUT!" whistle
      const whistle = ctx.createOscillator();
      const wGain = ctx.createGain();
      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(2480, t);
      whistle.frequency.setValueAtTime(2620, t + 0.06);
      whistle.frequency.exponentialRampToValueAtTime(2150, t + 0.28);
      wGain.gain.setValueAtTime(0.001, t);
      wGain.gain.linearRampToValueAtTime(0.065, t + 0.02);
      wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      whistle.connect(wGain);
      wGain.connect(ctx.destination);
      whistle.start(t);
      whistle.stop(t + 0.31);

      // 2. Crowd groan / descending stadium sigh
      const groanLen = Math.floor(ctx.sampleRate * 0.85);
      const groanBuf = ctx.createBuffer(1, groanLen, ctx.sampleRate);
      const data = groanBuf.getChannelData(0);
      for (let i = 0; i < groanLen; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = groanBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.4, t);
      filter.frequency.setValueAtTime(640, t);
      filter.frequency.exponentialRampToValueAtTime(195, t + 0.82);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.18, t + 0.08);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.84);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.85);

      // 3. Low thump
      const thump = ctx.createOscillator();
      const tGain = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(135, t);
      thump.frequency.exponentialRampToValueAtTime(38, t + 0.32);
      tGain.gain.setValueAtTime(0.24, t);
      tGain.gain.exponentialRampToValueAtTime(0.002, t + 0.34);
      thump.connect(tGain);
      tGain.connect(ctx.destination);
      thump.start(t);
      thump.stop(t + 0.35);
    } catch {
      // ignore
    }
  },
};

function getSecureRandomFloat(): number {
  const arr = new Uint32Array(1);
  window.crypto.getRandomValues(arr);
  return arr[0] / 4294967296;
}

function generateCrashPoint(): number {
  const r = getSecureRandomFloat();
  if (r < 0.04) return 1.0;
  const val = 0.96 / (1 - r);
  return Number(Math.min(120, Math.max(1.03, val)).toFixed(2));
}

/**
 * Strips solid lime-green chroma key background into an offscreen canvas with smooth edge feathering
 * and green spill suppression for crystal-clear sprite compositing.
 */
function buildChromaKeySprite(
  img: HTMLImageElement,
  cropFrac?: { x: number; y: number; w: number; h: number },
  circleMask?: boolean
): HTMLCanvasElement {
  const sx = cropFrac ? Math.floor(img.naturalWidth * cropFrac.x) : 0;
  const sy = cropFrac ? Math.floor(img.naturalHeight * cropFrac.y) : 0;
  const sw = cropFrac ? Math.floor(img.naturalWidth * cropFrac.w) : img.naturalWidth;
  const sh = cropFrac ? Math.floor(img.naturalHeight * cropFrac.h) : img.naturalHeight;

  const off = document.createElement('canvas');
  off.width = sw;
  off.height = sh;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const imageData = ctx.getImageData(0, 0, sw, sh);
  const px = imageData.data;

  const cx = sw / 2;
  const cy = sh / 2;
  let minX = sw;
  let maxX = 0;
  let minY = sh;
  let maxY = 0;

  for (let i = 0; i < px.length; i += 4) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const maxRB = r > b ? r : b;
    const greenExcess = g - maxRB;

    if (greenExcess > 36 && g > 70) {
      px[i + 3] = 0;
    } else if (greenExcess > 8 && g > 60) {
      const alpha = Math.max(0, Math.min(1, 1 - (greenExcess - 8) / 28));
      px[i + 3] = Math.round(px[i + 3] * alpha);
      px[i + 1] = Math.min(g, Math.round(maxRB * 0.96));
    } else {
      const x = (i / 4) % sw;
      const y = Math.floor(i / 4 / sw);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  ctx.putImageData(imageData, 0, 0);

  if (circleMask && maxX > minX && maxY > minY) {
    const rad = Math.min(maxX - minX, maxY - minY) * 0.49;
    const ballCx = (minX + maxX) / 2;
    const ballCy = (minY + maxY) / 2;
    const size = Math.ceil(rad * 2);
    const trimmed = document.createElement('canvas');
    trimmed.width = size;
    trimmed.height = size;
    const tCtx = trimmed.getContext('2d');
    if (tCtx) {
      tCtx.beginPath();
      tCtx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      tCtx.clip();
      tCtx.drawImage(off, ballCx - rad, ballCy - rad, rad * 2, rad * 2, 0, 0, size, size);
      return trimmed;
    }
  }

  return off;
}

const SIM_PREFIXES = ['A', 'V', 'R', 'K', 'P', 'S', 'M', 'D', 'N', '9', '8', '7'];
const SIM_STAKES = [100, 200, 500, 800, 1000, 1500, 2500, 4000, 6000, 8000, 12000];

function buildCricketSimRows(seed: number): SimCricketRow[] {
  return Array.from({ length: 14 }, (_, i) => {
    const p = SIM_PREFIXES[Math.floor(getSecureRandomFloat() * SIM_PREFIXES.length)];
    const suf = String(Math.floor(10 + getSecureRandomFloat() * 89));
    const bet = SIM_STAKES[Math.floor(getSecureRandomFloat() * SIM_STAKES.length)];
    const targetMult = Number((1.12 + Math.pow(getSecureRandomFloat(), 1.65) * 11.5).toFixed(2));
    return {
      id: `crk_${seed}_${i}`,
      masked: `${p}***${suf}`,
      avatarUrl: getRandomGlamAvatar(`cricket_${seed}_${i}_${p}${suf}`),
      bet,
      targetMult,
    };
  });
}

export function CricketCrashGame({
  user,
  phoneToken,
  gameBets = [],
  onUserUpdated,
  onGameBetsUpdated,
  onSyncAccount,
}: CricketCrashGameProps) {
  const [historyList, setHistoryList] = useState<Array<{ periodId: string; multiplier: number }>>([]);
  const [phase, setPhase] = useState<GamePhase>('COUNTDOWN');
  const [countdownSec, setCountdownSec] = useState<number>(5);
  const [currentMult, setCurrentMult] = useState<number>(1.0);
  const [roundNo, setRoundNo] = useState<number>(1);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'all' | 'previous' | 'top'>('all');
  const [simRows, setSimRows] = useState<SimCricketRow[]>(() => buildCricketSimRows(1));
  const [simPlayerCount, setSimPlayerCount] = useState<number>(1366);
  const [simTotalBetsCount, setSimTotalBetsCount] = useState<number>(1366);

  // Dual Independent Bet / Auto Panels
  const [betAmount1, setBetAmount1] = useState<number>(10);
  const [betAmount2, setBetAmount2] = useState<number>(10);
  const [mode1, setMode1] = useState<'bet' | 'auto'>('bet');
  const [mode2, setMode2] = useState<'bet' | 'auto'>('bet');
  const [autoX1, setAutoX1] = useState<number>(2.0);
  const [autoX2, setAutoX2] = useState<number>(3.0);
  const [queued1, setQueued1] = useState<ActiveBetRecord | null>(null);
  const [queued2, setQueued2] = useState<ActiveBetRecord | null>(null);
  const [active1, setActive1] = useState<ActiveBetRecord | null>(null);
  const [active2, setActive2] = useState<ActiveBetRecord | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [toast, setToast] = useState<{ text: string; color: string }>({
    text: 'Place your bets before the ball is bowled!',
    color: '#2ecc71',
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<GamePhase>('COUNTDOWN');
  const multRef = useRef<number>(1.0);
  const crashPointRef = useRef<number>(2.5);
  const flyStartMsRef = useRef<number>(0);
  const crashStartMsRef = useRef<number>(0);
  const countdownStartMsRef = useRef<number>(0);
  const lastCountdownSecRef = useRef<number>(5);
  const scrollOffsetRef = useRef<number>(0);
  const pitchScrollRef = useRef<number>(0);
  const ballSpinRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);

  // Loaded photorealistic sprites
  const stadiumImgRef = useRef<HTMLImageElement | null>(null);
  const batsmanSpriteRef = useRef<HTMLCanvasElement | null>(null);
  const ballSpriteRef = useRef<HTMLCanvasElement | null>(null);

  const queued1Ref = useRef<ActiveBetRecord | null>(null);
  const queued2Ref = useRef<ActiveBetRecord | null>(null);
  const active1Ref = useRef<ActiveBetRecord | null>(null);
  const active2Ref = useRef<ActiveBetRecord | null>(null);
  const settled1Ref = useRef<boolean>(true);
  const settled2Ref = useRef<boolean>(true);
  const mode1Ref = useRef<'bet' | 'auto'>('bet');
  const mode2Ref = useRef<'bet' | 'auto'>('bet');
  const autoX1Ref = useRef<number>(2.0);
  const autoX2Ref = useRef<number>(3.0);
  const phoneTokenRef = useRef<string | null>(phoneToken);
  const onUserUpdatedRef = useRef(onUserUpdated);
  const onGameBetsUpdatedRef = useRef(onGameBetsUpdated);
  const onSyncAccountRef = useRef(onSyncAccount);

  mode1Ref.current = mode1;
  mode2Ref.current = mode2;
  autoX1Ref.current = autoX1;
  autoX2Ref.current = autoX2;
  phoneTokenRef.current = phoneToken;
  onUserUpdatedRef.current = onUserUpdated;
  onGameBetsUpdatedRef.current = onGameBetsUpdated;
  onSyncAccountRef.current = onSyncAccount;

  useEffect(() => {
    CricketAudio.muted = muted;
    if (muted) CricketAudio.stopFlightLoop();
    else if (phaseRef.current === 'FLYING') CricketAudio.startFlightLoop();
  }, [muted]);

  useEffect(() => {
    return () => {
      CricketAudio.stopFlightLoop();
    };
  }, []);

  // Preload & chroma-key the photorealistic cricket sprites
  useEffect(() => {
    const stadium = new Image();
    stadium.src = cricketStadiumStrip;
    stadium.onload = () => {
      stadiumImgRef.current = stadium;
    };

    const batsman = new Image();
    batsman.src = cricketBatsmanCutout;
    batsman.onload = () => {
      batsmanSpriteRef.current = buildChromaKeySprite(batsman, { x: 0.24, y: 0.05, w: 0.49, h: 0.94 }, false);
    };

    const ball = new Image();
    ball.src = cricketBallHd;
    ball.onload = () => {
      ballSpriteRef.current = buildChromaKeySprite(ball, undefined, true);
    };
  }, []);

  // Load real cricket multiplier history from server
  useEffect(() => {
    let active = true;
    const loadHistory = async () => {
      try {
        const resp = await fetch('/api/games/history?game=cricket&interval=1');
        if (!resp.ok || !active) return;
        const data = (await resp.json()) as { last10?: Array<{ periodId: string; multiplier: number }> };
        if (active && Array.isArray(data.last10)) {
          setHistoryList(
            data.last10
              .map((h) => ({ periodId: h.periodId, multiplier: Number(h.multiplier) }))
              .filter((h) => Number.isFinite(h.multiplier) && h.multiplier >= 1)
              .slice(0, 16)
          );
        }
      } catch {
        // leave empty on network failure
      }
    };
    void loadHistory();
    return () => {
      active = false;
    };
  }, []);

  const settleOnServer = useCallback(
    async (
      slot: 1 | 2,
      action: 'cashout' | 'crash',
      bet: ActiveBetRecord,
      won: boolean,
      multiplier: number,
      summary: string
    ) => {
      const token = phoneTokenRef.current;
      if (!token) return;
      try {
        const resp = await fetch('/api/games/bet', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            gameId: 'cricket',
            periodId: compute24HourPeriod('cricket', 1).periodId,
            selection: won
              ? `Slot ${slot} Cashout ${multiplier.toFixed(2)}x`
              : `Slot ${slot} OUT @ ${multiplier.toFixed(2)}x`,
            amount: bet.amount,
            instantResult: { won, multiplier: won ? multiplier : 0, summary },
            aviatorAction: action,
            betId: bet.betId,
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          user?: UserProfile;
          gameBets?: GameBetRecord[];
        };
        if (resp.ok && data.ok && data.user) {
          onUserUpdatedRef.current(data.user);
          if (data.gameBets) onGameBetsUpdatedRef.current(data.gameBets);
          void onSyncAccountRef.current();
        }
      } catch {
        // sync handles recovery
      }
    },
    []
  );

  const settleRef = useRef(settleOnServer);
  settleRef.current = settleOnServer;

  const cashoutSlot = useCallback((slot: 1 | 2, mult: number) => {
    const activeR = slot === 1 ? active1Ref : active2Ref;
    const settledR = slot === 1 ? settled1Ref : settled2Ref;
    if (!activeR.current || settledR.current) return;

    const betSnap = activeR.current;
    settledR.current = true;
    activeR.current = null;
    if (slot === 1) setActive1(null);
    else setActive2(null);

    const winAmt = Number((betSnap.amount * mult).toFixed(2));
    CricketAudio.playCashout();
    setToast({
      text: `Slot ${slot} cashed out @ ${mult.toFixed(2)}x (+₹${winAmt.toFixed(2)})!`,
      color: '#2ecc71',
    });
    void settleRef.current(slot, 'cashout', betSnap, true, mult, `Slot ${slot} cashout @ ${mult.toFixed(2)}x`);
  }, []);

  const cashoutSlotRef = useRef(cashoutSlot);
  cashoutSlotRef.current = cashoutSlot;

  const spawnParticles = (x: number, y: number, count: number, colors: string[], speed: number) => {
    for (let i = 0; i < count; i++) {
      const angle = getSecureRandomFloat() * Math.PI * 2;
      const mag = (0.35 + getSecureRandomFloat() * 0.95) * speed;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - 0.8,
        life: 1,
        maxLife: 0.4 + getSecureRandomFloat() * 0.45,
        color: colors[Math.floor(getSecureRandomFloat() * colors.length)],
        size: 2 + getSecureRandomFloat() * 3.8,
      });
    }
  };

  // Continuous 60fps Photorealistic Scrolling Stadium + Zooming Hovering Ball Engine
  useEffect(() => {
    let rafId = 0;
    let cancelled = false;
    let lastTs = performance.now();
    let crashTimeoutId: number | null = null;
    let roundCounter = 1;
    const COUNTDOWN_MS = 5000;

    const enterCountdown = () => {
      if (cancelled) return;
      phaseRef.current = 'COUNTDOWN';
      setPhase('COUNTDOWN');
      multRef.current = 1.0;
      setCurrentMult(1.0);
      countdownStartMsRef.current = performance.now();
      lastCountdownSecRef.current = 5;
      setCountdownSec(5);
      pitchScrollRef.current = 0;
      particlesRef.current = [];
      setSimRows(buildCricketSimRows(roundCounter));
      setSimPlayerCount(Math.floor(1180 + getSecureRandomFloat() * 680));
      setSimTotalBetsCount(Math.floor(880 + getSecureRandomFloat() * 580));
    };

    const enterFlying = () => {
      if (cancelled) return;
      if (queued1Ref.current) {
        active1Ref.current = queued1Ref.current;
        queued1Ref.current = null;
        settled1Ref.current = false;
        setActive1(active1Ref.current);
        setQueued1(null);
      } else {
        active1Ref.current = null;
        settled1Ref.current = true;
        setActive1(null);
      }

      if (queued2Ref.current) {
        active2Ref.current = queued2Ref.current;
        queued2Ref.current = null;
        settled2Ref.current = false;
        setActive2(active2Ref.current);
        setQueued2(null);
      } else {
        active2Ref.current = null;
        settled2Ref.current = true;
        setActive2(null);
      }

      crashPointRef.current = generateCrashPoint();
      phaseRef.current = 'FLYING';
      setPhase('FLYING');
      multRef.current = 1.0;
      setCurrentMult(1.0);
      flyStartMsRef.current = performance.now();
      pitchScrollRef.current = 0;

      // Willow bat impact sparks + white grass dust
      spawnParticles(248, 224, 24, ['#ffffff', '#fef08a', '#bae6fd', '#f97316'], 4.2);
      CricketAudio.playHit();
      CricketAudio.startFlightLoop();
      setToast({
        text: active1Ref.current || active2Ref.current ? 'Ball in the air! Tap CASH OUT anytime.' : 'Ball launched! Place bet for next round.',
        color: active1Ref.current || active2Ref.current ? '#facc15' : '#cbd5e1',
      });
    };

    const enterCrashed = (crashMult: number) => {
      if (cancelled) return;
      phaseRef.current = 'CRASHED';
      crashStartMsRef.current = performance.now();
      multRef.current = crashMult;
      setPhase('CRASHED');
      setCurrentMult(crashMult);
      const nowInfo = compute24HourPeriod('cricket', 1);
      setHistoryList((prev) => [{ periodId: nowInfo.periodId, multiplier: crashMult }, ...prev].slice(0, 16));

      spawnParticles(450, 190, 32, ['#ef4444', '#ffffff', '#facc15'], 5.2);
      CricketAudio.playCrash();

      let lostAny = false;
      if (active1Ref.current && !settled1Ref.current) {
        const b1 = active1Ref.current;
        settled1Ref.current = true;
        active1Ref.current = null;
        setActive1(null);
        lostAny = true;
        void settleRef.current(1, 'crash', b1, false, crashMult, `Slot 1 OUT @ ${crashMult.toFixed(2)}x`);
      }
      if (active2Ref.current && !settled2Ref.current) {
        const b2 = active2Ref.current;
        settled2Ref.current = true;
        active2Ref.current = null;
        setActive2(null);
        lostAny = true;
        void settleRef.current(2, 'crash', b2, false, crashMult, `Slot 2 OUT @ ${crashMult.toFixed(2)}x`);
      }

      setToast({
        text: lostAny ? `OUT @ ${crashMult.toFixed(2)}x! Better luck next ball.` : `OUT @ ${crashMult.toFixed(2)}x!`,
        color: '#ef4444',
      });

      crashTimeoutId = window.setTimeout(() => {
        if (!cancelled) {
          roundCounter += 1;
          setRoundNo(roundCounter);
          setToast({ text: 'Place your bets before the ball is bowled!', color: '#2ecc71' });
          enterCountdown();
        }
      }, 1900);
    };

    const drawBallSprite = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      radius: number,
      spinRad: number,
      motionBlur: number
    ) => {
      // Horizontal speed motion-blur streaks on left of ball (matches Screenshot 2!)
      if (motionBlur > 0.05) {
        ctx.save();
        for (let i = 0; i < 6; i++) {
          const offsetY = (i - 2.5) * radius * 0.28;
          const trailLen = radius * (1.1 + (i % 3) * 0.45) * motionBlur;
          const grad = ctx.createLinearGradient(cx - radius * 0.3, cy + offsetY, cx - radius * 0.3 - trailLen, cy + offsetY);
          grad.addColorStop(0, `rgba(220, 38, 38, ${0.32 * motionBlur})`);
          grad.addColorStop(0.5, `rgba(255, 255, 255, ${0.14 * motionBlur})`);
          grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(cx - radius * 0.3 - trailLen, cy + offsetY - 3, trailLen, 6);
        }
        ctx.restore();
      }

      // Soft dark drop shadow under hovering ball
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(cx + 6, cy + radius + 12, radius * 0.72, radius * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Rotating glossy red leather ball
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(spinRad);

      const sprite = ballSpriteRef.current;
      if (sprite && sprite.width > 0) {
        ctx.drawImage(sprite, -radius, -radius, radius * 2, radius * 2);
      } else {
        // Fallback procedural leather ball while image loads
        const ballGrad = ctx.createRadialGradient(-radius * 0.28, -radius * 0.28, radius * 0.1, 0, 0, radius);
        ballGrad.addColorStop(0, '#ff4d4d');
        ballGrad.addColorStop(0.55, '#dc2626');
        ballGrad.addColorStop(1, '#580a0a');
        ctx.fillStyle = ballGrad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, radius * 0.08);
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.85, -0.7, 0.7);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // Specular top gloss overlay (non-rotating so lighting stays consistent!)
      ctx.save();
      const gloss = ctx.createRadialGradient(
        cx - radius * 0.34,
        cy - radius * 0.34,
        radius * 0.05,
        cx - radius * 0.25,
        cy - radius * 0.25,
        radius * 0.6
      );
      gloss.addColorStop(0, 'rgba(255,255,255,0.34)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gloss;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawBottomScaleRuler = (ctx: CanvasRenderingContext2D, W: number, H: number, mult: number) => {
      const rulerX = 96;
      const rulerW = W - 134;
      const rulerY = H - 30;
      const progress = getScaleProgress(mult);
      const markerX = rulerX + progress * rulerW;

      ctx.save();
      // Subtle translucent dark strip behind scale numbers for razor readability
      const barGrad = ctx.createLinearGradient(0, H - 56, 0, H);
      barGrad.addColorStop(0, 'rgba(0,0,0,0)');
      barGrad.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = barGrad;
      ctx.fillRect(0, H - 56, W, 56);

      // Base horizontal line
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rulerX, rulerY);
      ctx.lineTo(rulerX + rulerW, rulerY);
      ctx.stroke();

      // Active white-gold progress highlight up to marker
      if (progress > 0) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(rulerX, rulerY);
        ctx.lineTo(markerX, rulerY);
        ctx.stroke();
      }

      // Tick marks & exact labels: 1, 2, 5, 10, 20, 50, 100, 200, 500, ∞
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i < SCALE_LABELS.length; i++) {
        const tx = rulerX + (i / (SCALE_LABELS.length - 1)) * rulerW;
        // Main tick
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(tx, rulerY - 7);
        ctx.lineTo(tx, rulerY + 5);
        ctx.stroke();

        // Sub-ticks between major stops
        if (i < SCALE_LABELS.length - 1) {
          const nextTx = rulerX + ((i + 1) / (SCALE_LABELS.length - 1)) * rulerW;
          ctx.strokeStyle = 'rgba(255,255,255,0.48)';
          ctx.lineWidth = 1.1;
          for (let s = 1; s < 4; s++) {
            const stx = tx + ((nextTx - tx) * s) / 4;
            ctx.beginPath();
            ctx.moveTo(stx, rulerY - 3.5);
            ctx.lineTo(stx, rulerY + 1.5);
            ctx.stroke();
          }
        }

        const isInfinity = i === SCALE_LABELS.length - 1;
        ctx.font = isInfinity ? '800 18px sans-serif' : '700 13px ui-monospace, monospace';
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillText(SCALE_LABELS[i], tx + 1, rulerY + 7);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(SCALE_LABELS[i], tx, rulerY + 6);
      }

      // Sliding miniature red cricket ball marker above the line
      const mRadius = 8.5;
      const mY = rulerY - 11;
      const mGrad = ctx.createRadialGradient(markerX - 2.5, mY - 2.5, 1, markerX, mY, mRadius);
      mGrad.addColorStop(0, '#ff6b6b');
      mGrad.addColorStop(0.6, '#dc2626');
      mGrad.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(markerX, mY, mRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(markerX, mY, mRadius * 0.65, -0.7, 0.7);
      ctx.stroke();

      ctx.restore();
    };

    const drawScene = (now: number, dt: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = 880;
      const H = 440;

      // 1. Update continuous horizontal stadium scroll
      const flyElapsed = phaseRef.current === 'FLYING' ? (now - flyStartMsRef.current) / 1000 : 0;
      const scrollSpeed =
        phaseRef.current === 'FLYING'
          ? 280 + Math.min(260, flyElapsed * 80)
          : phaseRef.current === 'CRASHED'
          ? 90
          : 0;
      scrollOffsetRef.current = (scrollOffsetRef.current + scrollSpeed * dt) % W;

      // Draw seamless scrolling floodlit night stadium panorama
      const stadiumImg = stadiumImgRef.current;
      if (stadiumImg && stadiumImg.naturalWidth > 0) {
        const ox = Math.floor(scrollOffsetRef.current);
        ctx.drawImage(stadiumImg, -ox, 0, W, H);
        ctx.drawImage(stadiumImg, W - ox, 0, W, H);
      } else {
        // Fallback stadium gradient while image loads
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#04122d');
        bg.addColorStop(0.62, '#1e3a5f');
        bg.addColorStop(0.63, '#166534');
        bg.addColorStop(1, '#14532d');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
      }

      // 2. TAN CRICKET PITCH + REALISTIC WHITE-UNIFORM BATSMAN (scrolls off left edge on launch!)
      if (phaseRef.current === 'FLYING') {
        pitchScrollRef.current += 420 * dt;
      }
      const pitchOffX = -pitchScrollRef.current;
      if (pitchOffX > -460) {
        ctx.save();
        ctx.translate(pitchOffX, 0);

        // 3D-perspective tan cricket pitch matching Screenshot 3
        const pitchGrad = ctx.createLinearGradient(0, 326, 0, H);
        pitchGrad.addColorStop(0, '#d9c59a');
        pitchGrad.addColorStop(0.55, '#cdb37f');
        pitchGrad.addColorStop(1, '#b59965');
        ctx.fillStyle = pitchGrad;
        ctx.beginPath();
        ctx.moveTo(-60, 336);
        ctx.lineTo(420, 336);
        ctx.lineTo(392, H - 10);
        ctx.lineTo(-60, H - 10);
        ctx.closePath();
        ctx.fill();

        // Crisp white crease lines on pitch
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(0, 344);
        ctx.lineTo(392, 344);
        ctx.moveTo(15, 412);
        ctx.lineTo(368, 412);
        ctx.moveTo(212, 344);
        ctx.lineTo(222, 412);
        ctx.stroke();

        // Ground shadow beneath batsman
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(122, 405, 68, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Realistic white-uniform batsman sprite
        const batsmanSprite = batsmanSpriteRef.current;
        if (batsmanSprite && batsmanSprite.width > 0) {
          const bh = 278;
          const bw = (batsmanSprite.width / batsmanSprite.height) * bh;
          ctx.drawImage(batsmanSprite, 10, 134, bw, bh);
        }

        ctx.restore();
      }

      // 3. COUNTDOWN TIMER (renders HTML overlay on top)
      if (phaseRef.current === 'COUNTDOWN') {
        const elapsed = now - countdownStartMsRef.current;
        const rem = Math.max(0, COUNTDOWN_MS - elapsed);
        const sec = Math.max(1, Math.ceil(rem / 1000));
        if (sec !== lastCountdownSecRef.current) {
          lastCountdownSecRef.current = sec;
          setCountdownSec(sec);
          CricketAudio.playTick();
        }
        if (elapsed >= COUNTDOWN_MS) {
          enterFlying();
        }
      }

      // 4. FLYING: Zoom ball forward from bat to LARGE hovering upper-center ball!
      if (phaseRef.current === 'FLYING') {
        const elapsedSec = (now - flyStartMsRef.current) / 1000;
        const mult = Number((1 + elapsedSec * 0.16 + Math.pow(elapsedSec, 1.48) * 0.085).toFixed(2));
        multRef.current = mult;
        setCurrentMult(mult);
        CricketAudio.updateFlightPitch(mult);

        // Auto cashout checks
        if (
          mode1Ref.current === 'auto' &&
          active1Ref.current &&
          !settled1Ref.current &&
          autoX1Ref.current >= 1.1 &&
          mult >= autoX1Ref.current &&
          autoX1Ref.current < crashPointRef.current
        ) {
          cashoutSlotRef.current(1, autoX1Ref.current);
        }
        if (
          mode2Ref.current === 'auto' &&
          active2Ref.current &&
          !settled2Ref.current &&
          autoX2Ref.current >= 1.1 &&
          mult >= autoX2Ref.current &&
          autoX2Ref.current < crashPointRef.current
        ) {
          cashoutSlotRef.current(2, autoX2Ref.current);
        }

        if (mult >= crashPointRef.current) {
          enterCrashed(crashPointRef.current);
        } else {
          // Smooth launch zoom curve (0 -> 1 over first 0.9s)
          const zoomT = Math.min(1, elapsedSec / 0.9);
          const easeOut = 1 - Math.pow(1 - zoomT, 3);

          // Stay centered-upper (NEVER go to top-right corner!) + smooth hovering wave
          const hoverY =
            Math.sin(elapsedSec * 2.55) * 15 * easeOut +
            Math.sin(elapsedSec * 1.15) * 7 * easeOut;
          const hoverX = Math.sin(elapsedSec * 1.6) * 8 * easeOut;

          const startX = 258;
          const startY = 216;
          const targetX = W * 0.54;
          const targetY = H * 0.44;

          const bx = startX + (targetX - startX) * easeOut + hoverX;
          const by = startY + (targetY - startY) * easeOut + hoverY;
          const radius = 18 + (60 - 18) * easeOut;

          ballSpinRef.current += dt * (9 + Math.min(9, elapsedSec * 1.4));
          drawBallSprite(ctx, bx, by, radius, ballSpinRef.current, easeOut);
        }
      }

      // 5. CRASHED: Big ball shoots rapidly upward off-screen!
      if (phaseRef.current === 'CRASHED') {
        const crashElapsed = (now - crashStartMsRef.current) / 1000;
        const bx = W * 0.54;
        const by = H * 0.44 - Math.pow(crashElapsed * 2.2, 2.1) * 420;
        if (by > -140) {
          ballSpinRef.current += dt * 18;
          drawBallSprite(ctx, bx, by, 58, ballSpinRef.current, 1);
        }
      }

      // 6. Impact sparks & stadium dust particles
      particlesRef.current = particlesRef.current.filter((pt) => {
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.1;
        pt.life -= dt / pt.maxLife;
        if (pt.life <= 0) return false;
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * pt.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        return true;
      });

      // 7. Bottom horizontal multiplier progress ruler (1 .. 500 .. ∞)
      if (phaseRef.current !== 'COUNTDOWN') {
        drawBottomScaleRuler(ctx, W, H, multRef.current);
      }
    };

    const tick = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      drawScene(now, dt);
      rafId = window.requestAnimationFrame(tick);
    };

    enterCountdown();
    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (crashTimeoutId) window.clearTimeout(crashTimeoutId);
      CricketAudio.stopFlightLoop();
    };
  }, []);

  const handleToggleQueue = async (slot: 1 | 2) => {
    CricketAudio.ensureCtx();
    const qRef = slot === 1 ? queued1Ref : queued2Ref;
    const setQ = slot === 1 ? setQueued1 : setQueued2;
    const stake = slot === 1 ? betAmount1 : betAmount2;

    if (!phoneToken) {
      setToast({ text: 'Sign in with your mobile account to bet.', color: '#ef4444' });
      return;
    }

    if (qRef.current) {
      const toCancel = qRef.current;
      setSubmitting(true);
      try {
        const resp = await fetch('/api/games/bet', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${phoneToken}`,
          },
          body: JSON.stringify({
            gameId: 'cricket',
            aviatorAction: 'cancel',
            betId: toCancel.betId,
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          user?: UserProfile;
          gameBets?: GameBetRecord[];
        };
        if (resp.ok && data.ok && data.user) {
          onUserUpdated(data.user);
          if (data.gameBets) onGameBetsUpdated(data.gameBets);
        }
        qRef.current = null;
        setQ(null);
        setToast({ text: `Cancelled Slot ${slot} (₹${toCancel.amount.toFixed(0)}) bet.`, color: '#facc15' });
      } catch {
        setToast({ text: 'Unable to cancel bet right now.', color: '#ef4444' });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (stake < 10) {
      setToast({ text: 'Minimum bet is ₹10.', color: '#ef4444' });
      return;
    }
    if (stake > user.balance) {
      setToast({ text: 'Insufficient balance for this bet.', color: '#ef4444' });
      return;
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
          gameId: 'cricket',
          periodId: compute24HourPeriod('cricket', 1).periodId,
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
        throw new Error(data.error || 'Could not place bet.');
      }

      onUserUpdated(data.user);
      if (data.gameBets) onGameBetsUpdated(data.gameBets);
      const q: ActiveBetRecord = { amount: stake, betId: data.betId };
      qRef.current = q;
      setQ(q);
      setToast({ text: `Slot ${slot} ₹${stake.toFixed(0)} queued for next ball!`, color: '#2ecc71' });
    } catch (err) {
      setToast({ text: err instanceof Error ? err.message : 'Unable to place bet.', color: '#ef4444' });
    } finally {
      setSubmitting(false);
    }
  };

  const myCricketBets = useMemo(
    () => gameBets.filter((b) => b.gameId === 'cricket'),
    [gameBets]
  );
  const liveStaked =
    (queued1 ? queued1.amount : 0) +
    (queued2 ? queued2.amount : 0) +
    (active1 ? active1.amount : 0) +
    (active2 ? active2.amount : 0);

  const totalLiveWin = simRows.reduce((sum, row) => {
    const won =
      (phase === 'FLYING' || phase === 'CRASHED') &&
      currentMult >= row.targetMult &&
      !(phase === 'CRASHED' && row.targetMult > crashPointRef.current);
    return sum + (won ? row.bet * row.targetMult : 0);
  }, 0);

  const userAvatar = getPlayerAvatarUrl(user.avatarId);

  return (
    <div className="bg-[#0E0E0E] border border-[#222325] rounded-2xl overflow-hidden text-white shadow-2xl">
      {/* Header Bar */}
      <div className="bg-[#1B1C1D] border-b border-[#2C2D30] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-lg sm:text-xl font-black tracking-tight text-white uppercase leading-none">
            CRICKET
          </span>
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 hover:bg-amber-500/30 text-amber-200 text-[11px] font-semibold cursor-pointer"
          >
            <HelpCircle className="w-3 h-3 text-amber-300" />
            <span>How to play?</span>
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="w-7 h-7 rounded-full bg-[#0E0E0E] border border-[#2C2D30] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
          </button>
        </div>
        <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
          {liveStaked > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
              Staked ₹{liveStaked.toFixed(0)}
            </span>
          )}
          <span className="font-bold text-[#28A909] text-sm">
            {Number(user.balance || 0).toFixed(2)}{' '}
            <span className="text-zinc-400 font-sans font-medium text-[11px]">INR</span>
          </span>
        </div>
      </div>

      <div className="p-2 sm:p-3 space-y-2.5">
        {showHelp && (
          <div className="p-3 rounded-xl bg-[#1B1C1D] border border-[#2C2D30] text-xs text-zinc-300">
            Place one or two independent bets during the 5-second countdown. When the batsman strikes the ball, watch the multiplier climb and tap <strong className="text-white">Cash Out</strong> (or set <strong className="text-white">Auto</strong>) before the round is called <strong className="text-rose-400">OUT!</strong>
          </div>
        )}

        {/* History Pill Ribbon */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {historyList.length === 0 ? (
            <span className="text-[11px] text-zinc-500">Loading recent balls…</span>
          ) : (
            historyList.map((item, idx) => (
              <span
                key={`${item.periodId}_${idx}`}
                className={`px-2 py-0.5 rounded-full font-mono font-bold text-[11px] tabular-nums shrink-0 ${
                  item.multiplier >= 10
                    ? 'text-[#F472B6] bg-[#BE185D]/20'
                    : item.multiplier >= 2
                    ? 'text-[#C084FC] bg-[#7E22CE]/25'
                    : 'text-[#38BDF8] bg-[#0284C7]/20'
                }`}
              >
                {item.multiplier.toFixed(2)}x
              </span>
            ))
          )}
        </div>

        {/* PHOTOREALISTIC FLOODLIT STADIUM & COUNTDOWN ARENA */}
        <div className="relative w-full h-[270px] sm:h-[360px] md:h-[400px] rounded-2xl overflow-hidden border border-[#232427] bg-[#04122d]">
          {/* Always running 60fps canvas */}
          <canvas ref={canvasRef} width={880} height={440} className="block w-full h-full object-cover" />

          {/* BOTTOM-LEFT BLOCKY MULTIPLIER OVERLAY (Like Screenshots 2 & 3) */}
          {phase !== 'COUNTDOWN' && (
            <div className="absolute left-4 sm:left-6 bottom-12 sm:bottom-14 pointer-events-none select-none z-10">
              {phase === 'CRASHED' && (
                <div className="text-xs sm:text-sm font-black uppercase tracking-[0.22em] text-rose-400 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] mb-0.5">
                  OUT!
                </div>
              )}
              <div
                className={`font-black tabular-nums leading-none tracking-tight ${
                  phase === 'CRASHED' ? 'text-rose-400' : 'text-white'
                } text-[44px] sm:text-[64px] md:text-[74px]`}
                style={{
                  fontFamily: "'Impact', 'Arial Black', sans-serif",
                  textShadow: '0 4px 0 rgba(0,0,0,0.55), 0 8px 20px rgba(0,0,0,0.75)',
                }}
              >
                {currentMult.toFixed(2)}x
              </div>
            </div>
          )}

          {/* 5-SECOND ELECTRIC LIGHTNING COUNTDOWN OVERLAY (Exact Match to Screenshot 1) */}
          {phase === 'COUNTDOWN' && (
            <div className="absolute inset-0 z-20 flex items-center justify-end overflow-hidden bg-[#04112e]">
              <img
                src={cricketCountdownBg}
                alt="Cricket batsman ready"
                className="absolute inset-0 w-full h-full object-cover object-left"
              />
              {/* Subtle dark-blue right gradient scrim so white logo & number pop sharply */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(4,17,46,0.05) 0%, rgba(4,17,46,0.22) 48%, rgba(4,17,46,0.58) 100%)',
                }}
              />
              {/* Right Side: Crossed-Bats CRICKET Emblem + Giant Blocky White Countdown Numeral */}
              <div className="relative z-10 w-[52%] sm:w-[46%] pr-4 sm:pr-10 flex flex-col items-center justify-center text-center">
                {/* Crisp white Crossed-Bats + Stitched Cricket Ball SVG Emblem */}
                <svg viewBox="0 0 240 128" className="w-40 sm:w-56 md:w-64 drop-shadow-[0_6px_18px_rgba(0,0,0,0.75)]">
                  {/* Left angled cricket bat */}
                  <g transform="translate(120,64) rotate(-42)">
                    <rect x="-5" y="-58" width="10" height="28" rx="3" fill="#ffffff" />
                    <rect x="-12" y="-32" width="24" height="84" rx="5" fill="#ffffff" />
                    <line x1="0" y1="-28" x2="0" y2="48" stroke="#0c2a5e" strokeWidth="2.5" opacity="0.35" />
                  </g>
                  {/* Right angled cricket bat */}
                  <g transform="translate(120,64) rotate(42)">
                    <rect x="-5" y="-58" width="10" height="28" rx="3" fill="#ffffff" />
                    <rect x="-12" y="-32" width="24" height="84" rx="5" fill="#ffffff" />
                    <line x1="0" y1="-28" x2="0" y2="48" stroke="#0c2a5e" strokeWidth="2.5" opacity="0.35" />
                  </g>
                  {/* Stitched cricket ball behind wordmark */}
                  <circle cx="120" cy="48" r="29" fill="#091f47" stroke="#ffffff" strokeWidth="4" />
                  <path d="M 96 34 Q 120 46 144 34" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeDasharray="4 3" />
                  <path d="M 96 62 Q 120 50 144 62" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeDasharray="4 3" />
                  {/* Bold dark outline ribbon + crisp white CRICKET text */}
                  <rect x="26" y="45" width="188" height="36" rx="4" fill="#091f47" opacity="0.92" />
                  <text
                    x="120"
                    y="74"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="36"
                    fontWeight="900"
                    letterSpacing="2"
                    fontFamily="Impact, 'Arial Black', sans-serif"
                  >
                    CRICKET
                  </text>
                </svg>

                <div
                  className="text-[76px] sm:text-[106px] md:text-[124px] font-black text-white leading-none tabular-nums -mt-1"
                  style={{
                    fontFamily: "'Impact', 'Arial Black', sans-serif",
                    backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #e0f2fe 58%, #93c5fd 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.75))',
                  }}
                >
                  {countdownSec}
                </div>
              </div>
            </div>
          )}

          {/* Bottom-Right Live Player Portrait Stack */}
          {phase !== 'COUNTDOWN' && (
            <div className="absolute top-2.5 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 border border-white/15 text-[11px] font-mono text-zinc-200 tabular-nums">
              <span className="inline-flex -space-x-1.5">
                {GLAM_AVATAR_URLS.slice(0, 3).map((src, i) => (
                  <img
                    key={src}
                    src={src}
                    alt={`Player ${i + 1}`}
                    className="w-4 h-4 rounded-full object-cover border border-black"
                  />
                ))}
              </span>
              <span className="font-bold">{simPlayerCount.toLocaleString()}</span>
            </div>
          )}
        </div>

        {/* Status Toast */}
        <div className="text-center text-xs font-bold min-h-[16px]" style={{ color: toast.color }}>
          {toast.text}
        </div>

        {/* DUAL INDEPENDENT BET / AUTO PANELS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {([1, 2] as const).map((slot) => {
            const isSlot1 = slot === 1;
            const mode = isSlot1 ? mode1 : mode2;
            const setMode = isSlot1 ? setMode1 : setMode2;
            const amt = isSlot1 ? betAmount1 : betAmount2;
            const setAmt = isSlot1 ? setBetAmount1 : setBetAmount2;
            const active = isSlot1 ? active1 : active2;
            const queued = isSlot1 ? queued1 : queued2;
            const autoX = isSlot1 ? autoX1 : autoX2;
            const setAutoX = isSlot1 ? setAutoX1 : setAutoX2;

            return (
              <div key={slot} className="bg-[#1B1C1D] border border-[#2C2D30] rounded-2xl p-2.5 sm:p-3 space-y-2.5">
                <div className="flex items-center justify-center">
                  <div className="inline-flex bg-[#0E0E0E] rounded-full p-0.5 border border-[#2C2D30]">
                    <button
                      type="button"
                      onClick={() => setMode('bet')}
                      className={`px-6 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                        mode === 'bet' ? 'bg-[#2C2D30] text-white' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Bet
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('auto')}
                      className={`px-6 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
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
                        disabled={active !== null || queued !== null}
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
                        disabled={active !== null || queued !== null}
                        value={amt || ''}
                        onChange={(e) => setAmt(Math.max(0, Math.min(100000, Number(e.target.value) || 0)))}
                        onBlur={() => setAmt((v) => (v < 10 ? 10 : Number(v.toFixed(2))))}
                        aria-label={`Cricket slot ${slot} bet amount`}
                        className="w-full min-w-0 bg-transparent font-mono font-bold text-xs text-white text-center outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={active !== null || queued !== null}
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
                          disabled={active !== null || queued !== null}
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
                    {phase === 'FLYING' && active !== null ? (
                      <button
                        type="button"
                        onClick={() => cashoutSlot(slot, currentMult)}
                        className="w-full h-[78px] rounded-2xl bg-[#D07206] hover:bg-[#E07F0E] border border-[#FFBD69]/60 text-white font-bold flex flex-col items-center justify-center shadow-lg cursor-pointer"
                      >
                        <span className="uppercase tracking-wide text-xs font-extrabold">Cash Out</span>
                        <span className="font-mono text-base font-black tabular-nums">
                          {(active.amount * currentMult).toFixed(2)} INR
                        </span>
                      </button>
                    ) : queued !== null ? (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleToggleQueue(slot)}
                        className="w-full h-[78px] rounded-2xl bg-[#CB011A] hover:bg-[#DC0C25] border border-[#FF6B7D]/50 text-white font-bold flex flex-col items-center justify-center shadow-lg cursor-pointer"
                      >
                        <span className="uppercase tracking-wide text-sm font-extrabold">Cancel</span>
                        <span className="font-mono text-[11px] text-rose-100 tabular-nums">
                          Next Ball · {queued.amount.toFixed(0)} INR
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleToggleQueue(slot)}
                        className="w-full h-[78px] rounded-2xl bg-[#28A909] hover:bg-[#31BF0D] border border-[#B2F2A3]/40 text-white font-bold flex flex-col items-center justify-center shadow-lg disabled:opacity-50 cursor-pointer"
                      >
                        <span className="text-base font-extrabold leading-tight">BET</span>
                        <span className="font-mono text-xs sm:text-sm font-bold tabular-nums">
                          {amt.toFixed(0)} INR
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* LIVE BETS TABLE WITH REAL PORTRAIT FACES (All Bets | Previous | Top) */}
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
                    onClick={() => setActiveTab(t.id)}
                    className={`px-5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                      activeTab === t.id ? 'bg-[#2C2D30] text-white' : 'text-zinc-400 hover:text-white'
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
                  {GLAM_AVATAR_URLS.slice(0, 3).map((src, i) => (
                    <img
                      key={src}
                      src={src}
                      alt={`Top player ${i + 1}`}
                      className="w-5 h-5 rounded-full object-cover border border-[#1B1C1D]"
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

          {activeTab === 'all' && (
            <div className="text-xs">
              <div className="grid grid-cols-12 px-3 py-1.5 text-[10px] font-semibold text-zinc-500 bg-[#141517]">
                <span className="col-span-4">Player</span>
                <span className="col-span-3 text-right">Bet INR</span>
                <span className="col-span-2 text-center">X</span>
                <span className="col-span-3 text-right">Win INR</span>
              </div>
              <div className="divide-y divide-[#252629] max-h-80 overflow-y-auto">
                {myCricketBets.slice(0, 3).map((b) => (
                  <div
                    key={b.id}
                    className={`grid grid-cols-12 items-center px-3 py-2 ${
                      b.status === 'Won' ? 'bg-[#123405]' : 'bg-[#23191A]'
                    }`}
                  >
                    <div className="col-span-4 flex items-center gap-2 min-w-0">
                      <img src={userAvatar} alt={user.fullName} className="w-6 h-6 rounded-full object-cover border border-white/20 shrink-0" />
                      <span className="font-bold text-white truncate">{user.fullName}</span>
                    </div>
                    <span className="col-span-3 text-right font-mono text-zinc-200 tabular-nums">
                      {b.amount.toFixed(2)}
                    </span>
                    <span className="col-span-2 text-center">
                      {b.multiplier > 0 ? (
                        <span className="px-1.5 py-0.5 rounded-full bg-black/50 text-[#38BDF8] font-mono font-bold text-[10px]">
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
                {simRows.map((row) => {
                  const cashedOut =
                    (phase === 'FLYING' || phase === 'CRASHED') &&
                    currentMult >= row.targetMult &&
                    !(phase === 'CRASHED' && row.targetMult > crashPointRef.current);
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
                          alt={row.masked}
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
                                ? 'text-[#F472B6] bg-black/50'
                                : row.targetMult >= 2
                                ? 'text-[#C084FC] bg-black/50'
                                : 'text-[#38BDF8] bg-black/50'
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

          {activeTab === 'previous' && (
            <div className="divide-y divide-[#252629] text-xs bg-[#141517] max-h-80 overflow-y-auto">
              {historyList.map((entry, idx) => (
                <div key={idx} className="px-4 py-2.5 flex items-center justify-between">
                  <span className="font-mono text-zinc-400">{entry.periodId}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-mono font-bold text-[11px] ${
                      entry.multiplier >= 10
                        ? 'text-[#F472B6] bg-[#BE185D]/20'
                        : entry.multiplier >= 2
                        ? 'text-[#C084FC] bg-[#7E22CE]/25'
                        : 'text-[#38BDF8] bg-[#0284C7]/20'
                    }`}
                  >
                    {entry.multiplier.toFixed(2)}x
                  </span>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'top' && (
            <div className="divide-y divide-[#252629] text-xs bg-[#141517] max-h-80 overflow-y-auto">
              {[...historyList]
                .sort((a, b) => b.multiplier - a.multiplier)
                .slice(0, 12)
                .map((entry, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between">
                    <span className="font-mono text-zinc-400">
                      #{idx + 1} · {entry.periodId}
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-mono font-bold text-[11px] text-[#FACC15] bg-[#FACC15]/15">
                      {entry.multiplier.toFixed(2)}x
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-2 pt-0.5 text-[10px] text-zinc-500">
          <span>Provably Fair · Ball #{roundNo}</span>
          <span>Maharaj Games</span>
        </div>
      </div>
    </div>
  );
}
