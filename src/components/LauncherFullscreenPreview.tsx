import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  BatteryCharging,
  ChevronRight,
  Lock,
  Palette,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import type { LauncherConfig, LauncherTheme } from '../types';
import {
  LAUNCHER_ACCENTS,
  LAUNCHER_AMBIENT_EFFECTS,
  LAUNCHER_CARD_LAYOUTS,
  LAUNCHER_CURSORS,
  LAUNCHER_STYLE_PRESETS,
  LAUNCHER_WALLPAPERS,
  LAUNCHER_WINDOW_STYLES,
  getAccentDef,
  getCursorDef,
  getWallpaperCssStyle,
  getWallpaperDef,
  playSoftLauncherClick,
  resolveLauncherTheme,
} from '../lib/launcherThemes';
import { AnimatedDesktopCursor, CursorGlyph } from './AnimatedCursorOverlay';
import { DesktopAmbientOverlay } from './DesktopAmbientOverlay';
import {
  StickerBoardZone,
  getWindowStylePanelClass,
  type PlayfulDesktopItem,
} from './PlayfulDesktopFeatures';
import {
  OfficialDesktopIcon,
  WindowsFolderIcon,
  WindowsStartIcon,
} from './OfficialDesktopIcon';

interface LauncherFullscreenPreviewProps {
  open: boolean;
  onClose: () => void;
  config: LauncherConfig;
  laptopName: string;
  onChangeTheme: (next: LauncherTheme) => void;
}

type DesktopItem = PlayfulDesktopItem;

interface IconPlacement {
  zone: 'grid' | 'free' | 'board';
  x?: number;
  y?: number;
}

export function LauncherFullscreenPreview({
  open,
  onClose,
  config,
  laptopName,
  onChangeTheme,
}: LauncherFullscreenPreviewProps) {
  const theme = useMemo(() => resolveLauncherTheme(config.theme), [config.theme]);
  const wp = getWallpaperDef(theme.wallpaper);
  const accent = getAccentDef(theme.accent);
  const cursor = getCursorDef(theme.cursorStyle);

  const [now, setNow] = useState(() => new Date());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [hoveringUi, setHoveringUi] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const desktopSurfaceRef = useRef<HTMLDivElement | null>(null);

  const [pinModal, setPinModal] = useState<{
    heading: string;
    mode: 'item' | 'mentor';
    itemName?: string;
  } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [exitModalOpen, setExitModalOpen] = useState(false);

  const [layoutMap, setLayoutMap] = useState<Record<string, IconPlacement>>({});

  const [dragState, setDragState] = useState<{
    item: DesktopItem;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
    hoverZone: 'board' | null;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 23 + 9) % 94}%`,
        top: `${(idx * 37 + 12) % 86}%`,
        size: 3 + (idx % 3) * 2,
        opacity: 0.14 + (idx % 3) * 0.08,
        delay: `${(idx * 0.4) % 4}s`,
        duration: `${4.5 + (idx % 4) * 1.3}s`,
      })),
    [],
  );

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setInterval(() => setNow(new Date()), 10000);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'M' || e.key === 'm' || e.key === 'Ь' || e.key === 'ь')) {
        e.preventDefault();
        setCtxMenu(null);
        setPinInput('');
        setPinError('');
        setPinModal({ heading: 'Режим наставника', mode: 'mentor' });
        return;
      }
      if (e.key === 'Escape') {
        if (ctxMenu) {
          setCtxMenu(null);
        } else if (pinModal) {
          setPinModal(null);
          setPinInput('');
          setPinError('');
        } else if (exitModalOpen) {
          setExitModalOpen(false);
        } else if (styleOpen) {
          setStyleOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, ctxMenu, pinModal, exitModalOpen, styleOpen]);

  // Pointer drag tracking for playful icon placement (desktop / chalkboard sticker board)
  useEffect(() => {
    if (!dragState) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const active = dragState.active || Math.hypot(dx, dy) > 6;
      let hoverZone: 'board' | null = null;
      if (active) {
        const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const zone = el?.closest?.('[data-drop-zone]')?.getAttribute('data-drop-zone');
        if (zone === 'board') hoverZone = 'board';
      }
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              x: e.clientX,
              y: e.clientY,
              active,
              hoverZone,
            }
          : null,
      );
    };
    const onUp = (e: PointerEvent) => {
      if (dragState.active && desktopSurfaceRef.current) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
        const rect = desktopSurfaceRef.current.getBoundingClientRect();
        const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const zone = el?.closest?.('[data-drop-zone]')?.getAttribute('data-drop-zone');
        const id = dragState.item.id;
        if (zone === 'board') {
          setLayoutMap((prev) => ({ ...prev, [id]: { zone: 'board' } }));
          setToast(`«${dragState.item.name}» прикреплён на доску стикеров`);
        } else {
          const x = Math.max(8, Math.min(rect.width - 100, e.clientX - rect.left - 44));
          const y = Math.max(8, Math.min(rect.height - 104, e.clientY - rect.top - 40));
          setLayoutMap((prev) => ({ ...prev, [id]: { zone: 'free', x, y } }));
        }
      }
      setDragState(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragState]);

  if (!open) return null;

  const updateTheme = (patch: Partial<LauncherTheme>) => {
    if (theme.soundFx) playSoftLauncherClick();
    onChangeTheme({ ...theme, ...patch });
  };

  const playClick = () => {
    if (theme.soundFx) playSoftLauncherClick();
  };

  const desktopItems: DesktopItem[] = [
    ...config.apps.map((a) => ({
      kind: 'app' as const,
      id: a.id,
      name: a.name,
      target: a.target,
      sub: 'Программа',
      allowed: a.allowed,
    })),
    ...config.folders.map((f) => ({
      kind: 'folder' as const,
      id: f.id,
      name: f.name,
      target: f.path,
      sub: 'Папка',
      allowed: f.allowed,
    })),
    ...config.sites.map((s) => ({
      kind: 'site' as const,
      id: s.id,
      name: s.name,
      target: s.url,
      sub: s.domain,
      allowed: s.allowed,
    })),
  ].filter((it) => config.displayMode !== 'clean' || it.allowed);

  const openItem = (it: DesktopItem) => {
    playClick();
    if (it.allowed) {
      showToast(`Запуск «${it.name}»`);
    } else {
      setPinInput('');
      setPinError('');
      setPinModal({ heading: `Открыть: ${it.name}`, mode: 'item', itemName: it.name });
    }
  };

  const verifyPin = () => {
    const expected = (config.mentorPin || '1234').trim();
    if (pinInput.trim() === expected) {
      const m = pinModal;
      setPinModal(null);
      setPinInput('');
      setPinError('');
      playClick();
      if (m?.mode === 'mentor') {
        setExitModalOpen(true);
      } else if (m?.itemName) {
        showToast(`Открыто наставником: «${m.itemName}»`);
      }
    } else {
      setPinError(`Неверный PIN (для теста: ${expected})`);
      setPinInput('');
    }
  };

  const handleKeyPress = (k: string) => {
    playClick();
    setPinError('');
    if (k === 'C') setPinInput('');
    else if (k === '<') setPinInput((p) => p.slice(0, -1));
    else if (pinInput.length < 12) setPinInput((p) => p + k);
  };

  const handleDesktopContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    playClick();
    const menuW = 240;
    const menuH = 210;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 56);
    setCtxMenu({ x: Math.max(8, x), y: Math.max(8, y) });
  };

  const gridItems = theme.playfulDesktop
    ? desktopItems.filter((it) => !layoutMap[it.id] || layoutMap[it.id].zone === 'grid')
    : desktopItems;
  const freeItems = theme.playfulDesktop
    ? desktopItems.filter((it) => layoutMap[it.id]?.zone === 'free')
    : [];
  const boardItems = theme.playfulDesktop
    ? desktopItems.filter((it) => layoutMap[it.id]?.zone === 'board')
    : [];
  const hasCustomLayout = Object.keys(layoutMap).length > 0;

  const restoreToGrid = (id: string) => {
    playClick();
    setLayoutMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const resetAllLayout = () => {
    playClick();
    setLayoutMap({});
    showToast('Иконки возвращены в обычный ряд');
  };

  const handleEmptyDesktopClick = () => {
    setCtxMenu(null);
    setSelectedId(null);
  };

  const timeStr = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dateTaskbar = now.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const isLarge = theme.cardLayout === 'tiles';
  const iconDim = isLarge ? 56 : 46;
  const tileW = isLarge ? 104 : 88;
  const glassPanelCls = getWindowStylePanelClass(theme.windowStyle, wp.dark);

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex flex-col select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Рабочий стол Windows (предпросмотр лаунчера)"
    >
      {/* Pure Windows 11 Desktop Area — KIBERone wallpaper + official icons */}
      <div
        ref={desktopSurfaceRef}
        data-custom-cursor={
          theme.cursorStyle !== 'default' && !hoveringUi && !pinModal && !exitModalOpen && !ctxMenu
            ? 'on'
            : 'off'
        }
        className="relative flex-1 min-h-0 overflow-hidden"
        style={{
          ...getWallpaperCssStyle(wp),
          cursor: cursor.css,
        }}
        onClick={handleEmptyDesktopClick}
        onContextMenu={handleDesktopContextMenu}
      >
        <AnimatedDesktopCursor
          surfaceRef={desktopSurfaceRef}
          cursorStyle={theme.cursorStyle}
          showTrail={theme.showEffects}
          paused={hoveringUi || Boolean(pinModal || exitModalOpen || ctxMenu)}
        />
        <DesktopAmbientOverlay
          surfaceRef={desktopSurfaceRef}
          effect={theme.ambientEffect}
          soundFx={theme.soundFx}
        />

        {/* Optional subtle ambient dust/stars when ambientEffect is none */}
        {theme.showEffects && theme.ambientEffect === 'none' && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {particles.map((p) => (
              <span
                key={p.id}
                className="absolute rounded-full animate-pulse"
                style={{
                  left: p.left,
                  top: p.top,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: wp.dark ? '#FFFFFF' : wp.particleColor,
                  opacity: p.opacity,
                  animationDelay: p.delay,
                  animationDuration: p.duration,
                }}
              />
            ))}
          </div>
        )}

        {/* Clean desktop — zero top bar */}

        {/* Windows Desktop Shortcut Columns (top-to-bottom from left edge) */}
        <div
          className="relative z-10 h-full p-3 content-start items-start gap-y-1.5 gap-x-1"
          style={{
            display: 'grid',
            gridAutoFlow: 'column',
            gridTemplateRows: `repeat(auto-fill, ${isLarge ? 108 : 94}px)`,
            width: 'max-content',
          }}
        >
          {gridItems.map((it) => {
            const selected = selectedId === it.id;
            return (
              <button
                key={it.id}
                type="button"
                data-desktop-tile="1"
                onPointerDown={(e) => {
                  if (e.button !== 0 || !theme.playfulDesktop) return;
                  setDragState({
                    item: it,
                    startX: e.clientX,
                    startY: e.clientY,
                    x: e.clientX,
                    y: e.clientY,
                    active: false,
                    hoverZone: null,
                  });
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (suppressClickRef.current) return;
                  setCtxMenu(null);
                  setSelectedId(it.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  openItem(it);
                }}
                className="desktop-tile-interactive group flex flex-col items-center justify-start pt-2 pb-1.5 px-1 transition-all focus:outline-none rounded-md"
                style={{
                  width: `${tileW}px`,
                  backgroundColor: selected
                    ? wp.dark
                      ? 'rgba(255,255,255,0.18)'
                      : 'rgba(15,23,42,0.08)'
                    : 'transparent',
                  border: selected
                    ? wp.dark
                      ? '1px solid rgba(255,255,255,0.42)'
                      : '1px solid rgba(15,23,42,0.22)'
                    : '1px solid transparent',
                  cursor: 'inherit',
                  opacity: dragState?.active && dragState.item.id === it.id ? 0.35 : 1,
                }}
                title={`${it.name} (двойной клик — открыть${theme.playfulDesktop ? ', перетащите на доску или любое место' : ''})`}
              >
                <div className="desktop-tile-icon relative flex items-center justify-center mb-1.5">
                  <OfficialDesktopIcon
                    kind={it.kind}
                    name={it.name}
                    target={it.target}
                    size={iconDim}
                    locked={!it.allowed}
                  />
                  {it.allowed ? (
                    <span
                      className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-[3px] bg-white/95 border border-black/15 flex items-center justify-center shadow-sm"
                      aria-hidden="true"
                    >
                      <ArrowUpRight className="w-3 h-3 text-[#0F172A]" strokeWidth={2.5} />
                    </span>
                  ) : (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-[#0F172A]/85 border border-white/45 flex items-center justify-center shadow-sm"
                      title="Нужен пароль"
                    >
                      <Lock className="w-2.5 h-2.5 text-white" />
                    </span>
                  )}
                </div>
                <span
                  className={`text-[11.5px] font-medium leading-[1.28] text-center line-clamp-2 break-words w-full px-0.5 ${
                    wp.dark ? 'text-white' : 'text-[#0F172A]'
                  }`}
                  style={{
                    textShadow: wp.dark
                      ? '0 1px 3px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.55)'
                      : '0 1px 2px rgba(255,255,255,0.95), 0 0 8px rgba(255,255,255,0.9)',
                  }}
                >
                  {it.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Freely placed icons dragged anywhere on the desktop */}
        {freeItems.map((it) => {
          const pos = layoutMap[it.id];
          const selected = selectedId === it.id;
          return (
            <button
              key={it.id}
              type="button"
              data-desktop-tile="1"
              onPointerDown={(e) => {
                if (e.button !== 0 || !theme.playfulDesktop) return;
                setDragState({
                  item: it,
                  startX: e.clientX,
                  startY: e.clientY,
                  x: e.clientX,
                  y: e.clientY,
                  active: false,
                  hoverZone: null,
                });
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (suppressClickRef.current) return;
                setCtxMenu(null);
                setSelectedId(it.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                openItem(it);
              }}
              className="desktop-tile-interactive absolute z-10 flex flex-col items-center justify-start pt-2 pb-1.5 px-1 rounded-md transition-colors focus:outline-none"
              style={{
                left: `${pos?.x ?? 260}px`,
                top: `${pos?.y ?? 120}px`,
                width: `${tileW}px`,
                backgroundColor: selected
                  ? wp.dark
                    ? 'rgba(255,255,255,0.18)'
                    : 'rgba(15,23,42,0.08)'
                  : 'transparent',
                border: selected
                  ? wp.dark
                    ? '1px solid rgba(255,255,255,0.42)'
                    : '1px solid rgba(15,23,42,0.22)'
                  : '1px solid transparent',
                cursor: 'inherit',
                opacity: dragState?.active && dragState.item.id === it.id ? 0.35 : 1,
              }}
            >
              <div className="desktop-tile-icon relative flex items-center justify-center mb-1.5">
                <OfficialDesktopIcon kind={it.kind} name={it.name} target={it.target} size={iconDim} locked={!it.allowed} />
                {it.allowed ? (
                  <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-[3px] bg-white/95 border border-black/15 flex items-center justify-center shadow-sm">
                    <ArrowUpRight className="w-3 h-3 text-[#0F172A]" strokeWidth={2.5} />
                  </span>
                ) : (
                  <span className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-[#0F172A]/85 border border-white/45 flex items-center justify-center shadow-sm">
                    <Lock className="w-2.5 h-2.5 text-white" />
                  </span>
                )}
              </div>
              <span
                className={`text-[11.5px] font-medium leading-[1.28] text-center line-clamp-2 break-words w-full px-0.5 ${
                  wp.dark ? 'text-white' : 'text-[#0F172A]'
                }`}
                style={{
                  textShadow: wp.dark
                    ? '0 1px 3px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.55)'
                    : '0 1px 2px rgba(255,255,255,0.95), 0 0 8px rgba(255,255,255,0.9)',
                }}
              >
                {it.name}
              </span>
            </button>
          );
        })}

        {/* Floating drag ghost */}
        {dragState?.active && (
          <div
            className="pointer-events-none fixed z-50 flex flex-col items-center opacity-85"
            style={{ left: `${dragState.x - 36}px`, top: `${dragState.y - 36}px`, width: `${tileW}px` }}
          >
            <OfficialDesktopIcon
              kind={dragState.item.kind}
              name={dragState.item.name}
              target={dragState.item.target}
              size={iconDim}
              locked={!dragState.item.allowed}
            />
          </div>
        )}

        {/* Chalkboard & Mood Sticker Widget when playfulDesktop enabled */}
        {theme.playfulDesktop && !styleOpen && (
          <StickerBoardZone
            items={boardItems}
            isDropHover={Boolean(dragState?.active && dragState.hoverZone === 'board')}
            windowStyle={theme.windowStyle}
            darkWallpaper={wp.dark}
            onUnpinItem={restoreToGrid}
            onOpenItem={openItem}
            onHoverChange={setHoveringUi}
          />
        )}

        {/* Discreet preview-only close chip (almost invisible until hovered) */}
        <button
          type="button"
          onMouseEnter={() => setHoveringUi(true)}
          onMouseLeave={() => setHoveringUi(false)}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          title="Закрыть предпросмотр (Esc)"
          className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/30 hover:bg-black/60 text-white/75 hover:text-white text-[11px] opacity-30 hover:opacity-100 transition-opacity backdrop-blur-sm"
          style={{ cursor: 'pointer' }}
        >
          <X className="w-3 h-3" />
          Esc
        </button>

        {/* Ephemeral Windows-style notification toast */}
        {toast && (
          <div className={`absolute bottom-16 right-4 z-30 px-4 py-2.5 rounded-xl text-xs ${glassPanelCls}`}>
            {toast}
          </div>
        )}

        {/* Authentic Windows 11 Right-Click Context Menu */}
        {ctxMenu && (
          <div
            onMouseEnter={() => setHoveringUi(true)}
            onMouseLeave={() => setHoveringUi(false)}
            className="fixed z-30 w-60 rounded-xl bg-[#242934]/95 border border-white/15 shadow-2xl p-1.5 text-[12.5px] text-white backdrop-blur-xl"
            style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px`, cursor: 'default' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                updateTheme({ cardLayout: isLarge ? 'cards' : 'tiles' });
                setCtxMenu(null);
              }}
              className="w-full px-3 py-2 rounded-lg hover:bg-white/10 flex items-center justify-between text-left"
            >
              <span>Вид: {isLarge ? 'Крупные значки' : 'Обычные значки'}</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                setCtxMenu(null);
                showToast('Рабочий стол обновлён');
              }}
              className="w-full px-3 py-2 rounded-lg hover:bg-white/10 flex items-center gap-2.5 text-left"
            >
              <RefreshCw className="w-3.5 h-3.5 opacity-80" />
              <span>Обновить</span>
            </button>

            {theme.playfulDesktop && hasCustomLayout && (
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  resetAllLayout();
                }}
                className="w-full px-3 py-2 rounded-lg hover:bg-white/10 flex items-center gap-2.5 text-left"
              >
                <Sparkles className="w-3.5 h-3.5 opacity-80" />
                <span>Вернуть иконки в ряд</span>
              </button>
            )}

            {(config.allowStudentCustomization ?? true) && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setCtxMenu(null);
                  setStyleOpen(true);
                }}
                className="w-full px-3 py-2 rounded-lg hover:bg-white/10 flex items-center gap-2.5 text-left"
              >
                <Palette className="w-3.5 h-3.5 opacity-80" />
                <span>Персонализация</span>
              </button>
            )}

            <div className="my-1 border-t border-white/10" />
            <button
              type="button"
              onClick={() => {
                playClick();
                setCtxMenu(null);
                setPinInput('');
                setPinError('');
                setPinModal({ heading: 'Режим наставника', mode: 'mentor' });
              }}
              className="w-full px-3 py-2 rounded-lg hover:bg-white/10 flex items-center gap-2.5 text-left text-white/85"
            >
              <Shield className="w-3.5 h-3.5 opacity-80" />
              <span>Параметры наставника</span>
            </button>
          </div>
        )}

        {/* Windows-style Personalization Drawer (opened via Right-Click -> Персонализация) */}
        {styleOpen && (
          <aside
            onMouseEnter={() => setHoveringUi(true)}
            onMouseLeave={() => setHoveringUi(false)}
            className={`absolute top-3 right-3 bottom-3 z-30 w-[348px] rounded-2xl overflow-y-auto p-4 space-y-4 shadow-2xl ${
              theme.windowStyle === 'neon'
                ? 'bg-[#091122]/94 border border-cyan-400/45 text-white backdrop-blur-xl'
                : theme.windowStyle === 'classic'
                ? 'bg-[#1E2430] border border-white/15 text-white'
                : 'bg-[#1E2430]/88 border border-white/20 text-white backdrop-blur-2xl'
            }`}
            style={{ cursor: 'default' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4" style={{ color: accent.primary }} />
                <h4 className="text-sm font-bold">Персонализация</h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHoveringUi(false);
                  setStyleOpen(false);
                }}
                className="p-1 rounded-lg hover:bg-white/10 text-white/75"
                aria-label="Закрыть персонализацию"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-white/65 leading-relaxed">
              Меняет только этот рабочий стол — системные обои, курсор и настройки Windows не затрагиваются.
            </p>

            {/* Quick Style Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-white/90">Готовые стили в 1 клик</div>
              <div className="grid grid-cols-2 gap-1.5">
                {LAUNCHER_STYLE_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => updateTheme(pr.patch)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-white/12 bg-white/6 hover:bg-white/12 text-left transition-colors flex items-center gap-2"
                  >
                    <CursorGlyph styleId={pr.patch.cursorStyle || 'default'} size={18} />
                    <span className="truncate">{pr.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Wallpaper */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-white/90">Фон рабочего стола</div>
              <div className="grid grid-cols-2 gap-2">
                {LAUNCHER_WALLPAPERS.filter((w) => w.imageUrl).map((w) => {
                  const active = theme.wallpaper === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => updateTheme({ wallpaper: w.id })}
                      className="rounded-lg p-1 border text-left transition-all"
                      style={{
                        borderColor: active ? accent.primary : 'rgba(255,255,255,0.14)',
                        backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'transparent',
                      }}
                    >
                      <div className="h-12 rounded-md mb-1 overflow-hidden" style={getWallpaperCssStyle(w)}>
                        {w.imageUrl && (
                          <img
                            src={w.imageUrl}
                            alt={w.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <span className="block text-[10.5px] truncate px-0.5">{w.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Animated Cursors */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-white/90">Анимированный курсор</span>
                <span className="text-[10px] text-white/55">со следом</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {LAUNCHER_CURSORS.map((c) => {
                  const active = theme.cursorStyle === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => updateTheme({ cursorStyle: c.id })}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-medium border flex items-center gap-2 text-left transition-colors"
                      style={{
                        backgroundColor: active ? accent.primary : 'rgba(255,255,255,0.06)',
                        borderColor: active ? accent.primary : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      <span className="w-8 h-8 rounded-md bg-black/25 flex items-center justify-center shrink-0">
                        <CursorGlyph styleId={c.id} size={24} animate={active} />
                      </span>
                      <span className="truncate">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-white/90">Акцентный цвет</div>
              <div className="flex flex-wrap gap-2">
                {LAUNCHER_ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => updateTheme({ accent: a.id })}
                    title={a.label}
                    className="w-7 h-7 rounded-full border-2 transition-transform hover:scale-110"
                    style={{
                      backgroundColor: a.primary,
                      borderColor: theme.accent === a.id ? '#FFFFFF' : 'transparent',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Ambient Overlays (Bubbles / Snow / etc.) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-white/90">Эффект поверх экрана</div>
              <div className="grid grid-cols-3 gap-1.5">
                {LAUNCHER_AMBIENT_EFFECTS.map((ef) => {
                  const active = theme.ambientEffect === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => updateTheme({ ambientEffect: ef.id })}
                      title={ef.hint}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-medium border truncate"
                      style={{
                        backgroundColor: active ? accent.primary : 'rgba(255,255,255,0.06)',
                        borderColor: active ? accent.primary : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      {ef.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Window Style */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-white/90">Стиль окон и виджетов</div>
              <div className="grid grid-cols-3 gap-1.5">
                {LAUNCHER_WINDOW_STYLES.map((ws) => {
                  const active = theme.windowStyle === ws.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => updateTheme({ windowStyle: ws.id })}
                      className="px-2 py-1.5 rounded-lg text-[10.5px] font-medium border truncate"
                      style={{
                        backgroundColor: active ? accent.primary : 'rgba(255,255,255,0.06)',
                        borderColor: active ? accent.primary : 'rgba(255,255,255,0.12)',
                      }}
                    >
                      {ws.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Size */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-white/90">Размер значков</div>
              <div className="grid grid-cols-2 gap-1.5">
                {LAUNCHER_CARD_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => updateTheme({ cardLayout: l.id })}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border"
                    style={{
                      backgroundColor: theme.cardLayout === l.id ? accent.primary : 'rgba(255,255,255,0.06)',
                      borderColor: theme.cardLayout === l.id ? accent.primary : 'rgba(255,255,255,0.12)',
                    }}
                  >
                    {l.id === 'tiles' ? 'Крупные' : 'Обычные'}
                  </button>
                ))}
              </div>
            </div>

            {/* Extras */}
            <div className="space-y-2 pt-2 border-t border-white/10 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>След, ореол и штампы курсора</span>
                <input
                  type="checkbox"
                  checked={theme.showEffects}
                  onChange={(e) => updateTheme({ showEffects: e.target.checked })}
                  className="accent-[#2563EB]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Доска мелом, стикеры и перетаскивание</span>
                <input
                  type="checkbox"
                  checked={theme.playfulDesktop}
                  onChange={(e) => updateTheme({ playfulDesktop: e.target.checked })}
                  className="accent-[#2563EB]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Мягкий звук клика и пузырей</span>
                <input
                  type="checkbox"
                  checked={theme.soundFx}
                  onChange={(e) => updateTheme({ soundFx: e.target.checked })}
                  className="accent-[#2563EB]"
                />
              </label>
            </div>
            <div className="text-[10px] text-white/45 pt-1">
              Подсказка наставнику: ПКМ → «Параметры наставника» или Ctrl+Shift+M ({laptopName}).
            </div>
          </aside>
        )}

        {/* Interactive PIN Modal */}
        {pinModal && (
          <div
            className="absolute inset-0 z-40 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
            style={{ cursor: 'default' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-[330px] bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl p-5 space-y-3 text-[#0F172A]">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: accent.soft, color: accent.primary }}
                >
                  <Lock className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{pinModal.heading}</div>
                  <div className="text-[11px] text-[#64748B]">Введите PIN-код</div>
                </div>
              </div>
              <input
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setPinError('');
                  setPinInput(e.target.value.slice(0, 12));
                }}
                onKeyDown={(e) => e.key === 'Enter' && verifyPin()}
                autoFocus
                className="w-full py-2 text-center text-xl tracking-widest bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl outline-none"
              />
              {pinError && <div className="text-[11px] text-[#DC2626] text-center">{pinError}</div>}
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '<'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKeyPress(k)}
                    className={`h-11 rounded-xl border text-sm font-semibold transition-colors ${
                      k === 'C' || k === '<'
                        ? 'bg-[#F1F5F9] border-[#E2E8F0] hover:bg-[#E2E8F0]'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    {k === '<' ? '⌫' : k}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPinModal(null);
                    setPinInput('');
                    setPinError('');
                  }}
                  className="py-2 rounded-xl bg-[#F1F5F9] text-xs font-semibold text-[#334155]"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={verifyPin}
                  className="py-2 rounded-xl text-xs font-semibold text-white"
                  style={{ backgroundColor: accent.primary }}
                >
                  Открыть
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mentor Exit Dialog */}
        {exitModalOpen && (
          <div
            className="absolute inset-0 z-40 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
            style={{ cursor: 'default' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-[380px] bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl p-6 space-y-3 text-[#0F172A]">
              <h4 className="text-base font-bold">Выход в режим наставника</h4>
              <p className="text-xs text-[#64748B]">
                Выберите, нужно ли сразу снять белый список сайтов во всех браузерах.
              </p>
              <button
                type="button"
                onClick={() => {
                  setExitModalOpen(false);
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl bg-[#16A34A] text-white text-xs font-semibold"
              >
                Выйти и снять блокировку сайтов
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitModalOpen(false);
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl bg-[#F1F5F9] text-[#0F172A] text-xs font-semibold"
              >
                Только закрыть рабочий стол
              </button>
              <button
                type="button"
                onClick={() => setExitModalOpen(false)}
                className="w-full py-2 text-xs text-[#64748B]"
              >
                Остаться
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Authentic Windows 11 Taskbar — completely ordinary, zero launcher branding */}
      <footer
        className="h-12 shrink-0 px-3 flex items-center justify-between border-t"
        style={{
          backgroundColor: 'rgba(20, 26, 38, 0.88)',
          borderColor: 'rgba(255,255,255,0.08)',
          color: '#F1F5F9',
          backdropFilter: 'blur(24px)',
          cursor: 'default',
        }}
      >
        <div className="w-36 hidden md:flex items-center gap-2 text-[11px] opacity-85">
          <span>🌤</span>
          <span>21°C</span>
        </div>

        <div className="flex items-center justify-center gap-1.5 mx-auto">
          <span
            title="Пуск"
            className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center"
          >
            <WindowsStartIcon size={18} />
          </span>
          <span className="hidden sm:flex items-center gap-2 px-3 h-8 rounded-full bg-white/10 border border-white/10 text-[11px] opacity-85 w-44">
            <Search className="w-3.5 h-3.5 opacity-80" />
            Поиск
          </span>
          <span title="Проводник" className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center">
            <WindowsFolderIcon size={20} />
          </span>
          <span title="Google Chrome" className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center">
            <OfficialDesktopIcon kind="app" name="Google Chrome" size={20} />
          </span>
        </div>

        <div className="w-44 flex items-center justify-end gap-2.5 text-[11px] pr-1">
          <span className="font-medium opacity-90 hidden sm:inline">РУС</span>
          <Wifi className="w-3.5 h-3.5 opacity-90" />
          <Volume2 className="w-3.5 h-3.5 opacity-90" />
          <BatteryCharging className="w-4 h-4 opacity-90" />
          <div className="text-right leading-tight tabular-nums">
            <div className="font-medium text-[11px]">{timeStr}</div>
            <div className="text-[10px] opacity-80">{dateTaskbar}</div>
          </div>
        </div>
      </footer>
    </div>,
    document.body,
  );
}
