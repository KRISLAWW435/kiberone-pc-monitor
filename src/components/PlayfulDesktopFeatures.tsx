import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Circle,
  Crown,
  Eraser,
  Gamepad2,
  Grid3X3,
  Heart,
  Highlighter,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Move,
  Pencil,
  Pin,
  Plus,
  Redo2,
  Rocket,
  RotateCw,
  ShieldCheck,
  Square,
  Sticker,
  Terminal,
  Trash2,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import type { LauncherWindowStyle } from '../types';
import { OfficialDesktopIcon } from './OfficialDesktopIcon';
import kiberErrorImg from '../assets/images/kiber_sticker_error_1798645032790.jpg';
import kiberGeniusImg from '../assets/images/kiber_sticker_genius_1798645033311.jpg';
import kiberChargeImg from '../assets/images/kiber_sticker_charge_1798645032433.jpg';
import kiberHypeImg from '../assets/images/kiber_sticker_hype_1798645033808.jpg';
import kiberGamerImg from '../assets/images/kiber_sticker_gamer_1798645035320.jpg';
import kiberPizzaImg from '../assets/images/kiber_sticker_pizza_1798645034607.jpg';
import kiberEmojiLolImg from '../assets/images/kiber_emoji_lol_1798645429751.jpg';
import kiberEmojiLoveImg from '../assets/images/kiber_emoji_love_1798645428041.jpg';
import kiberEmojiSusImg from '../assets/images/kiber_emoji_sus_1798645430307.jpg';
import kiberEmojiMindImg from '../assets/images/kiber_emoji_mindblown_1798645430068.jpg';
import kiberEmojiMadImg from '../assets/images/kiber_emoji_mad_1798645429835.jpg';
import kiberEmojiWinkImg from '../assets/images/kiber_emoji_wink_1798645429989.jpg';

export interface PlayfulDesktopItem {
  kind: 'app' | 'folder' | 'site';
  id: string;
  name: string;
  target: string;
  sub: string;
  allowed: boolean;
  fromRealDesktop?: boolean;
}

export function getWindowStylePanelClass(
  windowStyle: LauncherWindowStyle,
  darkWallpaper: boolean,
): string {
  if (windowStyle === 'neon') {
    return 'bg-[#091122]/92 border border-cyan-400/45 text-white shadow-[0_14px_38px_rgba(6,182,212,0.22)] backdrop-blur-xl';
  }
  if (windowStyle === 'classic') {
    return 'bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] shadow-xl';
  }
  return darkWallpaper
    ? 'bg-[#111827]/78 border border-white/22 text-white shadow-[0_16px_42px_rgba(0,0,0,0.35)] backdrop-blur-xl'
    : 'bg-white/82 border border-white/85 text-[#0F172A] shadow-[0_14px_36px_rgba(15,23,42,0.14)] backdrop-blur-xl';
}

/* ---------------- DIE-CUT STICKER CUTOUT CACHE ---------------- */

const cutoutCache = new Map<string, string>();

function useDieCutSticker(src: string, enabled: boolean): { url: string; cut: boolean } {
  const [result, setResult] = useState<{ url: string; cut: boolean }>(() => {
    if (!enabled) return { url: src, cut: false };
    const cached = cutoutCache.get(src);
    return cached ? { url: cached, cut: true } : { url: src, cut: false };
  });

  useEffect(() => {
    if (!enabled) {
      setResult({ url: src, cut: false });
      return;
    }
    const cached = cutoutCache.get(src);
    if (cached) {
      setResult({ url: cached, cut: true });
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 280;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size);
        const d = imgData.data;

        const sampleIdx = [
          (4 * size + 4) * 4,
          (4 * size + (size - 5)) * 4,
          ((size - 5) * size + 4) * 4,
          ((size - 5) * size + (size - 5)) * 4,
        ];
        let sr = 0;
        let sg = 0;
        let sb = 0;
        for (const i of sampleIdx) {
          sr += d[i];
          sg += d[i + 1];
          sb += d[i + 2];
        }
        sr /= 4;
        sg /= 4;
        sb /= 4;

        let maxCornerSpread = 0;
        for (const i of sampleIdx) {
          const dist = Math.hypot(d[i] - sr, d[i + 1] - sg, d[i + 2] - sb);
          if (dist > maxCornerSpread) maxCornerSpread = dist;
        }
        if (maxCornerSpread > 78) {
          if (!cancelled) setResult({ url: src, cut: false });
          return;
        }

        const isWhiteRim = (r: number, g: number, b: number) => {
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          return r >= 224 && g >= 224 && b >= 224 && max - min <= 34;
        };

        const isBg = (idx: number, seedR: number, seedG: number, seedB: number) => {
          const r = d[idx];
          const g = d[idx + 1];
          const b = d[idx + 2];
          if (isWhiteRim(r, g, b)) return false;
          const distSeed = Math.hypot(r - sr, g - sg, b - sb);
          const distParent = Math.hypot(r - seedR, g - seedG, b - seedB);
          return distSeed < 115 && distParent < 38;
        };

        const visited = new Uint8Array(size * size);
        const queue = new Int32Array(size * size * 2);
        let head = 0;
        let tail = 0;

        const push = (x: number, y: number) => {
          const p = y * size + x;
          if (visited[p]) return;
          visited[p] = 1;
          queue[tail++] = x;
          queue[tail++] = y;
        };

        for (let x = 0; x < size; x++) {
          const tIdx = x * 4;
          if (!isWhiteRim(d[tIdx], d[tIdx + 1], d[tIdx + 2])) push(x, 0);
          const bIdx = ((size - 1) * size + x) * 4;
          if (!isWhiteRim(d[bIdx], d[bIdx + 1], d[bIdx + 2])) push(x, size - 1);
        }
        for (let y = 0; y < size; y++) {
          const lIdx = y * size * 4;
          if (!isWhiteRim(d[lIdx], d[lIdx + 1], d[lIdx + 2])) push(0, y);
          const rIdx = (y * size + (size - 1)) * 4;
          if (!isWhiteRim(d[rIdx], d[rIdx + 1], d[rIdx + 2])) push(size - 1, y);
        }

        const removed = new Uint8Array(size * size);
        while (head < tail) {
          const x = queue[head++];
          const y = queue[head++];
          const p = y * size + x;
          const idx = p * 4;
          const cr = d[idx];
          const cg = d[idx + 1];
          const cb = d[idx + 2];
          removed[p] = 1;

          const neighbors: [number, number][] = [
            [x + 1, y],
            [x - 1, y],
            [x, y + 1],
            [x, y - 1],
          ];
          for (const [nx, ny] of neighbors) {
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
            const np = ny * size + nx;
            if (visited[np]) continue;
            if (isBg(np * 4, cr, cg, cb)) {
              push(nx, ny);
            }
          }
        }

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const p = y * size + x;
            const idx = p * 4;
            if (removed[p]) {
              d[idx + 3] = 0;
            } else {
              const touchesBg =
                (x > 0 && removed[p - 1]) ||
                (x < size - 1 && removed[p + 1]) ||
                (y > 0 && removed[p - size]) ||
                (y < size - 1 && removed[p + size]);
              if (touchesBg && !isWhiteRim(d[idx], d[idx + 1], d[idx + 2])) {
                const distSeed = Math.hypot(d[idx] - sr, d[idx + 1] - sg, d[idx + 2] - sb);
                if (distSeed < 130) {
                  d[idx + 3] = 110;
                }
              }
            }
          }
        }

        let minX = size;
        let minY = size;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (d[(y * size + x) * 4 + 3] > 30) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
        if (maxX <= minX || maxY <= minY) {
          if (!cancelled) setResult({ url: src, cut: false });
          return;
        }

        const pad = 6;
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(size - cropX, maxX - minX + pad * 2);
        const cropH = Math.min(size - cropY, maxY - minY + pad * 2);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = cropW;
        outCanvas.height = cropH;
        const octx = outCanvas.getContext('2d');
        if (!octx) return;
        octx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

        const dataUrl = outCanvas.toDataURL('image/png');
        cutoutCache.set(src, dataUrl);
        if (!cancelled) setResult({ url: dataUrl, cut: true });
      } catch {
        if (!cancelled) setResult({ url: src, cut: false });
      }
    };
    img.onerror = () => {
      if (!cancelled) setResult({ url: src, cut: false });
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, enabled]);

  return result;
}

/* ---------------- BOARD & STICKER TYPES ---------------- */

type BoardMode = 'draw' | 'stickers';
type DrawTool = 'chalk' | 'marker' | 'line' | 'rect' | 'circle' | 'eraser';
type BoardSurface = 'slate' | 'graphite' | 'cork';
type BoardGrid = 'none' | 'grid' | 'lines' | 'dots';
type StickerPackId = 'emoji' | 'mood' | 'badges' | 'notes';

interface NormalizedPoint {
  x: number;
  y: number;
}

interface DrawStroke {
  id: string;
  tool: DrawTool;
  color: string;
  sizePct: number;
  points: NormalizedPoint[];
  seed: number;
}

interface MoodStickerDef {
  id: string;
  label: string;
  imageUrl: string;
  autoCutout: boolean;
  captionBg: string;
  captionText: string;
}

type BadgeStyleVariant =
  | 'trophy'
  | 'terminal'
  | 'shield'
  | 'idea'
  | 'ticket'
  | 'rocket'
  | 'gamer'
  | 'ribbon';

interface BadgeStickerDef {
  id: string;
  variant: BadgeStyleVariant;
  label: string;
  sub: string;
  bg: string;
  gradient: string;
  text: string;
  accent?: string;
}

interface PlacedSticker {
  id: string;
  kind: 'mood' | 'badge' | 'note';
  badgeId?: string;
  label: string;
  imageUrl?: string;
  autoCutout?: boolean;
  xPct: number;
  yPct: number;
  tilt: number;
  scale: number;
  zIndex: number;
  bg: string;
  gradient?: string;
  text: string;
  pinColor: string;
  attachStyle?: 'pin' | 'tape';
  fresh?: boolean;
}

type StickerGesture =
  | { type: 'move'; id: string; offsetXPct: number; offsetYPct: number }
  | { type: 'rotate'; id: string; startAngle: number; baseTilt: number }
  | { type: 'resize'; id: string; startDist: number; baseScale: number };

const BOARD_COLORS = [
  { id: '#F8FAFC', label: 'Белый' },
  { id: '#FEF08A', label: 'Жёлтый' },
  { id: '#7DD3FC', label: 'Голубой' },
  { id: '#FDA4AF', label: 'Коралл' },
  { id: '#FDBA74', label: 'Оранжевый' },
  { id: '#F9A8D4', label: 'Розовый' },
  { id: '#6EE7B7', label: 'Мятный' },
  { id: '#C4B5FD', label: 'Сиреневый' },
  { id: '#BEF264', label: 'Лайм' },
  { id: '#38BDF8', label: 'Неон' },
];

const BRUSH_SIZES = [
  { id: 'sm', label: 'Тонкий', pct: 0.008, pxPreview: 5 },
  { id: 'md', label: 'Средний', pct: 0.015, pxPreview: 9 },
  { id: 'lg', label: 'Толстый', pct: 0.028, pxPreview: 14 },
];

const BOARD_SURFACES: { id: BoardSurface; label: string; swatch: string; style: string }[] = [
  {
    id: 'slate',
    label: 'Зелёная доска',
    swatch: '#234133',
    style:
      'radial-gradient(ellipse 85% 65% at 30% 25%, rgba(74,119,95,0.34), transparent 65%), radial-gradient(circle at 75% 80%, rgba(255,255,255,0.045), transparent 50%), linear-gradient(160deg, #274738 0%, #1C3529 58%, #15281F 100%)',
  },
  {
    id: 'graphite',
    label: 'Графит',
    swatch: '#1E2430',
    style:
      'radial-gradient(ellipse 80% 60% at 28% 20%, rgba(148,163,184,0.14), transparent 60%), linear-gradient(160deg, #232A36 0%, #171C26 60%, #11151D 100%)',
  },
  {
    id: 'cork',
    label: 'Пробка',
    swatch: '#9A6F49',
    style:
      'radial-gradient(circle at 22% 28%, rgba(255,232,199,0.16), transparent 48%), repeating-radial-gradient(circle at 12% 34%, rgba(69,39,14,0.16) 0 1px, transparent 1px 7px), linear-gradient(155deg, #A47851 0%, #8C623E 55%, #775131 100%)',
  },
];

const MOOD_STICKERS: MoodStickerDef[] = [
  {
    id: 'kiber_genius',
    label: 'Хакер про',
    imageUrl: kiberGeniusImg,
    autoCutout: true,
    captionBg: '#0284C7',
    captionText: '#FFFFFF',
  },
  {
    id: 'kiber_error',
    label: 'Ой, баг!',
    imageUrl: kiberErrorImg,
    autoCutout: true,
    captionBg: '#EF4444',
    captionText: '#FFFFFF',
  },
  {
    id: 'kiber_gamer',
    label: 'В игре!',
    imageUrl: kiberGamerImg,
    autoCutout: true,
    captionBg: '#10B981',
    captionText: '#FFFFFF',
  },
  {
    id: 'kiber_hype',
    label: 'Победа!',
    imageUrl: kiberHypeImg,
    autoCutout: true,
    captionBg: '#FACC15',
    captionText: '#0F172A',
  },
  {
    id: 'kiber_charge',
    label: 'На зарядке',
    imageUrl: kiberChargeImg,
    autoCutout: true,
    captionBg: '#7C3AED',
    captionText: '#FFFFFF',
  },
  {
    id: 'kiber_pizza',
    label: 'Перерыв!',
    imageUrl: kiberPizzaImg,
    autoCutout: true,
    captionBg: '#F97316',
    captionText: '#FFFFFF',
  },
];

const EMOJI_STICKERS: MoodStickerDef[] = [
  {
    id: 'emoji_lol',
    label: 'Ахаха!',
    imageUrl: kiberEmojiLolImg,
    autoCutout: true,
    captionBg: '#EAB308',
    captionText: '#0F172A',
  },
  {
    id: 'emoji_love',
    label: 'Обожаю',
    imageUrl: kiberEmojiLoveImg,
    autoCutout: true,
    captionBg: '#EC4899',
    captionText: '#FFFFFF',
  },
  {
    id: 'emoji_wink',
    label: 'Изи!',
    imageUrl: kiberEmojiWinkImg,
    autoCutout: true,
    captionBg: '#14B8A6',
    captionText: '#FFFFFF',
  },
  {
    id: 'emoji_mindblown',
    label: 'Взрыв мозга',
    imageUrl: kiberEmojiMindImg,
    autoCutout: true,
    captionBg: '#9333EA',
    captionText: '#FFFFFF',
  },
  {
    id: 'emoji_sus',
    label: 'Хмм…',
    imageUrl: kiberEmojiSusImg,
    autoCutout: true,
    captionBg: '#4F46E5',
    captionText: '#FFFFFF',
  },
  {
    id: 'emoji_mad',
    label: 'Ну всё!',
    imageUrl: kiberEmojiMadImg,
    autoCutout: true,
    captionBg: '#EA580C',
    captionText: '#FFFFFF',
  },
];

const BADGE_STICKERS: BadgeStickerDef[] = [
  {
    id: 'gg',
    variant: 'trophy',
    label: 'GG WP',
    sub: 'ОТЛИЧНО',
    bg: '#4F46E5',
    gradient: 'linear-gradient(135deg,#6366F1 0%,#4338CA 100%)',
    text: '#FFFFFF',
    accent: '#FDE047',
  },
  {
    id: 'code',
    variant: 'terminal',
    label: 'КОДИМ',
    sub: 'ONLINE',
    bg: '#0F172A',
    gradient: 'linear-gradient(145deg,#1E293B 0%,#090D16 100%)',
    text: '#67E8F9',
    accent: '#22D3EE',
  },
  {
    id: 'nobug',
    variant: 'shield',
    label: '0 БАГОВ',
    sub: 'ЧИСТЫЙ КОД',
    bg: '#059669',
    gradient: 'linear-gradient(135deg,#10B981 0%,#047857 100%)',
    text: '#FFFFFF',
    accent: '#D1FAE5',
  },
  {
    id: 'idea',
    variant: 'idea',
    label: 'ИДЕЯ!',
    sub: 'ГЕНИАЛЬНО',
    bg: '#FACC15',
    gradient: 'linear-gradient(135deg,#FEF08A 0%,#F59E0B 100%)',
    text: '#1E293B',
    accent: '#B45309',
  },
  {
    id: 'legend',
    variant: 'ticket',
    label: 'ЛЕГЕНДА',
    sub: 'PRO УРОВЕНЬ',
    bg: '#EA580C',
    gradient: 'linear-gradient(135deg,#FB923C 0%,#DC2626 100%)',
    text: '#FFFFFF',
    accent: '#FEF08A',
  },
  {
    id: 'done',
    variant: 'rocket',
    label: 'ГОТОВО!',
    sub: 'УРОК СДАН',
    bg: '#7C3AED',
    gradient: 'linear-gradient(135deg,#C084FC 0%,#6D28D9 100%)',
    text: '#FFFFFF',
    accent: '#FDE68A',
  },
  {
    id: 'gamer',
    variant: 'gamer',
    label: 'LVL 99',
    sub: 'ПОЛНЫЙ ФОКУС',
    bg: '#0F172A',
    gradient: 'linear-gradient(135deg,#1E1B4B 0%,#082F49 100%)',
    text: '#FFFFFF',
    accent: '#38BDF8',
  },
  {
    id: 'top',
    variant: 'ribbon',
    label: 'ТОП УРОК',
    sub: '10 ИЗ 10',
    bg: '#E11D48',
    gradient: 'linear-gradient(135deg,#FB7185 0%,#BE123C 100%)',
    text: '#FFFFFF',
    accent: '#FFE4E6',
  },
];

function BadgeStickerGraphic({ badge, compact = false }: { badge: BadgeStickerDef; compact?: boolean }) {
  const iconCls = compact ? 'w-3.5 h-3.5 shrink-0' : 'w-5 h-5 shrink-0';
  const renderIcon = () => {
    switch (badge.variant) {
      case 'trophy':
        return <Trophy className={iconCls} style={{ color: badge.accent }} />;
      case 'terminal':
        return <Terminal className={iconCls} style={{ color: badge.accent }} />;
      case 'shield':
        return <ShieldCheck className={iconCls} style={{ color: badge.accent }} />;
      case 'idea':
        return <Lightbulb className={iconCls} style={{ color: badge.accent }} />;
      case 'ticket':
        return <Crown className={iconCls} style={{ color: badge.accent }} />;
      case 'rocket':
        return <Rocket className={iconCls} style={{ color: badge.accent }} />;
      case 'gamer':
        return <Gamepad2 className={iconCls} style={{ color: badge.accent }} />;
      default:
        return <Heart className={iconCls} style={{ color: badge.accent, fill: badge.accent }} />;
    }
  };

  if (badge.variant === 'terminal') {
    return (
      <div
        className={`sticker-vinyl-gloss relative border-[3px] border-white rounded-xl overflow-hidden ${
          compact ? 'px-2 py-1.5 w-full' : 'px-3 py-2 min-w-[116px]'
        }`}
        style={{ background: badge.gradient, color: badge.text }}
      >
        <div className="flex items-center gap-1 mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
          <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        </div>
        <div className="flex items-center gap-1.5 font-mono">
          {renderIcon()}
          <div className="leading-none text-left min-w-0">
            <div className={`${compact ? 'text-[10.5px]' : 'text-[13px]'} font-black tracking-tight truncate`}>
              {badge.label}
            </div>
            <div className="text-[7px] font-bold opacity-75 tracking-widest mt-0.5 uppercase">
              {badge.sub}
            </div>
          </div>
        </div>
        {!compact && <span className="sticker-peel-corner" aria-hidden="true" />}
      </div>
    );
  }

  if (badge.variant === 'ticket') {
    return (
      <div
        className={`sticker-vinyl-gloss relative border-[3px] border-white rounded-lg overflow-hidden ${
          compact ? 'px-2.5 py-2 w-full' : 'px-4 py-2.5 min-w-[124px]'
        }`}
        style={{ background: badge.gradient, color: badge.text }}
      >
        <span className="w-2.5 h-2.5 rounded-full bg-white/95 absolute -left-1.5 top-1/2 -translate-y-1/2" />
        <span className="w-2.5 h-2.5 rounded-full bg-white/95 absolute -right-1.5 top-1/2 -translate-y-1/2" />
        <div className="flex items-center justify-center gap-1.5 relative z-10">
          {renderIcon()}
          <div className="leading-none text-left">
            <div className={`${compact ? 'text-[10.5px]' : 'text-[13px]'} font-black tracking-tight whitespace-nowrap`}>
              {badge.label}
            </div>
            <div className="text-[7px] font-extrabold opacity-90 tracking-widest mt-0.5 uppercase whitespace-nowrap">
              {badge.sub}
            </div>
          </div>
        </div>
        {!compact && <span className="sticker-peel-corner" aria-hidden="true" />}
      </div>
    );
  }

  if (badge.variant === 'shield' || badge.variant === 'trophy') {
    return (
      <div
        className={`sticker-vinyl-gloss relative border-[3px] border-white rounded-t-2xl rounded-b-[20px] overflow-hidden ${
          compact ? 'px-2 py-2 w-full' : 'px-3.5 py-2.5 min-w-[116px]'
        }`}
        style={{ background: badge.gradient, color: badge.text }}
      >
        <div className="relative z-10 flex items-center justify-center gap-1.5">
          <span className="p-1 rounded-full bg-white/18 flex items-center justify-center">
            {renderIcon()}
          </span>
          <div className="leading-none text-left">
            <div className={`${compact ? 'text-[10.5px]' : 'text-[13px]'} font-black tracking-tight whitespace-nowrap`}>
              {badge.label}
            </div>
            <div className="text-[7px] font-extrabold opacity-85 tracking-widest mt-0.5 uppercase whitespace-nowrap">
              {badge.sub}
            </div>
          </div>
        </div>
        {!compact && <span className="sticker-peel-corner" aria-hidden="true" />}
      </div>
    );
  }

  if (badge.variant === 'gamer') {
    return (
      <div
        className={`sticker-vinyl-gloss relative border-[3px] border-white rounded-full overflow-hidden ${
          compact ? 'px-2.5 py-2 w-full' : 'px-4 py-2.5 min-w-[120px]'
        }`}
        style={{
          background: badge.gradient,
          color: badge.text,
          boxShadow: compact ? undefined : 'inset 0 0 0 1.5px rgba(56,189,248,0.65)',
        }}
      >
        <div className="relative z-10 flex items-center justify-center gap-1.5">
          {renderIcon()}
          <div className="leading-none text-left">
            <div className={`${compact ? 'text-[10.5px]' : 'text-[13px]'} font-black tracking-wide text-cyan-200 whitespace-nowrap`}>
              {badge.label}
            </div>
            <div className="text-[7px] font-extrabold opacity-80 tracking-widest mt-0.5 uppercase whitespace-nowrap">
              {badge.sub}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`sticker-vinyl-gloss relative border-[3px] border-white overflow-hidden ${
        badge.variant === 'idea' ? 'rounded-[22px]' : badge.variant === 'ribbon' ? 'rounded-2xl rounded-br-sm' : 'rounded-2xl'
      } ${compact ? 'px-2 py-2 w-full' : 'px-3.5 py-2.5 min-w-[116px]'}`}
      style={{ background: badge.gradient, color: badge.text }}
    >
      <div className="relative z-10 flex items-center justify-center gap-1.5">
        <span className="p-1 rounded-lg bg-white/20 flex items-center justify-center">
          {renderIcon()}
        </span>
        <div className="leading-none text-left">
          <div className={`${compact ? 'text-[10.5px]' : 'text-[13px]'} font-black tracking-tight whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.16)]`}>
            {badge.label}
          </div>
          <div className="text-[7px] font-extrabold opacity-85 tracking-widest mt-0.5 uppercase whitespace-nowrap">
            {badge.sub}
          </div>
        </div>
      </div>
      {!compact && <span className="sticker-peel-corner" aria-hidden="true" />}
    </div>
  );
}

const STICKER_PIN_COLORS = ['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#EC4899'];
const NOTE_COLORS = [
  { bg: '#FEF08A', label: 'Жёлтый' },
  { bg: '#BAE6FD', label: 'Голубой' },
  { bg: '#FBCFE8', label: 'Розовый' },
  { bg: '#BBF7D0', label: 'Мятный' },
  { bg: '#DDD6FE', label: 'Сирень' },
  { bg: '#FED7AA', label: 'Персик' },
];

/* ---------------- STROKE RENDERER ---------------- */

function renderStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawStroke,
  w: number,
  h: number,
) {
  if (stroke.points.length === 0) return;
  const minDim = Math.max(120, Math.min(w, h));
  const lineW = Math.max(stroke.tool === 'eraser' ? 14 : 2.2, stroke.sizePct * minDim * (stroke.tool === 'eraser' ? 2.4 : 1));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = lineW;
  } else if (stroke.tool === 'chalk') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineW;
    ctx.globalAlpha = 0.86;
    ctx.shadowColor = stroke.color;
    ctx.shadowBlur = 1.6;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineW * 1.15;
    ctx.globalAlpha = 0.96;
  }

  const pts = stroke.points;

  if (stroke.tool === 'line' && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'rect' && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    ctx.beginPath();
    ctx.roundRect(
      Math.min(a.x, b.x) * w,
      Math.min(a.y, b.y) * h,
      Math.abs(b.x - a.x) * w,
      Math.abs(b.y - a.y) * h,
      6,
    );
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'circle' && pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    ctx.beginPath();
    ctx.ellipse(
      ((a.x + b.x) / 2) * w,
      ((a.y + b.y) / 2) * h,
      Math.max(2, (Math.abs(b.x - a.x) * w) / 2),
      Math.max(2, (Math.abs(b.y - a.y) * h) / 2),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * w, pts[0].y * h, lineW / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x * w, pts[0].y * h);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = ((pts[i].x + pts[i + 1].x) / 2) * w;
    const my = ((pts[i].y + pts[i + 1].y) / 2) * h;
    ctx.quadraticCurveTo(pts[i].x * w, pts[i].y * h, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x * w, last.y * h);
  ctx.stroke();

  if (stroke.tool === 'chalk') {
    ctx.globalAlpha = 0.24;
    ctx.shadowBlur = 0;
    let s = stroke.seed;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const step = Math.max(1, Math.floor(pts.length / 40));
    for (let i = 0; i < pts.length; i += step) {
      const p = pts[i];
      for (let k = 0; k < 2; k++) {
        ctx.fillRect(
          p.x * w + (rand() - 0.5) * lineW * 1.45,
          p.y * h + (rand() - 0.5) * lineW * 1.45,
          1.5,
          1.5,
        );
      }
    }
  }

  ctx.restore();
}

/* ---------------- REALISTIC STICKER ITEM COMPONENT ---------------- */

function DieCutThumb({ def }: { def: MoodStickerDef }) {
  const { url, cut } = useDieCutSticker(def.imageUrl, def.autoCutout);
  return (
    <div
      className="w-16 h-16 flex items-center justify-center relative"
      style={cut ? { filter: 'drop-shadow(0 4px 5px rgba(0,0,0,0.42))' } : undefined}
    >
      <img
        src={url}
        alt={def.label}
        referrerPolicy="no-referrer"
        draggable={false}
        className={
          cut
            ? 'w-full h-full object-contain'
            : 'w-full h-full object-cover rounded-xl border-2 border-white shadow-md'
        }
      />
    </div>
  );
}

interface PlacedStickerViewProps {
  sticker: PlacedSticker;
  selected: boolean;
  activeGesture: StickerGesture['type'] | null;
  interactive: boolean;
  fullscreen: boolean;
  onSelect: () => void;
  onMoveStart: (e: React.PointerEvent<HTMLDivElement>) => void;
  onRotateStart: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onResizeStart: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onRemove: () => void;
}

function PlacedStickerView({
  sticker,
  selected,
  activeGesture,
  interactive,
  fullscreen,
  onSelect,
  onMoveStart,
  onRotateStart,
  onResizeStart,
  onRemove,
}: PlacedStickerViewProps) {
  const { url: moodUrl, cut: moodCut } = useDieCutSticker(
    sticker.imageUrl || '',
    Boolean(sticker.kind === 'mood' && sticker.imageUrl && sticker.autoCutout),
  );

  const baseScale = fullscreen ? 1.15 : 0.72;
  const effectiveScale = sticker.scale * baseScale;
  const isMoving = activeGesture === 'move';
  const isBusy = activeGesture !== null;
  const invScale = 1 / Math.max(0.55, effectiveScale);

  return (
    <div
      onPointerDown={(e) => {
        if (!interactive) return;
        onSelect();
        onMoveStart(e);
      }}
      onClick={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        onSelect();
      }}
      className={`group absolute select-none ${
        interactive ? (isMoving ? 'cursor-grabbing' : 'cursor-grab') : 'pointer-events-none'
      } ${sticker.fresh ? 'sticker-slap-in' : ''}`}
      style={{
        left: `${sticker.xPct * 100}%`,
        top: `${sticker.yPct * 100}%`,
        zIndex: isBusy ? 60 : selected ? 50 : sticker.zIndex,
        ['--sticker-tilt' as string]: `${sticker.tilt}deg`,
        ['--sticker-scale' as string]: String(effectiveScale),
        transform: `translate(-50%, -50%) scale(${isMoving ? effectiveScale * 1.05 : effectiveScale}) rotate(${sticker.tilt}deg)`,
        transition: isBusy
          ? 'none'
          : 'transform 160ms cubic-bezier(0.22,1,0.36,1), filter 160ms ease',
      }}
      title={interactive ? `${sticker.label} (тяните за стикер или за стрелочку вращения)` : sticker.label}
    >
      {/* Subtle selection ring when active */}
      {interactive && selected && (
        <div
          className="pointer-events-none absolute -inset-1.5 rounded-2xl border border-dashed border-amber-300/80"
          aria-hidden="true"
        />
      )}

      {/* MOOD GENERATED MASCOT STICKER */}
      {sticker.kind === 'mood' && sticker.imageUrl && (
        <div className="relative flex flex-col items-center">
          {moodCut ? (
            <div
              className="relative w-[112px] h-[112px] flex items-center justify-center"
              style={{
                filter: isMoving
                  ? 'drop-shadow(0 16px 20px rgba(0,0,0,0.52)) drop-shadow(0 4px 6px rgba(0,0,0,0.3))'
                  : 'drop-shadow(0 6px 10px rgba(0,0,0,0.44)) drop-shadow(0 2px 3px rgba(0,0,0,0.28))',
              }}
            >
              <img
                src={moodUrl}
                alt={sticker.label}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-contain pointer-events-none"
              />
            </div>
          ) : (
            <div
              className="sticker-vinyl-gloss relative w-[104px] h-[104px] rounded-[22px] border-[4px] border-white overflow-hidden"
              style={{
                backgroundColor: sticker.bg,
                boxShadow: isMoving
                  ? '0 18px 28px rgba(0,0,0,0.52), 0 4px 8px rgba(0,0,0,0.32)'
                  : '0 8px 16px rgba(0,0,0,0.42), 0 2px 4px rgba(0,0,0,0.28)',
              }}
            >
              <img
                src={sticker.imageUrl}
                alt={sticker.label}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-cover pointer-events-none"
              />
              <span className="sticker-peel-corner" aria-hidden="true" />
            </div>
          )}
          <span
            className="-mt-2 px-2.5 py-0.5 rounded-full border-2 border-white text-[10px] font-black tracking-tight whitespace-nowrap shadow-[0_3px_8px_rgba(0,0,0,0.35)]"
            style={{ backgroundColor: sticker.bg, color: sticker.text }}
          >
            {sticker.label}
          </span>
        </div>
      )}

      {/* GLOSSY VINYL BADGE STICKER */}
      {sticker.kind === 'badge' && (() => {
        const badgeDef = BADGE_STICKERS.find((b) => b.id === sticker.badgeId || b.label === sticker.label);
        if (!badgeDef) return null;
        return (
          <div
            style={{
              filter: isMoving
                ? 'drop-shadow(0 16px 18px rgba(0,0,0,0.48))'
                : 'drop-shadow(0 7px 11px rgba(0,0,0,0.38))',
            }}
          >
            <BadgeStickerGraphic badge={badgeDef} />
          </div>
        );
      })()}

      {/* REALISTIC STICKY NOTE */}
      {sticker.kind === 'note' && (
        <div
          className="relative w-[132px] min-h-[82px] px-3 pt-4 pb-3 rounded-[4px] text-[#1E293B]"
          style={{
            background: `linear-gradient(168deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 32%), ${sticker.bg}`,
            boxShadow: isMoving
              ? '0 18px 26px rgba(0,0,0,0.46), 0 4px 8px rgba(0,0,0,0.24)'
              : '2px 8px 16px rgba(0,0,0,0.36), 0 1px 2px rgba(0,0,0,0.22)',
          }}
        >
          {sticker.attachStyle === 'tape' ? (
            <span
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-12 h-4 rotate-[-2deg] border border-white/40 shadow-sm pointer-events-none"
              style={{ backgroundColor: 'rgba(255,255,255,0.52)', backdropFilter: 'blur(2px)' }}
            />
          ) : (
            <span
              className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full border border-black/25 pointer-events-none"
              style={{
                background: `radial-gradient(circle at 32% 30%, #FFFFFF 0%, ${sticker.pinColor} 38%, rgba(0,0,0,0.45) 100%)`,
                boxShadow: '1px 3px 5px rgba(0,0,0,0.45)',
              }}
            />
          )}
          <div className="text-[11.5px] font-bold leading-snug break-words">{sticker.label}</div>
          <span className="sticker-peel-corner" aria-hidden="true" />
        </div>
      )}

      {/* Intuitive Drag-to-Rotate Arrow Handle (top center) */}
      {interactive && (selected || activeGesture === 'rotate') && (
        <div
          className="absolute left-1/2 flex flex-col items-center pointer-events-none"
          style={{
            bottom: '100%',
            transform: `translateX(-50%) scale(${invScale})`,
            transformOrigin: 'bottom center',
          }}
        >
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onRotateStart(e);
            }}
            className={`pointer-events-auto w-7 h-7 rounded-full border-2 border-white flex items-center justify-center shadow-lg transition-colors ${
              activeGesture === 'rotate'
                ? 'bg-amber-300 text-slate-950 cursor-grabbing scale-110'
                : 'bg-slate-900/95 hover:bg-amber-300 text-amber-200 hover:text-slate-950 cursor-grab'
            }`}
            title="Потяните стрелочку, чтобы повернуть стикер"
            aria-label="Повернуть стикер"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-3 bg-amber-300/80" />
        </div>
      )}

      {/* Remove button (top-right corner) */}
      {interactive && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className={`absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-400 border-2 border-white text-white flex items-center justify-center shadow-md transition-opacity ${
            selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
          style={{ transform: `scale(${invScale})` }}
          title="Отклеить стикер"
          aria-label="Отклеить стикер"
        >
          <X className="w-3 h-3" />
        </button>
      )}

      {/* Drag-to-resize corner handle (bottom-right) */}
      {interactive && selected && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizeStart(e);
          }}
          className="absolute -bottom-2.5 -right-2.5 w-5 h-5 rounded-full bg-white border-2 border-slate-900 shadow-md cursor-nwse-resize"
          style={{ transform: `scale(${invScale})` }}
          title="Потяните, чтобы изменить размер"
          aria-label="Изменить размер стикера"
        />
      )}
    </div>
  );
}

/* ---------------- MAIN BOARD WIDGET ---------------- */

interface StickerBoardZoneProps {
  items: PlayfulDesktopItem[];
  isDropHover: boolean;
  windowStyle: LauncherWindowStyle;
  darkWallpaper: boolean;
  onUnpinItem: (id: string) => void;
  onOpenItem: (item: PlayfulDesktopItem) => void;
  onHoverChange?: (hover: boolean) => void;
}

export function StickerBoardZone({
  items,
  isDropHover,
  windowStyle,
  onUnpinItem,
  onOpenItem,
  onHoverChange,
}: StickerBoardZoneProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [mode, setMode] = useState<BoardMode>('draw');
  const [tool, setTool] = useState<DrawTool>('chalk');
  const [color, setColor] = useState(BOARD_COLORS[0].id);
  const [brushIdx, setBrushIdx] = useState(1);
  const [surface, setSurface] = useState<BoardSurface>('slate');
  const [grid, setGrid] = useState<BoardGrid>('none');

  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [redoStack, setRedoStack] = useState<DrawStroke[]>([]);
  const activeStrokeRef = useRef<DrawStroke | null>(null);

  const [activePack, setActivePack] = useState<StickerPackId>('emoji');
  const [noteInput, setNoteInput] = useState('');
  const [noteColorIdx, setNoteColorIdx] = useState(0);
  const [placedStickers, setPlacedStickers] = useState<PlacedSticker[]>([]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const zCounterRef = useRef(10);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cursorInfo, setCursorInfo] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  const [gesture, setGesture] = useState<StickerGesture | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreen) {
        e.preventDefault();
        e.stopPropagation();
        setFullscreen(false);
        return;
      }
      if (!fullscreen && !selectedStickerId) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'я' || e.key === 'Я')) {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  // Global window pointer move/up so dragging, rotating, or resizing stays smooth even outside sticker bounds
  useEffect(() => {
    if (!gesture) return;
    const onMove = (e: PointerEvent) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (gesture.type === 'move') {
        const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width - gesture.offsetXPct));
        const ny = Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / rect.height - gesture.offsetYPct));
        setPlacedStickers((prev) =>
          prev.map((s) => (s.id === gesture.id ? { ...s, xPct: nx, yPct: ny } : s)),
        );
      } else if (gesture.type === 'rotate') {
        const st = placedStickers.find((x) => x.id === gesture.id);
        if (!st) return;
        const cx = rect.left + st.xPct * rect.width;
        const cy = rect.top + st.yPct * rect.height;
        const currentAngle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
        const nextTilt = gesture.baseTilt + (currentAngle - gesture.startAngle);
        setPlacedStickers((prev) =>
          prev.map((s) => (s.id === gesture.id ? { ...s, tilt: nextTilt } : s)),
        );
      } else if (gesture.type === 'resize') {
        const st = placedStickers.find((x) => x.id === gesture.id);
        if (!st) return;
        const cx = rect.left + st.xPct * rect.width;
        const cy = rect.top + st.yPct * rect.height;
        const dist = Math.max(20, Math.hypot(e.clientX - cx, e.clientY - cy));
        const nextScale = Math.max(0.55, Math.min(2.0, gesture.baseScale * (dist / Math.max(20, gesture.startDist))));
        setPlacedStickers((prev) =>
          prev.map((s) => (s.id === gesture.id ? { ...s, scale: Number(nextScale.toFixed(2)) } : s)),
        );
      }
    };
    const onUp = () => setGesture(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [gesture, placedStickers]);

  const redrawCanvas = useCallback(
    (extraStroke?: DrawStroke | null) => {
      const cvs = canvasRef.current;
      const stage = stageRef.current;
      if (!cvs || !stage) return;
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (cvs.width !== Math.floor(w * dpr) || cvs.height !== Math.floor(h * dpr)) {
        cvs.width = Math.floor(w * dpr);
        cvs.height = Math.floor(h * dpr);
      }

      const ctx = cvs.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      for (const s of strokes) {
        renderStroke(ctx, s, w, h);
      }
      if (extraStroke) {
        renderStroke(ctx, extraStroke, w, h);
      }
    },
    [strokes],
  );

  useEffect(() => {
    redrawCanvas(activeStrokeRef.current);
  }, [redrawCanvas, fullscreen, collapsed]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || collapsed) return;
    const ro = new ResizeObserver(() => redrawCanvas(activeStrokeRef.current));
    ro.observe(stage);
    return () => ro.disconnect();
  }, [redrawCanvas, collapsed, fullscreen]);

  const handleUndo = () => {
    setStrokes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, last]);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setStrokes((s) => [...s, last]);
      return prev.slice(0, -1);
    });
  };

  const handleClearDrawing = () => {
    setStrokes([]);
    setRedoStack([]);
  };

  const getNormPoint = (clientX: number, clientY: number): NormalizedPoint => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleDrawStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'draw' || e.button !== 0) return;
    e.stopPropagation();
    setSelectedStickerId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e.clientX, e.clientY);
    const stroke: DrawStroke = {
      id: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: fullscreen ? tool : tool === 'eraser' ? 'eraser' : 'chalk',
      color,
      sizePct: fullscreen ? BRUSH_SIZES[brushIdx].pct : 0.014,
      points: [pt],
      seed: Math.floor(Math.random() * 100000) + 1,
    };
    activeStrokeRef.current = stroke;
    redrawCanvas(stroke);
  };

  const handleDrawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect) {
      setCursorInfo({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        visible: mode === 'draw',
      });
    }
    const active = activeStrokeRef.current;
    if (!active) return;
    e.stopPropagation();
    const pt = getNormPoint(e.clientX, e.clientY);
    if (active.tool === 'line' || active.tool === 'rect' || active.tool === 'circle') {
      active.points = [active.points[0], pt];
    } else {
      const prev = active.points[active.points.length - 1];
      if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.002) return;
      active.points.push(pt);
    }
    redrawCanvas(active);
  };

  const handleDrawEnd = () => {
    const finished = activeStrokeRef.current;
    if (!finished) return;
    activeStrokeRef.current = null;
    setStrokes((prev) => [...prev, finished]);
    setRedoStack([]);
  };

  /* ---- Sticker Actions ---- */

  const placeSticker = (
    sticker: Omit<PlacedSticker, 'id' | 'xPct' | 'yPct' | 'tilt' | 'scale' | 'zIndex' | 'fresh'>,
  ) => {
    const idx = placedStickers.length;
    const xPct = 0.22 + ((idx * 0.17) % 0.56);
    const yPct = 0.28 + ((idx * 0.19) % 0.44);
    const tilt = (idx % 2 === 0 ? -1 : 1) * (2 + (idx % 6));
    const z = ++zCounterRef.current;
    const newId = `st_${Date.now()}_${idx}`;
    setPlacedStickers((prev) => [
      ...prev.slice(-24),
      { ...sticker, id: newId, xPct, yPct, tilt, scale: 1, zIndex: z, fresh: true },
    ]);
    setMode('stickers');
    setSelectedStickerId(newId);
    window.setTimeout(() => {
      setPlacedStickers((prev) => prev.map((s) => (s.id === newId ? { ...s, fresh: false } : s)));
    }, 320);
  };

  const addMoodSticker = (def: MoodStickerDef) => {
    placeSticker({
      kind: 'mood',
      label: def.label,
      imageUrl: def.imageUrl,
      autoCutout: def.autoCutout,
      bg: def.captionBg,
      text: def.captionText,
      pinColor: STICKER_PIN_COLORS[placedStickers.length % STICKER_PIN_COLORS.length],
    });
  };

  const addBadgeSticker = (def: BadgeStickerDef) => {
    placeSticker({
      kind: 'badge',
      badgeId: def.id,
      label: def.label,
      bg: def.bg,
      gradient: def.gradient,
      text: def.text,
      pinColor: STICKER_PIN_COLORS[placedStickers.length % STICKER_PIN_COLORS.length],
    });
  };

  const addCustomNote = () => {
    const text = noteInput.trim();
    if (!text) return;
    const pal = NOTE_COLORS[noteColorIdx];
    placeSticker({
      kind: 'note',
      label: text.slice(0, 48),
      bg: pal.bg,
      text: '#1E293B',
      pinColor: STICKER_PIN_COLORS[placedStickers.length % STICKER_PIN_COLORS.length],
      attachStyle: placedStickers.length % 2 === 0 ? 'tape' : 'pin',
    });
    setNoteInput('');
  };

  const surfaceMeta = BOARD_SURFACES.find((s) => s.id === surface) ?? BOARD_SURFACES[0];
  const gridBgCss: Record<BoardGrid, string> = {
    none: 'none',
    grid: 'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
    lines: 'linear-gradient(rgba(255,255,255,0.11) 1px, transparent 1px)',
    dots: 'radial-gradient(rgba(255,255,255,0.22) 1.2px, transparent 1.2px)',
  };
  const gridSizeCss: Record<BoardGrid, string> = {
    none: 'auto',
    grid: fullscreen ? '32px 32px' : '20px 20px',
    lines: fullscreen ? '100% 34px' : '100% 22px',
    dots: fullscreen ? '26px 26px' : '18px 18px',
  };

  const cycleGrid = () => {
    const order: BoardGrid[] = ['none', 'grid', 'lines', 'dots'];
    setGrid((g) => order[(order.indexOf(g) + 1) % order.length]);
  };

  const previewBrushPx = (() => {
    const rect = stageRef.current?.getBoundingClientRect();
    const minDim = rect ? Math.max(120, Math.min(rect.width, rect.height)) : 220;
    const pct = fullscreen ? BRUSH_SIZES[brushIdx].pct : 0.014;
    return Math.max(tool === 'eraser' ? 14 : 4, pct * minDim * (tool === 'eraser' ? 2.4 : 1));
  })();

  const frameClass =
    windowStyle === 'neon'
      ? 'bg-[#081222]/96 border-2 border-cyan-400/60 text-white shadow-[0_24px_60px_rgba(6,182,212,0.3)]'
      : 'board-wood-grain border-[3px] border-[#4A2E19] text-amber-50 shadow-[0_20px_48px_rgba(0,0,0,0.46)]';

  const boardBody = (
    <div
      data-drop-zone="board"
      data-interactive-prop="board"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onClick={(e) => e.stopPropagation()}
      className={`flex flex-col overflow-hidden transition-all duration-200 ${frameClass} ${
        fullscreen
          ? 'fixed inset-3 sm:inset-5 bottom-14 z-[135] rounded-2xl'
          : `absolute right-4 top-10 z-20 rounded-xl w-[262px] ${
              isDropHover ? 'scale-[1.02] ring-2 ring-amber-300' : ''
            }`
      }`}
      style={{ cursor: 'default' }}
    >
      {/* Brass corner accents */}
      <span className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-[2.5px] border-l-[2.5px] border-amber-300/65 rounded-tl-xl z-30" />
      <span className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-[2.5px] border-r-[2.5px] border-amber-300/65 rounded-tr-xl z-30" />
      <span className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-[2.5px] border-l-[2.5px] border-amber-300/65 rounded-bl-xl z-30" />
      <span className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-[2.5px] border-r-[2.5px] border-amber-300/65 rounded-br-xl z-30" />

      {/* Header Bar */}
      <div className={`flex items-center justify-between gap-1.5 bg-black/30 border-b border-white/12 shrink-0 ${
        fullscreen ? 'px-3.5 py-2' : 'px-2.5 py-1.5'
      }`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <Pin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className={`${fullscreen ? 'text-[12.5px]' : 'text-[11px]'} font-bold tracking-tight truncate`}>
            Доска
          </span>
          {placedStickers.length > 0 && (
            <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-300/20 text-amber-200 tabular-nums">
              {placedStickers.length}
            </span>
          )}
        </div>

        {/* Draw / Stickers toggle only in fullscreen to keep mini super clean */}
        {!collapsed && fullscreen && (
          <div className="flex items-center bg-black/30 p-0.5 rounded-lg border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('draw');
                setSelectedStickerId(null);
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                mode === 'draw' ? 'bg-amber-300 text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>Рисовать</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('stickers')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                mode === 'stickers' ? 'bg-amber-300 text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
              }`}
            >
              <Sticker className="w-3 h-3" />
              <span>Стикеры</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md font-semibold transition-colors ${
                fullscreen
                  ? 'px-2.5 py-1 text-[11px] bg-amber-300 text-slate-950 hover:bg-amber-200'
                  : 'p-1 bg-white/12 hover:bg-white/25 text-white'
              }`}
              title={fullscreen ? 'Свернуть в мини-формат (Esc)' : 'Развернуть доску (все инструменты и стикеры)'}
            >
              {fullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>В мини</span>
                </>
              ) : (
                <Maximize2 className="w-3 h-3" />
              )}
            </button>
          )}
          {!fullscreen && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="p-1 rounded-md hover:bg-white/15"
              title={collapsed ? 'Развернуть' : 'Скрыть'}
            >
              {collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div
          className={`flex-1 min-h-0 flex ${
            fullscreen ? 'flex-col lg:flex-row gap-3 p-3' : 'flex-col gap-1.5 p-2'
          }`}
        >
          {/* DRAWING + STICKER STAGE COLUMN */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-1.5">
            {/* MINI COMPACT BAR — ONLY essential quick controls */}
            {!fullscreen ? (
              <div className="flex items-center justify-between gap-1 px-1.5 py-1 rounded-lg bg-black/28 border border-white/10">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Мел"
                    onClick={() => {
                      setMode('draw');
                      setTool('chalk');
                    }}
                    className={`p-1 rounded ${
                      mode === 'draw' && tool !== 'eraser' ? 'bg-amber-300 text-slate-950' : 'text-white/80 hover:bg-white/15'
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Ластик"
                    onClick={() => {
                      setMode('draw');
                      setTool('eraser');
                    }}
                    className={`p-1 rounded ${
                      mode === 'draw' && tool === 'eraser' ? 'bg-amber-300 text-slate-950' : 'text-white/80 hover:bg-white/15'
                    }`}
                  >
                    <Eraser className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Очистить"
                    onClick={handleClearDrawing}
                    disabled={strokes.length === 0}
                    className="p-1 rounded text-rose-200/85 hover:bg-rose-500/30 disabled:opacity-30"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {BOARD_COLORS.slice(0, 4).map((c) => {
                    const active = mode === 'draw' && tool !== 'eraser' && color === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.label}
                        onClick={() => {
                          setMode('draw');
                          setTool('chalk');
                          setColor(c.id);
                        }}
                        className={`w-3.5 h-3.5 rounded-full transition-transform ${
                          active ? 'scale-125 ring-1.5 ring-white' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.id }}
                      />
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFullscreen(true);
                    setMode('stickers');
                  }}
                  title="Открыть стикеры на большой доске"
                  className="p-1 rounded bg-white/12 hover:bg-amber-300 hover:text-slate-950 text-amber-200 transition-colors"
                >
                  <Sticker className="w-3 h-3" />
                </button>
              </div>
            ) : (
              /* FULLSCREEN RICH TOOLBAR */
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-black/28 border border-white/10">
                <div className="flex items-center gap-1">
                  {[
                    { id: 'chalk' as const, icon: Pencil, label: 'Мел' },
                    { id: 'marker' as const, icon: Highlighter, label: 'Маркер' },
                    { id: 'line' as const, icon: Minus, label: 'Линия' },
                    { id: 'rect' as const, icon: Square, label: 'Рамка' },
                    { id: 'circle' as const, icon: Circle, label: 'Круг' },
                    { id: 'eraser' as const, icon: Eraser, label: 'Ластик' },
                  ].map((t) => {
                    const Icon = t.icon;
                    const active = mode === 'draw' && tool === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        title={t.label}
                        onClick={() => {
                          setMode('draw');
                          setTool(t.id);
                        }}
                        className={`p-1.5 rounded-lg transition-colors ${
                          active
                            ? 'bg-amber-300 text-slate-950 shadow-sm'
                            : 'text-white/80 hover:bg-white/15 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}

                  <span className="w-px h-4 bg-white/15 mx-0.5" />

                  {BRUSH_SIZES.map((sz, i) => (
                    <button
                      key={sz.id}
                      type="button"
                      title={sz.label}
                      onClick={() => {
                        setMode('draw');
                        setBrushIdx(i);
                      }}
                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                        brushIdx === i ? 'bg-white/25 ring-1 ring-amber-300/70' : 'hover:bg-white/12'
                      }`}
                    >
                      <span
                        className="rounded-full bg-white block"
                        style={{ width: sz.pxPreview, height: sz.pxPreview }}
                      />
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {BOARD_COLORS.map((c) => {
                    const active = mode === 'draw' && tool !== 'eraser' && color === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.label}
                        onClick={() => {
                          setMode('draw');
                          if (tool === 'eraser') setTool('chalk');
                          setColor(c.id);
                        }}
                        className={`w-4.5 h-4.5 rounded-full transition-transform ${
                          active ? 'scale-125 ring-2 ring-white shadow' : 'opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.id }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-1">
                  {BOARD_SURFACES.map((sf) => (
                    <button
                      key={sf.id}
                      type="button"
                      title={`Фон: ${sf.label}`}
                      onClick={() => setSurface(sf.id)}
                      className={`w-4 h-4 rounded-[4px] border transition-transform ${
                        surface === sf.id ? 'border-amber-300 scale-110' : 'border-white/30 opacity-80'
                      }`}
                      style={{ backgroundColor: sf.swatch }}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={cycleGrid}
                    title={`Сетка: ${
                      grid === 'none' ? 'нет' : grid === 'grid' ? 'клетка' : grid === 'lines' ? 'линейка' : 'точки'
                    }`}
                    className={`p-1.5 rounded-lg transition-colors ${
                      grid !== 'none' ? 'bg-white/25 text-amber-200' : 'text-white/75 hover:bg-white/15'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={strokes.length === 0}
                    title="Отменить (Ctrl+Z)"
                    className="p-1.5 rounded-lg text-white/80 hover:bg-white/15 disabled:opacity-30"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    title="Повторить"
                    className="p-1.5 rounded-lg text-white/80 hover:bg-white/15 disabled:opacity-30"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDrawing}
                    disabled={strokes.length === 0}
                    title="Очистить рисунки"
                    className="p-1.5 rounded-lg text-rose-200/85 hover:bg-rose-500/30 disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Chalkboard Surface */}
            <div
              ref={stageRef}
              onPointerMove={(e) => {
                if (mode === 'draw' && stageRef.current) {
                  const r = stageRef.current.getBoundingClientRect();
                  setCursorInfo({ x: e.clientX - r.left, y: e.clientY - r.top, visible: true });
                }
              }}
              onPointerLeave={() => {
                setCursorInfo((c) => ({ ...c, visible: false }));
              }}
              onClick={() => setSelectedStickerId(null)}
              className={`relative rounded-lg overflow-hidden border-2 border-[#3C2515]/80 select-none ${
                fullscreen ? 'flex-1 min-h-[280px]' : 'h-[158px]'
              }`}
              style={{
                backgroundImage:
                  grid === 'none' ? surfaceMeta.style : `${gridBgCss[grid]}, ${surfaceMeta.style}`,
                backgroundSize: grid === 'none' ? 'cover' : `${gridSizeCss[grid]}, cover`,
                boxShadow:
                  'inset 0 6px 18px rgba(0,0,0,0.48), inset 0 -2px 8px rgba(255,255,255,0.06)',
              }}
            >
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    surface === 'cork'
                      ? 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(45,25,8,0.28) 100%)'
                      : 'radial-gradient(ellipse 65% 45% at 48% 42%, rgba(255,255,255,0.04) 0%, transparent 70%), radial-gradient(ellipse at 50% 50%, transparent 58%, rgba(0,0,0,0.34) 100%)',
                }}
              />

              <canvas
                ref={canvasRef}
                onPointerDown={handleDrawStart}
                onPointerMove={handleDrawMove}
                onPointerUp={handleDrawEnd}
                onPointerCancel={handleDrawEnd}
                className={`relative z-10 w-full h-full touch-none block ${
                  mode === 'draw' ? 'cursor-none' : 'pointer-events-none'
                }`}
              />

              {mode === 'draw' && cursorInfo.visible && (
                <div
                  className="pointer-events-none absolute z-40 rounded-full border"
                  style={{
                    left: `${cursorInfo.x}px`,
                    top: `${cursorInfo.y}px`,
                    width: `${previewBrushPx}px`,
                    height: `${previewBrushPx}px`,
                    transform: 'translate(-50%, -50%)',
                    borderColor: tool === 'eraser' ? '#FDE047' : color,
                    backgroundColor: tool === 'eraser' ? 'rgba(253,224,71,0.16)' : 'rgba(255,255,255,0.08)',
                    boxShadow: '0 0 0 1px rgba(0,0,0,0.45)',
                  }}
                />
              )}

              {strokes.length === 0 && placedStickers.length === 0 && (
                <div className="pointer-events-none absolute inset-x-2 bottom-2 text-center text-[10px] text-white/45 font-medium">
                  {fullscreen
                    ? mode === 'draw'
                      ? 'Рисуйте мелом, маркером или фигурами'
                      : 'Выберите стикер справа — его можно тянуть и крутить за стрелочку'
                    : 'Рисуйте или разверните ↗'}
                </div>
              )}

              {fullscreen && mode === 'stickers' && placedStickers.length > 0 && (
                <div className="pointer-events-none absolute top-2 left-2.5 z-30 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 border border-white/15 text-[10px] text-white/85">
                  <Move className="w-2.5 h-2.5" />
                  <span>Тяните за стрелочку сверху для вращения, за точку снизу — для размера</span>
                </div>
              )}

              {placedStickers.map((st) => (
                <PlacedStickerView
                  key={st.id}
                  sticker={st}
                  selected={selectedStickerId === st.id}
                  activeGesture={gesture?.id === st.id ? gesture.type : null}
                  interactive={fullscreen && mode === 'stickers'}
                  fullscreen={fullscreen}
                  onSelect={() => {
                    const z = ++zCounterRef.current;
                    setSelectedStickerId(st.id);
                    setPlacedStickers((prev) =>
                      prev.map((s) => (s.id === st.id ? { ...s, zIndex: z } : s)),
                    );
                  }}
                  onMoveStart={(e) => {
                    e.stopPropagation();
                    const rect = stageRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    setGesture({
                      type: 'move',
                      id: st.id,
                      offsetXPct: (e.clientX - rect.left) / rect.width - st.xPct,
                      offsetYPct: (e.clientY - rect.top) / rect.height - st.yPct,
                    });
                  }}
                  onRotateStart={(e) => {
                    const rect = stageRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const cx = rect.left + st.xPct * rect.width;
                    const cy = rect.top + st.yPct * rect.height;
                    const startAngle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
                    setGesture({
                      type: 'rotate',
                      id: st.id,
                      startAngle,
                      baseTilt: st.tilt,
                    });
                  }}
                  onResizeStart={(e) => {
                    const rect = stageRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const cx = rect.left + st.xPct * rect.width;
                    const cy = rect.top + st.yPct * rect.height;
                    const startDist = Math.max(20, Math.hypot(e.clientX - cx, e.clientY - cy));
                    setGesture({
                      type: 'resize',
                      id: st.id,
                      startDist,
                      baseScale: st.scale,
                    });
                  }}
                  onRemove={() => {
                    setPlacedStickers((prev) => prev.filter((s) => s.id !== st.id));
                    if (selectedStickerId === st.id) setSelectedStickerId(null);
                  }}
                />
              ))}
            </div>

            {/* Realistic Chalk Tray Ledge */}
            <div className="h-2.5 rounded-b-md bg-gradient-to-b from-[#9E6E44] via-[#754E2D] to-[#4A2E19] border-t border-amber-200/30 shadow-inner flex items-end justify-end px-3 gap-1.5 pb-0.5 shrink-0">
              <span className="w-5 h-1 rounded-full bg-[#F8FAFC] shadow-[0_1px_2px_rgba(0,0,0,0.4)]" />
              <span className="w-4 h-1 rounded-full bg-[#FEF08A] shadow-[0_1px_2px_rgba(0,0,0,0.4)]" />
              <span className="w-7 h-1.5 rounded-[2px] bg-[#334155] border-t border-[#E2E8F0] shadow-[0_1px_3px_rgba(0,0,0,0.5)] ml-1" />
            </div>
          </div>

          {/* STICKER DRAWER — ONLY shown in fullscreen so mini stays tiny & clean */}
          {fullscreen && (
            <div className="shrink-0 flex flex-col gap-2.5 bg-black/24 border border-white/12 rounded-xl p-3 w-full lg:w-[320px] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <div className="grid grid-cols-4 gap-1 flex-1">
                  {[
                    { id: 'emoji' as const, label: 'Смайлы' },
                    { id: 'mood' as const, label: 'Мишка' },
                    { id: 'badges' as const, label: 'Значки' },
                    { id: 'notes' as const, label: 'Заметки' },
                  ].map((pk) => {
                    const active = activePack === pk.id;
                    return (
                      <button
                        key={pk.id}
                        type="button"
                        onClick={() => setActivePack(pk.id)}
                        className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-amber-300 text-slate-950 shadow-sm'
                            : 'bg-white/10 hover:bg-white/20 text-white/85'
                        }`}
                      >
                        {pk.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {placedStickers.length > 0 && (
                <div className="flex justify-end -mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPlacedStickers([]);
                      setSelectedStickerId(null);
                    }}
                    className="text-[10px] text-white/60 hover:text-amber-200 underline-offset-2 hover:underline"
                  >
                    Снять все стикеры ({placedStickers.length})
                  </button>
                </div>
              )}

              {activePack === 'emoji' && (
                <div className="grid grid-cols-2 gap-2">
                  {EMOJI_STICKERS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => addMoodSticker(st)}
                      className="group p-2 rounded-xl bg-white/8 hover:bg-white/18 border border-white/12 flex flex-col items-center gap-1 transition-all hover:-translate-y-0.5 active:scale-95"
                      title={`Приклеить смайл «${st.label}»`}
                    >
                      <DieCutThumb def={st} />
                      <span className="text-[10px] font-bold text-white/95 truncate max-w-full">
                        {st.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activePack === 'mood' && (
                <div className="grid grid-cols-2 gap-2">
                  {MOOD_STICKERS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => addMoodSticker(st)}
                      className="group p-2 rounded-xl bg-white/8 hover:bg-white/18 border border-white/12 flex flex-col items-center gap-1 transition-all hover:-translate-y-0.5 active:scale-95"
                      title={`Приклеить стикер «${st.label}»`}
                    >
                      <DieCutThumb def={st} />
                      <span className="text-[10px] font-bold text-white/95 truncate max-w-full">
                        {st.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activePack === 'badges' && (
                <div className="grid grid-cols-2 gap-2">
                  {BADGE_STICKERS.map((bd) => (
                    <button
                      key={bd.id}
                      type="button"
                      onClick={() => addBadgeSticker(bd)}
                      className="transition-transform hover:-translate-y-0.5 active:scale-95"
                      style={{ filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.34))' }}
                      title={`Приклеить значок «${bd.label}»`}
                    >
                      <BadgeStickerGraphic badge={bd} compact />
                    </button>
                  ))}
                </div>
              )}

              {activePack === 'notes' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    {NOTE_COLORS.map((nc, i) => (
                      <button
                        key={nc.label}
                        type="button"
                        title={nc.label}
                        onClick={() => setNoteColorIdx(i)}
                        className={`w-6 h-6 rounded-md border-2 transition-transform ${
                          noteColorIdx === i ? 'border-white scale-110 shadow-md' : 'border-transparent opacity-80'
                        }`}
                        style={{ backgroundColor: nc.bg }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value.slice(0, 48))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomNote();
                        }
                      }}
                      placeholder="Текст на стикере…"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/32 border border-white/15 text-[11px] text-white placeholder:text-white/45 outline-none focus:border-amber-300/75"
                    />
                    <button
                      type="button"
                      onClick={addCustomNote}
                      disabled={!noteInput.trim()}
                      title="Прикрепить заметку"
                      className="px-2.5 py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[10px] text-white/60 leading-snug">
                    Заметки крепятся с объёмной кнопкой или скотчем, свободно перетаскиваются и вращаются за стрелочку.
                  </div>
                </div>
              )}

              {items.length > 0 && (
                <div className="pt-2 border-t border-white/15 space-y-1.5 mt-auto">
                  <div className="text-[10px] text-white/75 font-medium">
                    Закреплённые ярлыки ({items.length}):
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-24 overflow-y-auto pt-1">
                    {items.map((it, idx) => {
                      const pinColor = STICKER_PIN_COLORS[idx % STICKER_PIN_COLORS.length];
                      const noteBg = NOTE_COLORS[idx % NOTE_COLORS.length].bg;
                      return (
                        <div
                          key={it.id}
                          onDoubleClick={() => onOpenItem(it)}
                          title={`${it.name} (двойной клик — открыть)`}
                          className="group relative rounded-md p-1.5 pt-2.5 text-[#0F172A] shadow flex items-center gap-1.5 select-none"
                          style={{
                            backgroundColor: noteBg,
                            transform: `rotate(${idx % 2 === 0 ? -1.5 : 1.5}deg)`,
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-black/25"
                            style={{ backgroundColor: pinColor }}
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUnpinItem(it.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 absolute top-0.5 right-0.5 p-0.5 rounded hover:bg-black/10"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                          <div className="relative shrink-0">
                            <OfficialDesktopIcon
                              kind={it.kind}
                              name={it.name}
                              target={it.target}
                              size={20}
                              locked={!it.allowed}
                            />
                            {it.allowed ? (
                              <ArrowUpRight className="w-2 h-2 absolute -bottom-0.5 -left-0.5 bg-white rounded-sm" />
                            ) : (
                              <Lock className="w-2 h-2 absolute -bottom-0.5 -right-0.5 bg-slate-900 text-white rounded-full" />
                            )}
                          </div>
                          <span className="text-[9.5px] font-semibold truncate flex-1">{it.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tiny pinned count indicator in mini mode if desktop icons were dropped onto board */}
          {!fullscreen && items.length > 0 && (
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="text-[9.5px] text-amber-200/85 hover:text-amber-200 text-center py-0.5 rounded bg-black/20"
            >
              Закреплено ярлыков: {items.length} (открыть)
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {fullscreen && (
        <div
          className="fixed inset-0 z-[130] bg-black/55 backdrop-blur-sm"
          onClick={(e) => {
            e.stopPropagation();
            setFullscreen(false);
          }}
        />
      )}
      {boardBody}
    </>
  );
}
