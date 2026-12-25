import { useEffect, useState } from 'react';
import { Gift, X } from 'lucide-react';
import santaDepositPoster from '../assets/images/santa_deposit_offer_poster_1798165524338.jpg';

interface LoginNotificationModalProps {
  open: boolean;
  supportChannelUrl?: string;
  supportId?: string;
  officialChannelUrl?: string;
  officialChannelId?: string;
  onClose: () => void;
}

const DEPOSIT_OFFER_TIERS = [
  { dep: '₹100', bonus: '+₹28' },
  { dep: '₹200', bonus: '+₹56' },
  { dep: '₹500', bonus: '+₹100' },
  { dep: '₹1K', bonus: '+₹200' },
  { dep: '₹2K', bonus: '+₹350' },
  { dep: '₹5K', bonus: '+₹1,250' },
];

export function LoginNotificationModal({
  open,
  onClose,
}: LoginNotificationModalProps) {
  const [slide, setSlide] = useState<1 | 2>(1);
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    if (open) {
      setSlide(1);
    }
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    setSlide(1);
    onClose();
  };

  const handleConfirm = () => {
    if (slide === 1) {
      setSlide(2);
    } else {
      handleClose();
    }
  };

  const renderSlideDots = () => (
    <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Announcement slides">
      {([
        { id: 1, label: 'Deposit Offers' },
        { id: 2, label: 'Invite Rewards' },
      ] as const).map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={slide === item.id}
          aria-label={item.label}
          onClick={() => setSlide(item.id)}
          className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
            slide === item.id ? 'w-5 bg-[#EA580C]' : 'w-1.5 bg-orange-200 hover:bg-orange-300'
          }`}
        />
      ))}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="maharaj-login-notice-title"
    >
      <div
        className={`relative w-full rounded-2xl overflow-hidden bg-white border border-amber-300/60 shadow-2xl transition-all ${
          slide === 1 ? 'max-w-[308px]' : 'max-w-[336px]'
        }`}
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close announcement"
          className={`absolute top-2 right-2 z-20 w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            slide === 1
              ? 'bg-black/45 text-amber-50 hover:bg-black/65 backdrop-blur-xs'
              : 'bg-white/20 text-white hover:bg-white/30'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>

        {slide === 1 ? (
          <div>
            <div
              className="relative w-full aspect-[3/4] max-h-[410px] overflow-hidden"
              style={{
                background:
                  'linear-gradient(180deg, #3b0a14 0%, #24050c 60%, #140307 100%)',
              }}
            >
              {!posterFailed && (
                <img
                  src={santaDepositPoster}
                  alt="Festive Santa Claus holding gold coins and gift boxes for Maharaj Games Deposit Offers"
                  onError={() => setPosterFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover object-top"
                />
              )}

              {/* Subtle bottom gradient blend so offer tiers read sharply over the dark burgundy panel */}
              <div
                className="absolute inset-x-0 bottom-0 h-[44%] pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(28,4,9,0) 0%, rgba(28,4,9,0.72) 18%, rgba(20,3,7,0.96) 100%)',
                }}
              />

              {/* Deposit Offers Card Grid positioned neatly inside bottom burgundy zone */}
              <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-3 pt-2 flex flex-col items-center text-center">
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-amber-200 mb-1">
                  <Gift className="w-3 h-3" />
                  <span>Deposit Bonus Offers</span>
                </div>

                <h2
                  id="maharaj-login-notice-title"
                  className="text-[19px] leading-tight font-black tracking-tight text-amber-50 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
                  style={{ fontFamily: "'Outfit', 'Plus Jakarta Sans', sans-serif" }}
                >
                  First Deposit Bonus
                </h2>

                <div className="grid grid-cols-3 gap-1.5 w-full mt-2">
                  {DEPOSIT_OFFER_TIERS.map((tier) => (
                    <div
                      key={tier.dep}
                      className="rounded-lg bg-gradient-to-b from-amber-500/20 to-black/50 border border-amber-300/35 px-1.5 py-1.5 backdrop-blur-xs"
                    >
                      <div className="text-[10px] font-bold text-amber-100/90 tabular-nums leading-none">
                        {tier.dep}
                      </div>
                      <div className="text-[12px] font-black text-amber-300 tabular-nums mt-0.5 leading-none">
                        {tier.bonus}
                      </div>
                    </div>
                  ))}
                </div>

                <p className="mt-1.5 text-[9.5px] font-medium text-amber-100/80 tracking-wide">
                  Instant credit · Extra bonus cash on every eligible deposit
                </p>
              </div>
            </div>

            <div className="px-3.5 py-2.5 bg-white space-y-2 text-center">
              {renderSlideDots()}
              <button
                type="button"
                onClick={handleConfirm}
                className="w-4/5 mx-auto block py-2 rounded-full font-bold text-xs text-white royal-blue-gradient shadow-md cursor-pointer hover:opacity-95 transition-opacity"
              >
                Continue
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
              className="px-9 py-2.5 text-center font-bold text-sm text-white tracking-tight royal-blue-gradient"
              id="maharaj-login-notice-title"
            >
              Invite now to earn a bonus
            </div>

            <div className="p-4 space-y-3 text-center">
              <div className="space-y-1 text-[11px] leading-snug text-slate-700 font-semibold">
                <p className="underline underline-offset-2">
                  For your security, please make sure you are accessing Maharaj Games through our official domain only.
                </p>
                <p className="font-extrabold text-[#EA580C]">
                  ▲ Verify True MAHARAJ GAMES Site
                </p>
                <p className="underline underline-offset-2 text-red-600">
                  Never transfer money to any strangers !! Never send OTP to anyone claiming to be an official !!
                </p>
              </div>

              <div className="rounded-xl overflow-hidden border border-orange-100 bg-slate-50 shadow-sm">
                <img
                  src="/src/assets/images/maharaj_invite_banner_1797422718629.jpg"
                  alt="Maharaj Games Invite Wheel — Win Up to ₹200 Reward"
                  referrerPolicy="no-referrer"
                  className="w-full h-52 object-cover"
                />
              </div>

              {renderSlideDots()}

              <button
                type="button"
                onClick={handleConfirm}
                className="w-4/5 mx-auto block py-2.5 rounded-full font-bold text-sm text-white royal-blue-gradient shadow-md cursor-pointer hover:opacity-95 transition-opacity"
              >
                Confirm
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
