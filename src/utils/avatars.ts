import avatarGlam1 from '../assets/images/avatar_glam_1_1798161956136.jpg';
import avatarGlam2 from '../assets/images/avatar_glam_2_1798161955683.jpg';
import avatarGlam3 from '../assets/images/avatar_glam_3_1798161956815.jpg';
import avatarGlam4 from '../assets/images/avatar_glam_4_1798161956447.jpg';
import avatarGlam5 from '../assets/images/avatar_glam_5_1798161957046.jpg';
import avatarGlam6 from '../assets/images/avatar_glam_6_1798161956150.jpg';

export interface PlayerAvatar {
  id: string;
  label: string;
  dataUrl: string;
}

function makeAvatarSvg(bg1: string, bg2: string, skin: string, hair: string, outfit: string, style: 'girl' | 'boy' | 'crown' | 'glasses' | 'bun' | 'hood' | 'scarf' | 'cap' | 'ponytail' | 'royal'): string {
  const hairBack =
    style === 'girl' || style === 'ponytail'
      ? `<ellipse cx="50" cy="46" rx="26" ry="30" fill="${hair}" />`
      : style === 'bun'
      ? `<circle cx="50" cy="18" r="10" fill="${hair}" /><ellipse cx="50" cy="44" rx="24" ry="26" fill="${hair}" />`
      : style === 'hood'
      ? `<path d="M18 82 Q20 18 50 16 Q80 18 82 82 Z" fill="${outfit}" />`
      : `<path d="M26 42 Q26 16 50 16 Q74 16 74 42 L72 52 L28 52 Z" fill="${hair}" />`;

  const hairFront =
    style === 'girl' || style === 'royal'
      ? `<path d="M26 42 Q32 22 50 22 Q68 22 74 42 Q64 32 52 34 Q38 30 26 42 Z" fill="${hair}" />`
      : style === 'ponytail'
      ? `<circle cx="76" cy="36" r="9" fill="${hair}" /><path d="M27 40 Q34 20 52 21 Q70 22 73 41 Q58 31 44 33 Q33 32 27 40 Z" fill="${hair}" />`
      : style === 'cap'
      ? `<path d="M25 36 Q28 16 50 16 Q72 16 75 36 Z" fill="${outfit}" /><rect x="22" y="33" width="60" height="7" rx="3.5" fill="${bg2}" />`
      : style === 'crown'
      ? `<path d="M28 40 Q34 23 50 23 Q66 23 72 40 Q58 31 44 33 Z" fill="${hair}" /><path d="M32 25 L36 12 L44 21 L50 9 L56 21 L64 12 L68 25 Z" fill="#FACC15" stroke="#B45309" stroke-width="1.5"/>`
      : `<path d="M27 41 Q33 21 50 21 Q67 21 73 41 Q60 30 42 32 Q32 32 27 41 Z" fill="${hair}" />`;

  const accessory =
    style === 'glasses'
      ? `<circle cx="40" cy="46" r="6" fill="none" stroke="#1E293B" stroke-width="2.2"/><circle cx="60" cy="46" r="6" fill="none" stroke="#1E293B" stroke-width="2.2"/><line x1="46" y1="46" x2="54" y2="46" stroke="#1E293B" stroke-width="2"/>`
      : style === 'scarf'
      ? `<path d="M28 70 Q50 82 72 70 L70 84 Q50 94 30 84 Z" fill="#F59E0B" />`
      : style === 'girl' || style === 'bun' || style === 'ponytail' || style === 'royal'
      ? `<circle cx="34" cy="52" r="3" fill="#FDA4AF" opacity="0.65"/><circle cx="66" cy="52" r="3" fill="#FDA4AF" opacity="0.65"/>`
      : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="url(#g)"/>${hairBack}<path d="M20 96 Q24 68 50 68 Q76 68 80 96 Z" fill="${outfit}"/><rect x="44" y="59" width="12" height="14" rx="5" fill="${skin}"/><circle cx="50" cy="46" r="20" fill="${skin}"/><circle cx="42" cy="46" r="2.7" fill="#1E293B"/><circle cx="58" cy="46" r="2.7" fill="#1E293B"/><circle cx="43" cy="45" r="0.9" fill="#FFFFFF"/><circle cx="59" cy="45" r="0.9" fill="#FFFFFF"/><path d="M43 54 Q50 60 57 54" fill="none" stroke="#9A3412" stroke-width="2.2" stroke-linecap="round"/>${hairFront}${accessory}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// 5 x 5 = 25 distinct player avatars — girl avatar first & default
const AVATAR_SPECS: Array<[string, string, string, string, string, string, string, 'girl' | 'boy' | 'crown' | 'glasses' | 'bun' | 'hood' | 'scarf' | 'cap' | 'ponytail' | 'royal']> = [
  ['avatar_01', 'Rose Queen', '#FDBA74', '#EA580C', '#FDE2D0', '#4A1D1F', '#E11D48', 'girl'],
  ['avatar_02', 'Coral Star', '#FBCFE8', '#DB2777', '#FBD9C4', '#2C1A16', '#7C3AED', 'ponytail'],
  ['avatar_03', 'Golden Crown', '#FEF08A', '#D97706', '#F8D2B8', '#1F2937', '#B91C1C', 'crown'],
  ['avatar_04', 'Sky Diva', '#BAE6FD', '#0284C7', '#FCE0CE', '#6D28D9', '#0F766E', 'bun'],
  ['avatar_05', 'Emerald Gem', '#A7F3D0', '#059669', '#F5CBA7', '#1E1B18', '#0D9488', 'girl'],
  ['avatar_06', 'Sunset Ace', '#FED7AA', '#C2410C', '#F3C6A5', '#1F2937', '#1D4ED8', 'boy'],
  ['avatar_07', 'Neon Spark', '#C7D2FE', '#4F46E5', '#FDE2D0', '#312E81', '#EC4899', 'glasses'],
  ['avatar_08', 'Amber Scout', '#FDE68A', '#EA580C', '#ECC09B', '#1C1917', '#334155', 'cap'],
  ['avatar_09', 'Ruby Belle', '#FECACA', '#DC2626', '#FCE2D4', '#581C87', '#BE123C', 'royal'],
  ['avatar_10', 'Ocean Rider', '#99F6E4', '#0F766E', '#F1C7A8', '#0F172A', '#0369A1', 'hood'],
  ['avatar_11', 'Pearl Charm', '#F5D0FE', '#A21CAF', '#FDE4D3', '#3F1D2B', '#6D28D9', 'ponytail'],
  ['avatar_12', 'Flame Hero', '#FCA5A5', '#B91C1C', '#E8B894', '#18181B', '#9A3412', 'scarf'],
  ['avatar_13', 'Mint Breeze', '#BBF7D0', '#16A34A', '#F9D6BF', '#451A03', '#047857', 'bun'],
  ['avatar_14', 'Cobalt Pro', '#BFDBFE', '#1D4ED8', '#F2C9AC', '#111827', '#1E3A8A', 'glasses'],
  ['avatar_15', 'Gold Tiger', '#FEF08A', '#CA8A04', '#EAB996', '#292524', '#7C2D12', 'crown'],
  ['avatar_16', 'Violet Glow', '#DDD6FE', '#7C3AED', '#FDE1CF', '#3B0764', '#4C1D95', 'girl'],
  ['avatar_17', 'Tangerine Kid', '#FFEDD5', '#F97316', '#F4C8AA', '#27272A', '#C2410C', 'cap'],
  ['avatar_18', 'Sapphire Eye', '#E0F2FE', '#0369A1', '#FBDAC5', '#1E293B', '#0C4A6E', 'scarf'],
  ['avatar_19', 'Peach Blossom', '#FECDD3', '#E11D48', '#FDE2D0', '#78350F', '#FB7185', 'ponytail'],
  ['avatar_20', 'Shadow Hood', '#E2E8F0', '#334155', '#E7BA9A', '#09090B', '#1E293B', 'hood'],
  ['avatar_21', 'Honey Ray', '#FDE68A', '#EA580C', '#FCE1CF', '#431407', '#D97706', 'royal'],
  ['avatar_22', 'Lagoon Star', '#A5F3FC', '#0891B2', '#F5CAA8', '#0F172A', '#155E75', 'boy'],
  ['avatar_23', 'Berry Queen', '#FBCFE8', '#9D174D', '#FDE2D0', '#1F2937', '#831843', 'crown'],
  ['avatar_24', 'Jade Spirit', '#D1FAE5', '#047857', '#F2C7A8', '#14532D', '#065F46', 'glasses'],
  ['avatar_25', 'Royal Saffron', '#FDBA74', '#9A3412', '#F7CFAF', '#1C1917', '#B45309', 'bun'],
];

export const GLAM_AVATAR_URLS: string[] = [
  avatarGlam1,
  avatarGlam2,
  avatarGlam4,
  avatarGlam3,
  avatarGlam6,
  avatarGlam5,
];

const GLAM_LABELS = [
  'Golden Diva',
  'Velvet Star',
  'Crimson Queen',
  'Royal Ace',
  'Emerald Gem',
  'Sky Pilot',
];

export const PLAYER_AVATARS: PlayerAvatar[] = AVATAR_SPECS.map(([id, label, bg1, bg2, skin, hair, outfit, style], idx) => {
  if (idx < GLAM_AVATAR_URLS.length) {
    return {
      id,
      label: GLAM_LABELS[idx] || label,
      dataUrl: GLAM_AVATAR_URLS[idx],
    };
  }
  return {
    id,
    label,
    dataUrl: makeAvatarSvg(bg1, bg2, skin, hair, outfit, style),
  };
});

export const DEFAULT_AVATAR_ID = 'avatar_01';

const AVATAR_MAP = new Map(PLAYER_AVATARS.map((a) => [a.id, a]));

export function getPlayerAvatarUrl(avatarId?: string): string {
  const match = avatarId ? AVATAR_MAP.get(avatarId) : undefined;
  return (match || PLAYER_AVATARS[0]).dataUrl;
}

export function getRandomGlamAvatar(seed: string | number): string {
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % GLAM_AVATAR_URLS.length;
  return GLAM_AVATAR_URLS[idx];
}
