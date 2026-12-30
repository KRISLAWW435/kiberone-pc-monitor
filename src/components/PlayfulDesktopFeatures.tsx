import { useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eraser,
  Lock,
  Maximize2,
  Minimize2,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { LauncherWindowStyle } from '../types';
import { OfficialDesktopIcon } from './OfficialDesktopIcon';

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
    ? 'bg-[#111827]/72 border border-white/22 text-white shadow-[0_16px_42px_rgba(0,0,0,0.35)] backdrop-blur-xl'
    : 'bg-white/76 border border-white/80 text-[#0F172A] shadow-[0_14px_36px_rgba(15,23,42,0.14)] backdrop-blur-xl';
}

/* ---------------- CHALKBOARD & COOL STICKERS WIDGET ---------------- */

type StickerPackId = 'mood' | 'cute' | 'gamer';

interface StickerDef {
  id: string;
  emoji: string;
  label: string;
  bg: string;
  text: string;
  shape?: 'pill' | 'note' | 'badge';
}

interface PlacedSticker {
  id: string;
  emoji: string;
  label: string;
  x: number;
  y: number;
  tilt: number;
  bg: string;
  text: string;
  pinColor: string;
  isNote?: boolean;
}

const CHALK_COLORS = [
  { id: '#F8FAFC', label: 'Белый мел' },
  { id: '#FEF08A', label: 'Жёлтый мел' },
  { id: '#FDA4AF', label: 'Коралловый мел' },
  { id: '#FBCFE8', label: 'Розовый мел' },
  { id: '#7DD3FC', label: 'Голубой мел' },
  { id: '#86EFAC', label: 'Мятный мел' },
  { id: '#D8B4FE', label: 'Сиреневый мел' },
];

const STICKER_PACKS: { id: StickerPackId; label: string; items: StickerDef[] }[] = [
  {
    id: 'mood',
    label: 'Вайб',
    items: [
      { id: 'top', emoji: '😎', label: 'Топчик', bg: '#FEF08A', text: '#0F172A' },
      { id: 'fire', emoji: '🔥', label: 'Огонь!', bg: '#F97316', text: '#FFFFFF' },
      { id: 'wow', emoji: '🤩', label: 'Вау!', bg: '#F43F5E', text: '#FFFFFF' },
      { id: 'mind', emoji: '🤯', label: 'Взрыв', bg: '#8B5CF6', text: '#FFFFFF' },
      { id: 'love', emoji: '🥰', label: 'Обожаю', bg: '#EC4899', text: '#FFFFFF' },
      { id: 'laugh', emoji: '😂', label: 'Ахаха', bg: '#38BDF8', text: '#0F172A' },
      { id: 'power', emoji: '💪', label: 'Смогу!', bg: '#10B981', text: '#FFFFFF' },
      { id: 'sleep', emoji: '😴', label: 'Перерыв', bg: '#CBD5E1', text: '#0F172A' },
    ],
  },
  {
    id: 'cute',
    label: 'Мило',
    items: [
      { id: 'cat', emoji: '🐱', label: 'Мяу-код', bg: '#FBCFE8', text: '#831843' },
      { id: 'bear', emoji: '🐻', label: 'Мишка', bg: '#FDE68A', text: '#78350F' },
      { id: 'fox', emoji: '🦊', label: 'План X', bg: '#FDBA74', text: '#7C2D12' },
      { id: 'frog', emoji: '🐸', label: 'Чилю', bg: '#BBF7D0', text: '#14532D' },
      { id: 'uni', emoji: '🦄', label: 'Магия', bg: '#E9D5FF', text: '#581C87' },
      { id: 'boba', emoji: '🧋', label: 'Бабл-ти', bg: '#FED7AA', text: '#7C2D12' },
      { id: 'pizza', emoji: '🍕', label: 'Пицца!', bg: '#FEF9C3', text: '#854D0E' },
      { id: 'rainbow', emoji: '🌈', label: 'Вайб', bg: '#BAE6FD', text: '#0C4A6E' },
    ],
  },
  {
    id: 'gamer',
    label: 'IT',
    items: [
      { id: 'gg', emoji: '🎮', label: 'GG WP', bg: '#6366F1', text: '#FFFFFF' },
      { id: 'code', emoji: '💻', label: 'Кодим', bg: '#0EA5E9', text: '#FFFFFF' },
      { id: 'rocket', emoji: '🚀', label: 'Взлёт', bg: '#1D4ED8', text: '#FFFFFF' },
      { id: 'boost', emoji: '⚡', label: 'Буст', bg: '#FACC15', text: '#0F172A' },
      { id: 'win', emoji: '🏆', label: 'Победа', bg: '#F59E0B', text: '#0F172A' },
      { id: 'star', emoji: '⭐', label: 'Легенда', bg: '#FEF08A', text: '#713F12' },
      { id: 'target', emoji: '🎯', label: 'В точку', bg: '#EF4444', text: '#FFFFFF' },
      { id: 'pixel', emoji: '👾', label: 'Пиксель', bg: '#7C3AED', text: '#FFFFFF' },
    ],
  },
];

const STICKER_PIN_COLORS = ['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#EC4899'];
const STICKER_NOTES_BG = ['#FEF9C3', '#E0F2FE', '#FCE7F3', '#DCFCE7', '#EDE9FE'];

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
  const [expanded, setExpanded] = useState(false);
  const [chalkColor, setChalkColor] = useState(CHALK_COLORS[0].id);
  const [thickBrush, setThickBrush] = useState(false);
  const [eraserMode, setEraserMode] = useState(false);
  const [activePack, setActivePack] = useState<StickerPackId>('mood');
  const [noteInput, setNoteInput] = useState('');
  const [placedStickers, setPlacedStickers] = useState<PlacedSticker[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const [dragSticker, setDragSticker] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const getBoardPos = (clientX: number, clientY: number) => {
    const cvs = canvasRef.current;
    if (!cvs) return { x: 0, y: 0 };
    const rect = cvs.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (cvs.width / rect.width),
      y: (clientY - rect.top) * (cvs.height / rect.height),
    };
  };

  const handleDrawStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const cvs = canvasRef.current;
    if (!cvs) return;
    cvs.setPointerCapture(e.pointerId);
    const pt = getBoardPos(e.clientX, e.clientY);
    drawingRef.current = { active: true, lastX: pt.x, lastY: pt.y };
    const ctx = cvs.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.globalCompositeOperation = eraserMode ? 'destination-out' : 'source-over';
      ctx.fillStyle = chalkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, eraserMode ? 14 : thickBrush ? 4.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const handleDrawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active) return;
    e.stopPropagation();
    const cvs = canvasRef.current;
    const ctx = cvs?.getContext('2d');
    if (!cvs || !ctx) return;
    const pt = getBoardPos(e.clientX, e.clientY);
    ctx.save();
    ctx.globalCompositeOperation = eraserMode ? 'destination-out' : 'source-over';
    ctx.strokeStyle = chalkColor;
    ctx.lineWidth = eraserMode ? 28 : thickBrush ? 8.2 : 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (!eraserMode) {
      ctx.globalAlpha = 0.9;
      ctx.shadowColor = chalkColor;
      ctx.shadowBlur = 1.8;
    }
    ctx.beginPath();
    ctx.moveTo(drawingRef.current.lastX, drawingRef.current.lastY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
    drawingRef.current.lastX = pt.x;
    drawingRef.current.lastY = pt.y;
  };

  const handleDrawEnd = () => {
    drawingRef.current.active = false;
  };

  const clearChalk = () => {
    const cvs = canvasRef.current;
    const ctx = cvs?.getContext('2d');
    if (cvs && ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
  };

  const addSticker = (def: StickerDef) => {
    const idx = placedStickers.length;
    const maxW = expanded ? 305 : 225;
    const maxH = expanded ? 220 : 160;
    const x = 14 + ((idx * 63) % maxW);
    const y = 16 + ((idx * 41) % maxH);
    const tilt = (idx % 2 === 0 ? -1 : 1) * (2 + (idx % 5));
    setPlacedStickers((prev) => [
      ...prev.slice(-19),
      {
        id: `st_${Date.now()}_${idx}`,
        emoji: def.emoji,
        label: def.label,
        x,
        y,
        tilt,
        bg: def.bg,
        text: def.text,
        pinColor: STICKER_PIN_COLORS[idx % STICKER_PIN_COLORS.length],
      },
    ]);
  };

  const addCustomNote = () => {
    const text = noteInput.trim();
    if (!text) return;
    const idx = placedStickers.length;
    const bg = STICKER_NOTES_BG[idx % STICKER_NOTES_BG.length];
    const maxW = expanded ? 280 : 200;
    const maxH = expanded ? 210 : 150;
    setPlacedStickers((prev) => [
      ...prev.slice(-19),
      {
        id: `note_${Date.now()}_${idx}`,
        emoji: '📌',
        label: text.slice(0, 26),
        x: 18 + ((idx * 57) % maxW),
        y: 18 + ((idx * 38) % maxH),
        tilt: (idx % 2 === 0 ? -1 : 1) * (1.5 + (idx % 3)),
        bg,
        text: '#0F172A',
        pinColor: STICKER_PIN_COLORS[idx % STICKER_PIN_COLORS.length],
        isNote: true,
      },
    ]);
    setNoteInput('');
  };

  const removeSticker = (id: string) => {
    setPlacedStickers((prev) => prev.filter((s) => s.id !== id));
  };

  const handleStickerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragSticker) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(4, Math.min(rect.width - 68, e.clientX - rect.left - dragSticker.offsetX));
    const ny = Math.max(4, Math.min(rect.height - 42, e.clientY - rect.top - dragSticker.offsetY));
    setPlacedStickers((prev) =>
      prev.map((s) => (s.id === dragSticker.id ? { ...s, x: nx, y: ny } : s)),
    );
  };

  const frameCls =
    windowStyle === 'neon'
      ? 'bg-[#081222]/90 border-2 border-cyan-400/50 text-white shadow-[0_16px_42px_rgba(6,182,212,0.28)] backdrop-blur-xl'
      : windowStyle === 'classic'
      ? 'bg-[#5D4037] border-4 border-[#3E2723] text-amber-50 shadow-2xl'
      : 'bg-[#2C3E35]/90 border-[3px] border-[#C7A17A]/85 text-white backdrop-blur-xl shadow-2xl';

  const currentPack = STICKER_PACKS.find((p) => p.id === activePack) ?? STICKER_PACKS[0];

  return (
    <div
      data-drop-zone="board"
      data-interactive-prop="board"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-4 top-10 z-20 rounded-2xl overflow-hidden transition-all duration-200 ${
        expanded ? 'w-[432px]' : 'w-[344px]'
      } ${isDropHover ? 'scale-[1.02] ring-2 ring-amber-300' : ''} ${frameCls}`}
      style={{ cursor: 'default' }}
    >
      {/* Header */}
      <div className="px-3.5 py-2 flex items-center justify-between gap-2 bg-black/22 border-b border-white/10">
        <div className="flex items-center gap-1.5 text-[12px] font-bold">
          <Pin className="w-3.5 h-3.5 text-amber-300" />
          <span>Доска и стикеры</span>
          {placedStickers.length > 0 && (
            <span className="ml-1 text-[10px] font-semibold text-amber-200/90 tabular-nums">
              {placedStickers.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="p-1 rounded-md hover:bg-white/15"
              title={expanded ? 'Обычный размер' : 'Увеличить доску'}
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1 rounded-md hover:bg-white/15"
            title={collapsed ? 'Развернуть доску' : 'Свернуть доску'}
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2.5">
          {/* Chalk toolbar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {CHALK_COLORS.map((c) => {
                const active = !eraserMode && chalkColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => {
                      setEraserMode(false);
                      setChalkColor(c.id);
                    }}
                    className={`w-4.5 h-4.5 rounded-full transition-transform ${
                      active ? 'scale-125 ring-2 ring-white' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.id }}
                  />
                );
              })}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setEraserMode(false);
                  setThickBrush((b) => !b);
                }}
                title={thickBrush ? 'Толстый мел' : 'Тонкий мел'}
                className={`px-1.5 py-1 rounded-lg flex items-center justify-center transition-colors ${
                  !eraserMode && thickBrush ? 'bg-white/28' : 'bg-white/12 hover:bg-white/22'
                }`}
              >
                <span
                  className="rounded-full bg-white block"
                  style={{ width: thickBrush ? 10 : 5, height: thickBrush ? 10 : 5 }}
                />
              </button>
              <button
                type="button"
                onClick={() => setEraserMode((v) => !v)}
                title="Ластик (стирать мел)"
                className={`p-1 rounded-lg transition-colors ${
                  eraserMode ? 'bg-amber-400 text-slate-950' : 'bg-white/12 hover:bg-white/22'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={clearChalk}
                title="Очистить рисунки мелом"
                className="p-1 rounded-lg bg-white/12 hover:bg-white/22"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Spacious drawing surface */}
          <div
            className={`relative rounded-xl overflow-hidden border border-white/18 select-none transition-all duration-200 ${
              expanded ? 'h-[304px]' : 'h-[234px]'
            }`}
            style={{
              background:
                windowStyle === 'neon'
                  ? 'radial-gradient(circle at 30% 25%, rgba(34,211,238,0.14), rgba(8,15,30,0.96))'
                  : 'radial-gradient(circle at 35% 30%, #2E4A3D 0%, #1D3329 70%, #162720 100%)',
              boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.32)',
            }}
            onPointerMove={handleStickerPointerMove}
            onPointerUp={() => setDragSticker(null)}
            onPointerLeave={() => setDragSticker(null)}
          >
            {/* Internal high-res bitmap so toggling expanded never clears drawings */}
            <canvas
              ref={canvasRef}
              width={420}
              height={304}
              onPointerDown={handleDrawStart}
              onPointerMove={handleDrawMove}
              onPointerUp={handleDrawEnd}
              onPointerCancel={handleDrawEnd}
              className="w-full h-full touch-none block"
              style={{ cursor: eraserMode ? 'cell' : 'crosshair' }}
            />

            {placedStickers.length === 0 && (
              <span className="pointer-events-none absolute bottom-2 left-3 right-3 text-center text-[10.5px] text-white/45">
                Рисуй мелом или крепи стикеры и заметки ниже
              </span>
            )}

            {placedStickers.map((st) => (
              <div
                key={st.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const parent = e.currentTarget.parentElement?.getBoundingClientRect();
                  if (!parent) return;
                  setDragSticker({
                    id: st.id,
                    offsetX: e.clientX - parent.left - st.x,
                    offsetY: e.clientY - parent.top - st.y,
                  });
                }}
                className={`group absolute select-none transition-shadow hover:z-20 hover:shadow-xl ${
                  st.isNote
                    ? 'px-2.5 py-2 pt-3 rounded-md max-w-[140px] shadow-[0_6px_14px_rgba(0,0,0,0.32)]'
                    : 'px-2 py-1.5 rounded-xl border-2 border-white shadow-[0_5px_14px_rgba(0,0,0,0.38)] flex items-center gap-1.5'
                }`}
                style={{
                  left: `${st.x}px`,
                  top: `${st.y}px`,
                  backgroundColor: st.bg,
                  color: st.text,
                  transform: `rotate(${st.tilt}deg)`,
                  cursor: 'grab',
                }}
                title={`${st.label} (перетащите или нажмите ×)`}
              >
                {st.isNote && (
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/25 absolute -top-1 left-1/2 -translate-x-1/2 shadow-sm"
                    style={{ backgroundColor: st.pinColor }}
                  />
                )}
                {!st.isNote && <span className="text-[17px] leading-none drop-shadow-sm">{st.emoji}</span>}
                <span
                  className={`${
                    st.isNote ? 'text-[10.5px] font-semibold leading-snug break-words block pr-2' : 'text-[10.5px] font-extrabold leading-none tracking-tight whitespace-nowrap'
                  }`}
                >
                  {st.label}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSticker(st.id);
                  }}
                  className={`opacity-0 group-hover:opacity-100 rounded-full p-0.5 transition-opacity ${
                    st.isNote
                      ? 'absolute top-0.5 right-0.5 text-slate-600 hover:bg-black/10'
                      : 'bg-black/20 hover:bg-black/35 text-current -mr-0.5'
                  }`}
                  aria-label="Убрать стикер"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Sticker Pack Tabs + Die-cut Sticker Picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {STICKER_PACKS.map((pk) => {
                  const active = activePack === pk.id;
                  return (
                    <button
                      key={pk.id}
                      type="button"
                      onClick={() => setActivePack(pk.id)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                        active ? 'bg-amber-300 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white/85'
                      }`}
                    >
                      {pk.label}
                    </button>
                  );
                })}
              </div>
              {placedStickers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPlacedStickers([])}
                  className="text-[9.5px] text-white/60 hover:text-white underline-offset-2 hover:underline"
                >
                  Снять все
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {currentPack.items.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => addSticker(st)}
                  className="px-1 py-1.5 rounded-xl bg-white/10 hover:bg-white/22 border border-white/10 flex flex-col items-center gap-0.5 leading-tight transition-transform hover:-translate-y-0.5 active:scale-95"
                  title={`Приклеить стикер «${st.label}»`}
                >
                  <span className="text-[16px] leading-none">{st.emoji}</span>
                  <span className="text-[9px] font-semibold text-white/90 truncate max-w-full">
                    {st.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Quick custom sticky note input */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value.slice(0, 26))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomNote();
                  }
                }}
                placeholder="Свой стикер-заметка…"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/28 border border-white/15 text-[11px] text-white placeholder:text-white/45 outline-none focus:border-amber-300/70"
              />
              <button
                type="button"
                onClick={addCustomNote}
                disabled={!noteInput.trim()}
                title="Прикрепить заметку"
                className="px-2 py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 disabled:opacity-40 text-slate-950 flex items-center justify-center transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Pinned Desktop Shortcuts Shelf */}
          {items.length > 0 && (
            <div className="pt-2 border-t border-white/15 space-y-1.5">
              <div className="text-[10px] text-white/75 font-medium">
                Закреплённые ярлыки ({items.length}):
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto pt-1">
                {items.map((it, idx) => {
                  const pinColor = STICKER_PIN_COLORS[idx % STICKER_PIN_COLORS.length];
                  const noteBg = STICKER_NOTES_BG[idx % STICKER_NOTES_BG.length];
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
                        <OfficialDesktopIcon kind={it.kind} name={it.name} target={it.target} size={20} locked={!it.allowed} />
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
    </div>
  );
}
