import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { DEFAULT_APPEARANCE_SETTINGS } from '../types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'maharaj_download_bar_dismissed_v1';

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((fn) => fn());
  });
}

export function useAppDownload(apkDownloadUrl?: string) {
  const [canInstallPwa, setCanInstallPwa] = useState(Boolean(cachedDeferredPrompt));
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    const sync = () => setCanInstallPwa(Boolean(cachedDeferredPrompt));
    promptListeners.add(sync);
    return () => {
      promptListeners.delete(sync);
    };
  }, []);

  const triggerDownload = async () => {
    const cleanApk = (apkDownloadUrl || '').trim();
    if (cleanApk && /^https?:\/\//i.test(cleanApk)) {
      const a = document.createElement('a');
      a.href = cleanApk;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }
    if (cachedDeferredPrompt) {
      try {
        await cachedDeferredPrompt.prompt();
        await cachedDeferredPrompt.userChoice;
        cachedDeferredPrompt = null;
        setCanInstallPwa(false);
        return;
      } catch {
        // Fallback to guide modal
      }
    }
    setShowGuideModal(true);
  };

  return { canInstallPwa, triggerDownload, showGuideModal, setShowGuideModal };
}

export function InstallGuideModal({
  open,
  onClose,
  logoUrl = DEFAULT_APPEARANCE_SETTINGS.logoUrl,
}: {
  open: boolean;
  onClose: () => void;
  logoUrl?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-orange-200">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={logoUrl}
              alt="Maharaj Games"
              className="w-12 h-12 rounded-2xl object-cover border border-orange-200 shadow-sm bg-[#0b1f3a]"
            />
            <div>
              <h3 className="text-base font-extrabold text-[#1C1917]">Download App</h3>
              <p className="text-[11px] text-slate-500">Download app for faster and smooth experience</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-orange-50/70 border border-orange-200 rounded-2xl p-3.5 space-y-2 text-xs text-slate-700">
          <div className="flex items-center gap-2 font-bold text-[#C2410C]">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Quick Install Steps</span>
          </div>
          <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed">
            <li>Open the browser menu (<strong>⋮</strong> on Android Chrome or <strong>Share</strong> on Safari).</li>
            <li>Tap <strong>Install App</strong> or <strong>Add to Home Screen</strong>.</li>
            <li>Open <strong>Maharaj Games</strong> right from your home screen.</li>
          </ol>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl royal-blue-gradient text-white font-bold text-xs cursor-pointer shadow-sm"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

export function DownloadAppBar({
  logoUrl = DEFAULT_APPEARANCE_SETTINGS.logoUrl,
  apkDownloadUrl,
  hidden = false,
  onDownloadClick,
}: {
  logoUrl?: string;
  apkDownloadUrl?: string;
  hidden?: boolean;
  onDownloadClick?: () => void;
}) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const { triggerDownload, showGuideModal, setShowGuideModal } = useAppDownload(apkDownloadUrl);

  const showBar = !hidden && !dismissed;

  if (!showBar && !showGuideModal) return null;

  return (
    <>
      {showBar && (
        <div className="bg-[#0B1B34] text-white px-3 py-1.5 flex items-center justify-between gap-2 border-b border-amber-400/25">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={logoUrl}
              alt="Maharaj Games"
              className="w-6 h-6 rounded-md object-cover border border-amber-300/60 shrink-0"
            />
            <span className="text-[11px] sm:text-xs font-semibold truncate">
              Download App
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void triggerDownload();
                onDownloadClick?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gradient-to-r from-[#F97316] to-[#EA580C] hover:from-[#FB923C] hover:to-[#F97316] text-white text-[11px] font-bold cursor-pointer shadow-xs"
            >
              <Download className="w-3 h-3" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                try {
                  window.sessionStorage.setItem(DISMISS_KEY, '1');
                } catch {
                  // Ignore sessionStorage error
                }
              }}
              aria-label="Dismiss download bar"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
      <InstallGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        logoUrl={logoUrl}
      />
    </>
  );
}
