import type { CSSProperties } from 'react';
import {
  DEFAULT_LAUNCHER_THEME,
  type LauncherAccentId,
  type LauncherAmbientEffect,
  type LauncherAvatarId,
  type LauncherButtonStyle,
  type LauncherCardLayout,
  type LauncherCursorStyle,
  type LauncherIconStyle,
  type LauncherTheme,
  type LauncherWallpaperId,
  type LauncherWindowStyle,
} from '../types';
import kiberBearGamingImg from '../assets/images/kiber_bear_gaming_1798634226840.jpg';
import kiberBearRobotImg from '../assets/images/kiber_bear_robot_1798634227039.jpg';

const BEAR_POUF_WP_URL = './assets/aistudio/Character_holding_laptop_on_pouf_40fbede0_2K_1131a563.jpg';
const BEAR_DESK_WP_URL = './assets/aistudio/_________3D_____________________56def91d_2K_609523dd.jpg';

export interface WallpaperDef {
  id: LauncherWallpaperId;
  label: string;
  dark: boolean;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  headerBg: string;
  headerBorder: string;
  cardBg: string;
  cardLockedBg: string;
  cardBorder: string;
  textPrimary: string;
  textMuted: string;
  particleColor: string;
  cssGradient: string;
  imageUrl?: string;
  imageFileName?: string;
}

export const LAUNCHER_WALLPAPERS: WallpaperDef[] = [
  {
    id: 'light',
    label: 'Мишка на пуфе',
    dark: false,
    bgStart: '#EAF3F9',
    bgMid: '#DFECF4',
    bgEnd: '#D3E3EF',
    headerBg: '#EEFFFFFF',
    headerBorder: '#CBD5E1',
    cardBg: '#CCFFFFFF',
    cardLockedBg: '#99F1F5F9',
    cardBorder: '#CBD5E1',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    particleColor: '#3B82F6',
    imageUrl: BEAR_POUF_WP_URL,
    imageFileName: 'kiberone-bear-pouf.jpg',
    cssGradient:
      'radial-gradient(ellipse 68% 62% at 75% 52%, rgba(250,204,21,0.18) 0%, transparent 68%), linear-gradient(155deg, #EAF3F9 0%, #DFECF4 55%, #D3E3EF 100%)',
  },
  {
    id: 'aurora',
    label: 'Мишка за столом',
    dark: false,
    bgStart: '#FDF6ED',
    bgMid: '#F5F4F6',
    bgEnd: '#E5EFF7',
    headerBg: '#EEFFFFFF',
    headerBorder: '#CBD5E1',
    cardBg: '#CCFFFFFF',
    cardLockedBg: '#99F1F5F9',
    cardBorder: '#CBD5E1',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    particleColor: '#F59E0B',
    imageUrl: BEAR_DESK_WP_URL,
    imageFileName: 'kiberone-bear-desk.jpg',
    cssGradient:
      'radial-gradient(ellipse 70% 58% at 22% 35%, rgba(253,230,138,0.28) 0%, transparent 65%), linear-gradient(135deg, #FDF6ED 0%, #F5F4F6 52%, #E5EFF7 100%)',
  },
  {
    id: 'forest',
    label: 'Мишка с геймпадом',
    dark: false,
    bgStart: '#E2F5EF',
    bgMid: '#DFEFF7',
    bgEnd: '#D6E8FB',
    headerBg: '#EEFFFFFF',
    headerBorder: '#CBD5E1',
    cardBg: '#CCFFFFFF',
    cardLockedBg: '#99F1F5F9',
    cardBorder: '#CBD5E1',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    particleColor: '#10B981',
    imageUrl: kiberBearGamingImg,
    imageFileName: 'kiberone-bear-gaming.jpg',
    cssGradient:
      'radial-gradient(ellipse 70% 55% at 25% 45%, rgba(167,243,208,0.35) 0%, transparent 65%), linear-gradient(160deg, #E2F5EF 0%, #DFEFF7 52%, #D6E8FB 100%)',
  },
  {
    id: 'space',
    label: 'Мишка с роботом',
    dark: false,
    bgStart: '#FDF0E6',
    bgMid: '#F6EFF6',
    bgEnd: '#EFEAF8',
    headerBg: '#EEFFFFFF',
    headerBorder: '#CBD5E1',
    cardBg: '#CCFFFFFF',
    cardLockedBg: '#99F1F5F9',
    cardBorder: '#CBD5E1',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    particleColor: '#8B5CF6',
    imageUrl: kiberBearRobotImg,
    imageFileName: 'kiberone-bear-robot.jpg',
    cssGradient:
      'radial-gradient(circle at 22% 45%, rgba(254,215,170,0.35) 0%, transparent 62%), linear-gradient(160deg, #FDF0E6 0%, #F6EFF6 55%, #EFEAF8 100%)',
  },
  {
    id: 'sunset',
    label: 'Закат',
    dark: true,
    bgStart: '#EA580C',
    bgMid: '#BE123C',
    bgEnd: '#3B0764',
    headerBg: '#EE1F1625',
    headerBorder: '#4C1D95',
    cardBg: '#30FFFFFF',
    cardLockedBg: '#18FFFFFF',
    cardBorder: '#55FFFFFF',
    textPrimary: '#FFFFFF',
    textMuted: '#FCE7F3',
    particleColor: '#FDBA74',
    cssGradient:
      'radial-gradient(ellipse 65% 55% at 72% 28%, rgba(251,146,60,0.65) 0%, transparent 60%), radial-gradient(ellipse 70% 55% at 25% 75%, rgba(244,63,94,0.5) 0%, transparent 65%), linear-gradient(150deg, #431407 0%, #500724 52%, #1E1B4B 100%)',
  },
  {
    id: 'cyber',
    label: 'Кибернеон',
    dark: true,
    bgStart: '#090D16',
    bgMid: '#0F172A',
    bgEnd: '#0A2533',
    headerBg: '#EE0B1221',
    headerBorder: '#1E3A5F',
    cardBg: '#30FFFFFF',
    cardLockedBg: '#18FFFFFF',
    cardBorder: '#55FFFFFF',
    textPrimary: '#F0F9FF',
    textMuted: '#BAE6FD',
    particleColor: '#22D3EE',
    cssGradient:
      'radial-gradient(ellipse 60% 50% at 75% 25%, rgba(6,182,212,0.42) 0%, transparent 60%), radial-gradient(ellipse 55% 45% at 22% 80%, rgba(139,92,246,0.38) 0%, transparent 60%), linear-gradient(145deg, #060913 0%, #0B1528 52%, #06283D 100%)',
  },
];

export function getWallpaperCssStyle(wp: WallpaperDef): CSSProperties {
  if (wp.imageUrl) {
    return {
      backgroundImage: `url(${wp.imageUrl}), ${wp.cssGradient}`,
      backgroundSize: 'cover',
      backgroundPosition: 'center center',
      backgroundRepeat: 'no-repeat',
      backgroundColor: wp.bgEnd,
    };
  }
  return {
    background: wp.cssGradient,
    backgroundColor: wp.bgEnd,
  };
}

export interface AccentDef {
  id: LauncherAccentId;
  label: string;
  primary: string;
  hover: string;
  soft: string;
}

export const LAUNCHER_ACCENTS: AccentDef[] = [
  { id: 'blue', label: 'Синий', primary: '#2563EB', hover: '#1D4ED8', soft: '#EFF6FF' },
  { id: 'violet', label: 'Фиолетовый', primary: '#7C3AED', hover: '#6D28D9', soft: '#F5F3FF' },
  { id: 'emerald', label: 'Изумрудный', primary: '#059669', hover: '#047857', soft: '#ECFDF5' },
  { id: 'amber', label: 'Янтарный', primary: '#D97706', hover: '#B45309', soft: '#FFFBEB' },
  { id: 'rose', label: 'Коралл', primary: '#E11D48', hover: '#BE123C', soft: '#FFF1F2' },
  { id: 'cyan', label: 'Бирюзовый', primary: '#0891B2', hover: '#0E7490', soft: '#ECFEFF' },
];

export const LAUNCHER_BUTTON_STYLES: Array<{
  id: LauncherButtonStyle;
  label: string;
  radiusPx: number;
  btnRadiusPx: number;
  glass?: boolean;
}> = [
  { id: 'rounded', label: 'Мягкие', radiusPx: 14, btnRadiusPx: 10 },
  { id: 'pill', label: 'Капсулы', radiusPx: 26, btnRadiusPx: 20 },
  { id: 'sharp', label: 'Строгие', radiusPx: 4, btnRadiusPx: 4 },
  { id: 'glass', label: 'Стекло', radiusPx: 18, btnRadiusPx: 12, glass: true },
];

export const LAUNCHER_ICON_STYLES: Array<{ id: LauncherIconStyle; label: string }> = [
  { id: 'soft', label: 'Мягкий фон' },
  { id: 'solid', label: 'Яркий залив' },
  { id: 'outline', label: 'Контур' },
  { id: 'minimal', label: 'Без рамки' },
];

export interface CursorDef {
  id: LauncherCursorStyle;
  label: string;
  group: 'base' | 'game' | 'cute';
  animated: boolean;
  trailShape: 'square' | 'diamond' | 'heart' | 'star' | 'spark';
  trailColors: string[];
  auraColor: string;
  clickFx: 'ripple' | 'slash' | 'mine' | 'hiss' | 'paw' | 'star' | 'cube' | 'thrust' | 'reticle';
  css: string;
}

export const LAUNCHER_CURSORS: CursorDef[] = [
  {
    id: 'default',
    label: 'Обычный',
    group: 'base',
    animated: false,
    trailShape: 'spark',
    trailColors: ['#60A5FA', '#93C5FD'],
    auraColor: 'rgba(96, 165, 250, 0.25)',
    clickFx: 'ripple',
    css: 'default',
  },
  {
    id: 'roblox',
    label: 'Roblox',
    group: 'game',
    animated: true,
    trailShape: 'square',
    trailColors: ['#38BDF8', '#2563EB', '#FFFFFF'],
    auraColor: 'rgba(56, 189, 248, 0.34)',
    clickFx: 'cube',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 36 36'%3E%3Cg transform='rotate(-14 17 17)'%3E%3Crect x='6.5' y='6.5' width='21' height='21' rx='4' fill='%23E0F2FE' stroke='%230F172A' stroke-width='2.1'/%3E%3Crect x='13.8' y='13.8' width='6.4' height='6.4' rx='1.1' fill='%230F172A' stroke='%2338BDF8' stroke-width='1.2'/%3E%3C/g%3E%3C/svg%3E") 4 4, auto`,
  },
  {
    id: 'minecraft_sword',
    label: 'Меч MC',
    group: 'game',
    animated: true,
    trailShape: 'diamond',
    trailColors: ['#22D3EE', '#67E8F9', '#E879F9'],
    auraColor: 'rgba(34, 211, 238, 0.38)',
    clickFx: 'slash',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Cpath d='M1 1h3v1h1v1h1v1h1v1h1v1h1v1h1v1H9v1H8v1H7V9H6V8H5V7H4V6H3V5H2V4H1V1z' fill='%230E4D64'/%3E%3Crect x='2' y='2' width='2' height='2' fill='%23CCFBF1'/%3E%3Crect x='4' y='4' width='2' height='2' fill='%2367E8F9'/%3E%3Crect x='6' y='6' width='2' height='2' fill='%2322D3EE'/%3E%3Crect x='8' y='8' width='2' height='2' fill='%230E7490'/%3E%3Crect x='10' y='10' width='4' height='4' fill='%2378350F'/%3E%3C/svg%3E") 3 3, auto`,
  },
  {
    id: 'minecraft_pick',
    label: 'Кирка MC',
    group: 'game',
    animated: true,
    trailShape: 'square',
    trailColors: ['#38BDF8', '#FACC15', '#34D399'],
    auraColor: 'rgba(56, 189, 248, 0.34)',
    clickFx: 'mine',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Cpath d='M1 2h4v1h3v1h2v1h1v2h1v3h1v3h-2v-2h-1V9H9V7H7V5H5V4H2V3H1V2z' fill='%2322D3EE' stroke='%230E4D64' stroke-width='0.6'/%3E%3Crect x='6' y='6' width='8' height='8' fill='%2378350F'/%3E%3C/svg%3E") 3 3, auto`,
  },
  {
    id: 'creeper',
    label: 'Крипер',
    group: 'game',
    animated: true,
    trailShape: 'square',
    trailColors: ['#4ADE80', '#22C55E', '#BBF7D0'],
    auraColor: 'rgba(74, 222, 128, 0.38)',
    clickFx: 'hiss',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Crect x='1' y='1' width='2' height='2' fill='%2386EFAC'/%3E%3Crect x='3' y='3' width='12' height='12' fill='%2322C55E' stroke='%2314532D'/%3E%3Crect x='5' y='6' width='3' height='2' fill='%23052E16'/%3E%3Crect x='10' y='6' width='3' height='2' fill='%23052E16'/%3E%3Crect x='7' y='9' width='4' height='3' fill='%23052E16'/%3E%3C/svg%3E") 3 3, auto`,
  },
  {
    id: 'kitty',
    label: 'Котик',
    group: 'cute',
    animated: true,
    trailShape: 'heart',
    trailColors: ['#F472B6', '#FB7185', '#FBCFE8'],
    auraColor: 'rgba(244, 114, 182, 0.36)',
    clickFx: 'paw',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 36 36'%3E%3Cg transform='rotate(-32 18 18)'%3E%3Cellipse cx='11' cy='11.5' rx='3.4' ry='4.4' fill='%23FFFFFF' stroke='%23EC4899' stroke-width='1.6'/%3E%3Cellipse cx='18' cy='8.5' rx='3.6' ry='4.8' fill='%23FFFFFF' stroke='%23EC4899' stroke-width='1.6'/%3E%3Cellipse cx='25' cy='11.5' rx='3.4' ry='4.4' fill='%23FFFFFF' stroke='%23EC4899' stroke-width='1.6'/%3E%3Ccircle cx='18' cy='21.5' r='8.2' fill='%23FFFFFF' stroke='%23EC4899' stroke-width='1.7'/%3E%3Ccircle cx='18' cy='21.8' r='3.5' fill='%23FB7185'/%3E%3C/g%3E%3C/svg%3E") 4 4, auto`,
  },
  {
    id: 'bear',
    label: 'Мишка',
    group: 'cute',
    animated: true,
    trailShape: 'star',
    trailColors: ['#FACC15', '#F59E0B', '#FDE047'],
    auraColor: 'rgba(250, 204, 21, 0.36)',
    clickFx: 'star',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 36 36'%3E%3Ccircle cx='9.5' cy='9.5' r='5' fill='%23EAB308' stroke='%2378350F' stroke-width='1.6'/%3E%3Ccircle cx='26.5' cy='9.5' r='5' fill='%23EAB308' stroke='%2378350F' stroke-width='1.6'/%3E%3Ccircle cx='18' cy='19.5' r='12' fill='%23EAB308' stroke='%2378350F' stroke-width='1.6'/%3E%3Ccircle cx='18' cy='20.2' r='8.4' fill='%237C3F18'/%3E%3Cellipse cx='18' cy='23.2' rx='3.8' ry='2.7' fill='%23FEF3C7'/%3E%3C/svg%3E") 5 5, auto`,
  },
  {
    id: 'wand',
    label: 'Волшебная',
    group: 'cute',
    animated: true,
    trailShape: 'star',
    trailColors: ['#FBBF24', '#F472B6', '#60A5FA'],
    auraColor: 'rgba(192, 132, 252, 0.42)',
    clickFx: 'star',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 36 36'%3E%3Cline x1='12.5' y1='12.5' x2='31' y2='31' stroke='%237C3AED' stroke-width='4' stroke-linecap='round'/%3E%3Cpath d='M11 2l2.3 5.2 5.7.6-4.3 3.7 1.3 5.5-5-3-5 3 1.3-5.5L3 7.8l5.7-.6L11 2z' fill='%23FACC15' stroke='%2392400E' stroke-width='1.4'/%3E%3C/svg%3E") 7 7, auto`,
  },
  {
    id: 'rocket',
    label: 'Ракета',
    group: 'game',
    animated: true,
    trailShape: 'spark',
    trailColors: ['#F97316', '#FACC15', '#38BDF8'],
    auraColor: 'rgba(249, 115, 22, 0.36)',
    clickFx: 'thrust',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 36 36'%3E%3Cpath d='M3.5 3.5c6 1 13 5 18 10l4 8-4 4-8-4c-5-5-9-12-10-18z' fill='%23FFFFFF' stroke='%230F172A' stroke-width='1.6'/%3E%3Ccircle cx='15' cy='15' r='3.4' fill='%2338BDF8' stroke='%230F172A' stroke-width='1.2'/%3E%3C/svg%3E") 4 4, auto`,
  },
  {
    id: 'pixel',
    label: 'Неон',
    group: 'game',
    animated: true,
    trailShape: 'square',
    trailColors: ['#34D399', '#22D3EE', '#A3E635'],
    auraColor: 'rgba(52, 211, 153, 0.40)',
    clickFx: 'reticle',
    css: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 36 36'%3E%3Cpath d='M4 3l22 14.5-9.5 2.4 5.2 9.8-3.8 2-5.2-9.8L6.5 27.5 4 3z' fill='%230F172A' stroke='%2322D3EE' stroke-width='2.6' stroke-linejoin='round'/%3E%3C/svg%3E") 4 4, auto`,
  },
];

export const LAUNCHER_AMBIENT_EFFECTS: Array<{
  id: LauncherAmbientEffect;
  label: string;
  hint: string;
}> = [
  { id: 'bubbles', label: 'Пузыри', hint: 'Лопаются при клике' },
  { id: 'snow', label: 'Снег', hint: 'Снежинки и сугроб снизу' },
  { id: 'fireflies', label: 'Светлячки', hint: 'Мягкие огоньки' },
  { id: 'pixels', label: 'Пиксели', hint: 'Кубики Minecraft' },
  { id: 'sakura', label: 'Лепестки', hint: 'Летящие лепестки' },
  { id: 'none', label: 'Без эффекта', hint: 'Чистый экран' },
];

export const LAUNCHER_WINDOW_STYLES: Array<{
  id: LauncherWindowStyle;
  label: string;
}> = [
  { id: 'glass', label: 'Стекло Windows 11' },
  { id: 'classic', label: 'Классика' },
  { id: 'neon', label: 'Кибер-рамка' },
];

export interface ThemePresetDef {
  id: string;
  label: string;
  patch: Partial<LauncherTheme>;
}

export const LAUNCHER_STYLE_PRESETS: ThemePresetDef[] = [
  {
    id: 'kiber_bear',
    label: 'Мишка KIBERone',
    patch: { wallpaper: 'light', accent: 'amber', cursorStyle: 'bear', showEffects: true },
  },
  {
    id: 'roblox_style',
    label: 'Стиль Roblox',
    patch: { wallpaper: 'forest', accent: 'blue', cursorStyle: 'roblox', showEffects: true },
  },
  {
    id: 'mc_style',
    label: 'Стиль Minecraft',
    patch: { wallpaper: 'aurora', accent: 'emerald', cursorStyle: 'minecraft_sword', showEffects: true },
  },
  {
    id: 'cute_kitty',
    label: 'Милый котик',
    patch: { wallpaper: 'space', accent: 'rose', cursorStyle: 'kitty', showEffects: true },
  },
];

export const LAUNCHER_CARD_LAYOUTS: Array<{ id: LauncherCardLayout; label: string }> = [
  { id: 'cards', label: 'Карточки' },
  { id: 'tiles', label: 'Плитки' },
];

export const LAUNCHER_AVATARS: Array<{ id: LauncherAvatarId; label: string; emoji: string }> = [
  { id: 'rocket', label: 'Ракета', emoji: '🚀' },
  { id: 'cat', label: 'Котик', emoji: '🐱' },
  { id: 'robot', label: 'Робот', emoji: '🤖' },
  { id: 'bolt', label: 'Молния', emoji: '⚡' },
  { id: 'gamepad', label: 'Геймпад', emoji: '🎮' },
  { id: 'star', label: 'Звезда', emoji: '⭐' },
];

export const STUDENT_GREETINGS = [
  'Код — это твоя суперсила. Поехали!',
  'Сегодня создадим что-то крутое.',
  'Выбирай программу и начинай творить.',
  'Не бойся ошибок — так учатся профи.',
];

export function resolveLauncherTheme(raw?: Partial<LauncherTheme>): LauncherTheme {
  const mappedCursor =
    raw?.cursorStyle === 'pointer' || raw?.cursorStyle === 'cross'
      ? 'default'
      : raw?.cursorStyle;
  return {
    wallpaper: LAUNCHER_WALLPAPERS.some((w) => w.id === raw?.wallpaper)
      ? (raw!.wallpaper as LauncherWallpaperId)
      : DEFAULT_LAUNCHER_THEME.wallpaper,
    accent: LAUNCHER_ACCENTS.some((a) => a.id === raw?.accent)
      ? (raw!.accent as LauncherAccentId)
      : DEFAULT_LAUNCHER_THEME.accent,
    buttonStyle: LAUNCHER_BUTTON_STYLES.some((b) => b.id === raw?.buttonStyle)
      ? (raw!.buttonStyle as LauncherButtonStyle)
      : DEFAULT_LAUNCHER_THEME.buttonStyle,
    iconStyle: LAUNCHER_ICON_STYLES.some((i) => i.id === raw?.iconStyle)
      ? (raw!.iconStyle as LauncherIconStyle)
      : DEFAULT_LAUNCHER_THEME.iconStyle,
    cursorStyle: LAUNCHER_CURSORS.some((c) => c.id === mappedCursor)
      ? (mappedCursor as LauncherCursorStyle)
      : DEFAULT_LAUNCHER_THEME.cursorStyle,
    cardLayout: LAUNCHER_CARD_LAYOUTS.some((l) => l.id === raw?.cardLayout)
      ? (raw!.cardLayout as LauncherCardLayout)
      : DEFAULT_LAUNCHER_THEME.cardLayout,
    avatar: LAUNCHER_AVATARS.some((a) => a.id === raw?.avatar)
      ? (raw!.avatar as LauncherAvatarId)
      : DEFAULT_LAUNCHER_THEME.avatar,
    showGreeting: raw?.showGreeting ?? DEFAULT_LAUNCHER_THEME.showGreeting,
    showEffects: raw?.showEffects ?? DEFAULT_LAUNCHER_THEME.showEffects,
    soundFx: raw?.soundFx ?? DEFAULT_LAUNCHER_THEME.soundFx,
    ambientEffect: LAUNCHER_AMBIENT_EFFECTS.some((e) => e.id === raw?.ambientEffect)
      ? (raw!.ambientEffect as LauncherAmbientEffect)
      : DEFAULT_LAUNCHER_THEME.ambientEffect,
    windowStyle: LAUNCHER_WINDOW_STYLES.some((w) => w.id === raw?.windowStyle)
      ? (raw!.windowStyle as LauncherWindowStyle)
      : DEFAULT_LAUNCHER_THEME.windowStyle,
    playfulDesktop: raw?.playfulDesktop ?? DEFAULT_LAUNCHER_THEME.playfulDesktop,
    easterEggs: raw?.easterEggs ?? DEFAULT_LAUNCHER_THEME.easterEggs,
  };
}

export function getWallpaperDef(id: LauncherWallpaperId): WallpaperDef {
  return LAUNCHER_WALLPAPERS.find((w) => w.id === id) || LAUNCHER_WALLPAPERS[0];
}

export function getAccentDef(id: LauncherAccentId): AccentDef {
  return LAUNCHER_ACCENTS.find((a) => a.id === id) || LAUNCHER_ACCENTS[0];
}

export function getButtonStyleDef(id: LauncherButtonStyle) {
  return LAUNCHER_BUTTON_STYLES.find((b) => b.id === id) || LAUNCHER_BUTTON_STYLES[0];
}

export function getCursorDef(id: LauncherCursorStyle) {
  return LAUNCHER_CURSORS.find((c) => c.id === id) || LAUNCHER_CURSORS[0];
}

export function getAvatarDef(id: LauncherAvatarId) {
  return LAUNCHER_AVATARS.find((a) => a.id === id) || LAUNCHER_AVATARS[0];
}

export function playSoftLauncherClick() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(580, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(840, ctx.currentTime + 0.055);
    gain.gain.setValueAtTime(0.045, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.095);
    setTimeout(() => ctx.close().catch(() => {}), 150);
  } catch {
    // ignore audio errors
  }
}

export function playSoftBubblePop() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1180, ctx.currentTime + 0.065);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.085);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    setTimeout(() => ctx.close().catch(() => {}), 150);
  } catch {
    // ignore audio errors
  }
}

export async function encodeWallpaperUrlToBase64(imageUrl: string, maxWidth = 1600, quality = 0.82): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const idx = dataUrl.indexOf(',');
          resolve(idx >= 0 ? dataUrl.slice(idx + 1) : null);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = imageUrl;
    } catch {
      resolve(null);
    }
  });
}

export async function collectEmbeddedWallpapers(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    LAUNCHER_WALLPAPERS.filter((w) => w.imageUrl).map(async (w) => {
      const b64 = await encodeWallpaperUrlToBase64(w.imageUrl!);
      if (b64) out[w.id] = b64;
    }),
  );
  return out;
}

export function triggerImageDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
