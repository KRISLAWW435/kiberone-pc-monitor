export type LocationKey = 'pobeda' | 'mongora';

export type UsageStatus = 'active' | 'reserve' | 'repair';

export type HealthStatus = 'green' | 'yellow' | 'red';

export type PowerTier = 'strong' | 'medium' | 'weak';

export type ChassisType = 'dark_office' | 'silver_ultrabook' | 'black_gaming' | 'light_compact';

export type ProgramFit = 'great' | 'ok' | 'slow';

export type SoftwareCategory = 'program' | 'website' | 'game_engine';
export type CpuTierNeeded = 'basic' | 'mid' | 'high';

export interface SoftwareProfile {
  id: string;
  name: string;
  category: SoftwareCategory;
  minRamGb: number;
  recRamGb: number;
  minSsdFreeGb: number;
  needsDedicatedGpu: boolean;
  recommendsDedicatedGpu: boolean;
  cpuTierNeeded: CpuTierNeeded;
  isBrowserBased: boolean;
  summary: string;
  cpuRequirementText?: string;
  gpuRequirementText?: string;
  lessonTips?: string[];
  dataFreshnessNote?: string;
  sources?: Array<{ url: string; title?: string }>;
  isCustom?: boolean;
}

export type CommandType =
  | 'clean_temp'
  | 'reset_network'
  | 'defender_quick_scan'
  | 'check_system_files'
  | 'trim_startup'
  | 'identify_screen'
  | 'reboot_graceful'
  | 'collect_report_now'
  | 'unlock_browsers';

export interface SchoolLocation {
  id: string;
  ownerId: string;
  locationKey: LocationKey;
  name: string;
  address: string;
  description: string;
  sortOrder: number;
}

export interface ManualCheck {
  usbOk: boolean;
  portsOk: boolean;
  keyboardOk: boolean;
  mouseOk: boolean;
  chargerOk: boolean;
  screenOk: boolean;
  soundOk: boolean;
  notes: string;
}

export interface LaptopRecord {
  id: string;
  ownerId: string;
  code: string;
  locationKey: LocationKey;
  usageStatus: UsageStatus;
  hostname: string;
  rustdeskId?: string;
  googleRemoteUrl?: string;
  chassisType: ChassisType;
  customPhotos?: string[];
  identifyingMarks: string;
  model: string;
  os: string;
  cpu: string;
  gpu: string;
  ramGb: number;
  diskTotalGb: number;
  ssdFreeGb: number;
  batteryWearPct: number;
  batteryCycles: number;
  batteryChargePct?: number;
  batteryRuntimeMin?: number;
  batteryDead?: boolean;
  powerOnline: boolean;
  powerTier: PowerTier;
  healthStatus: HealthStatus;
  autoHealthStatus: HealthStatus;
  manualOverrideReason: string;
  summaryShort: string;
  summaryMaster: string;
  upgradeAdvice: string;
  defenderStatus: string;
  unsecuredAccount: boolean;
  smartWarning: boolean;
  criticalErrorsCount: number;
  flags: string[];
  actionsForCoord: string[];
  actionsForMaster: string[];
  installedGames: string[];
  startupItems: string[];
  compatibility: Record<string, ProgramFit>;
  manualCheck: ManualCheck;
  rawReportSnippet: string;
  launcherConfig?: LauncherConfig;
  agentConnected: boolean;
  activeApp?: string;
  activeWindowTitle?: string;
  lastSeenAtIso: string;
  lastReportAtIso: string;
  deletedAtIso?: string;
}

export interface DiagnosticSnapshot {
  id: string;
  ownerId: string;
  source: 'upload' | 'agent' | 'demo' | 'manual';
  capturedAtIso: string;
  ssdFreeGb: number;
  batteryWearPct: number;
  ramGb: number;
  healthStatus: HealthStatus;
  summaryShort: string;
}

export interface AgentCommandRecord {
  id: string;
  ownerId: string;
  laptopId: string;
  laptopCode: string;
  hostname: string;
  commandType: CommandType;
  status: 'queued' | 'sent' | 'done' | 'error';
  initiatedBy: 'coordinator' | 'auto_rule';
  resultMessage: string;
  createdAtIso?: string;
}

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  laptopId: string;
  laptopCode: string;
  locationKey: LocationKey;
  hostname?: string;
  date: string;
  appName: string;
  windowTitle?: string;
  category: 'study' | 'browser' | 'game' | 'system';
  minutes: number;
  startedAtIso?: string;
  lastSeenAtIso?: string;
}

export interface SchoolSettings {
  id: string;
  ownerId: string;
  agentToken: string;
  autoCleanTemp: boolean;
  autoDefenderScan: boolean;
  autoRefreshOnConnect: boolean;
  batteryWarnPct: number;
  diskWarnGb: number;
  whitelistApps: string[];
  launcher?: LauncherConfig;
}

export type LauncherDisplayMode = 'lock' | 'clean';
export type LauncherBrowserMode = 'whitelist' | 'none';
export type LauncherWallpaperId = 'light' | 'aurora' | 'sunset' | 'forest' | 'space' | 'cyber';
export type LauncherAccentId = 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'cyan';
export type LauncherButtonStyle = 'rounded' | 'pill' | 'sharp' | 'glass';
export type LauncherIconStyle = 'soft' | 'solid' | 'outline' | 'minimal';
export type LauncherCursorStyle =
  | 'default'
  | 'roblox'
  | 'minecraft_sword'
  | 'minecraft_pick'
  | 'creeper'
  | 'kitty'
  | 'bear'
  | 'wand'
  | 'rocket'
  | 'pixel'
  | 'pointer'
  | 'cross';
export type LauncherAmbientEffect = 'none' | 'bubbles' | 'snow' | 'fireflies' | 'pixels' | 'sakura';
export type LauncherWindowStyle = 'glass' | 'classic' | 'neon';
export type LauncherCardLayout = 'cards' | 'tiles';
export type LauncherAvatarId = 'rocket' | 'cat' | 'robot' | 'bolt' | 'gamepad' | 'star';

export interface LauncherTheme {
  wallpaper: LauncherWallpaperId;
  accent: LauncherAccentId;
  buttonStyle: LauncherButtonStyle;
  iconStyle: LauncherIconStyle;
  cursorStyle: LauncherCursorStyle;
  cardLayout: LauncherCardLayout;
  avatar: LauncherAvatarId;
  showGreeting: boolean;
  showEffects: boolean;
  soundFx: boolean;
  ambientEffect: LauncherAmbientEffect;
  windowStyle: LauncherWindowStyle;
  playfulDesktop: boolean;
  easterEggs: boolean;
}

export const DEFAULT_LAUNCHER_THEME: LauncherTheme = {
  wallpaper: 'light',
  accent: 'blue',
  buttonStyle: 'rounded',
  iconStyle: 'soft',
  cursorStyle: 'default',
  cardLayout: 'cards',
  avatar: 'rocket',
  showGreeting: true,
  showEffects: false,
  soundFx: false,
  ambientEffect: 'none',
  windowStyle: 'glass',
  playfulDesktop: true,
  easterEggs: false,
};

export interface LauncherAppItem {
  id: string;
  name: string;
  target: string;
  allowed: boolean;
}

export interface LauncherFolderItem {
  id: string;
  name: string;
  path: string;
  allowed: boolean;
}

export interface LauncherSiteItem {
  id: string;
  name: string;
  url: string;
  domain: string;
  allowed: boolean;
}

export interface LauncherConfig {
  lessonTitle: string;
  displayMode: LauncherDisplayMode;
  browserMode: LauncherBrowserMode;
  mentorPin: string;
  restartBrowsersOnApply: boolean;
  allowStudentCustomization?: boolean;
  syncRealDesktop?: boolean;
  theme?: LauncherTheme;
  apps: LauncherAppItem[];
  folders: LauncherFolderItem[];
  sites: LauncherSiteItem[];
}

export const DEFAULT_LAUNCHER_CONFIG: LauncherConfig = {
  lessonTitle: 'Урок KIBERone',
  displayMode: 'lock',
  browserMode: 'whitelist',
  mentorPin: '1234',
  restartBrowsersOnApply: true,
  allowStudentCustomization: true,
  syncRealDesktop: true,
  theme: { ...DEFAULT_LAUNCHER_THEME },
  apps: [
    { id: 'app_scratch', name: 'Scratch 3', target: 'Scratch', allowed: true },
    { id: 'app_vscode', name: 'VS Code', target: 'Code.exe', allowed: true },
    { id: 'app_figma', name: 'Figma', target: 'Figma.exe', allowed: true },
    { id: 'app_chrome', name: 'Google Chrome', target: 'chrome.exe', allowed: true },
    { id: 'app_edge', name: 'Microsoft Edge', target: 'msedge.exe', allowed: false },
    { id: 'app_roblox_studio', name: 'Roblox Studio', target: 'RobloxStudio', allowed: false },
    { id: 'app_blender', name: 'Blender 3D', target: 'blender.exe', allowed: false },
    { id: 'app_unity', name: 'Unity Hub', target: 'Unity Hub.exe', allowed: false },
    { id: 'app_steam', name: 'Steam / Игры', target: 'steam.exe', allowed: false },
    { id: 'app_roblox_play', name: 'Roblox Player (игра)', target: 'RobloxPlayer', allowed: false },
  ],
  folders: [
    { id: 'fld_projects', name: 'Проекты учеников', path: '%USERPROFILE%\\Desktop\\Проекты', allowed: true },
    { id: 'fld_docs', name: 'Документы', path: '%USERPROFILE%\\Documents', allowed: true },
    { id: 'fld_downloads', name: 'Загрузки', path: '%USERPROFILE%\\Downloads', allowed: false },
  ],
  sites: [
    { id: 'site_scratch', name: 'Scratch Online', url: 'https://scratch.mit.edu', domain: 'scratch.mit.edu', allowed: true },
    { id: 'site_figma', name: 'Figma', url: 'https://www.figma.com', domain: 'figma.com', allowed: true },
    { id: 'site_tinkercad', name: 'Tinkercad', url: 'https://www.tinkercad.com', domain: 'tinkercad.com', allowed: false },
    { id: 'site_replit', name: 'Replit', url: 'https://replit.com', domain: 'replit.com', allowed: false },
    { id: 'site_stepik', name: 'Stepik', url: 'https://stepik.org', domain: 'stepik.org', allowed: false },
    { id: 'site_github', name: 'GitHub', url: 'https://github.com', domain: 'github.com', allowed: false },
    { id: 'site_roblox', name: 'Roblox (портал игр)', url: 'https://www.roblox.com', domain: 'roblox.com', allowed: false },
  ],
};

export interface PendingAgentReport {
  id: string;
  hostname: string;
  locationKey?: LocationKey;
  rustdeskId?: string;
  powerOnline: boolean;
  reportText: string;
  batteryHtml: string;
  activity: Array<{
    appName: string;
    windowTitle?: string;
    category: string;
    minutes: number;
    date: string;
    startedAtIso?: string;
    lastSeenAtIso?: string;
  }>;
  receivedAtIso: string;
}

export interface LiveScreenFrame {
  hostname: string;
  capturedAtIso: string;
  activeApp: string;
  activeWindowTitle: string;
  imageUrl: string;
}

export const DEFAULT_MANUAL_CHECK: ManualCheck = {
  usbOk: true,
  portsOk: true,
  keyboardOk: true,
  mouseOk: true,
  chargerOk: true,
  screenOk: true,
  soundOk: true,
  notes: '',
};

import darkOfficeImg from './assets/images/laptop_dark_office_1798543761081.jpg';
import silverUltrabookImg from './assets/images/laptop_silver_ultrabook_1798543761543.jpg';
import blackGamingImg from './assets/images/laptop_black_gaming_1798543762347.jpg';
import lightCompactImg from './assets/images/laptop_light_compact_1798543765036.jpg';

export const CHASSIS_IMAGES: Record<ChassisType, { label: string; src: string }> = {
  dark_office: {
    label: 'Тёмно-серый рабочий',
    src: darkOfficeImg,
  },
  silver_ultrabook: {
    label: 'Серебристый ультрабук',
    src: silverUltrabookImg,
  },
  black_gaming: {
    label: 'Чёрный мощный',
    src: blackGamingImg,
  },
  light_compact: {
    label: 'Светлый компактный',
    src: lightCompactImg,
  },
};

export const LOCATION_LABELS: Record<LocationKey, string> = {
  pobeda: 'Победа',
  mongora: 'Монгора',
};

export const USAGE_STATUS_LABELS: Record<UsageStatus, string> = {
  active: 'В работе',
  reserve: 'В резерве',
  repair: 'В ремонте',
};

export const HEALTH_LABELS: Record<HealthStatus, string> = {
  green: 'Готов к уроку',
  yellow: 'Внимание',
  red: 'Нужен ремонт',
};

export const POWER_TIER_LABELS: Record<PowerTier, string> = {
  strong: 'Сильный',
  medium: 'Средний',
  weak: 'Слабый',
};

export const SAFE_COMMANDS_META: Array<{
  type: CommandType;
  label: string;
  description: string;
  danger?: boolean;
}> = [
  {
    type: 'clean_temp',
    label: 'Очистить TEMP и кэш',
    description: 'Освобождает место на диске C: (временные файлы Windows и корзина).',
  },
  {
    type: 'reset_network',
    label: 'Сбросить сеть и DNS',
    description: 'Помогает, если тормозит интернет или не открываются учебные сайты.',
  },
  {
    type: 'defender_quick_scan',
    label: 'Проверка антивирусом',
    description: 'Обновляет базы и запускает быстрое сканирование Windows Defender.',
  },
  {
    type: 'trim_startup',
    label: 'Ускорить автозагрузку',
    description: 'Убирает игровые лаунчеры и торренты из автоматического запуска.',
  },
  {
    type: 'check_system_files',
    label: 'Проверка файлов Windows',
    description: 'Запускает системную проверку sfc /scannow при вылетах программ.',
  },
  {
    type: 'identify_screen',
    label: 'Показать номер на экране',
    description: 'На 8 секунд выводит имя ПК крупным текстом и подаёт сигнал.',
  },
  {
    type: 'collect_report_now',
    label: 'Обновить отчёт сейчас',
    description: 'Запрашивает свежую сводку железа, батареи и программ.',
  },
  {
    type: 'unlock_browsers',
    label: 'Снять блокировку сайтов',
    description: 'Одним нажатием возвращает обычный доступ ко всем сайтам во всех браузерах после урока.',
  },
  {
    type: 'reboot_graceful',
    label: 'Перезагрузить ноутбук',
    description: 'Плановая мягкая перезагрузка Windows через 20 секунд.',
    danger: true,
  },
];

export const KIBERONE_PROGRAMS: Array<{ key: string; name: string; note: string }> = [
  { key: 'Scratch', name: 'Scratch', note: 'Блочное программирование (младшие группы)' },
  { key: 'Python', name: 'Python / VS Code', note: 'Код, боты и консольные проекты' },
  { key: 'Figma', name: 'Figma', note: 'Веб- и UI/UX-дизайн в браузере' },
  { key: 'Minecraft', name: 'Minecraft Education', note: 'Скрипты, моды и логика' },
  { key: 'Roblox', name: 'Roblox Studio', note: '3D-игры и язык Lua' },
  { key: 'Blender', name: 'Blender 3D', note: '3D-моделирование и анимация' },
  { key: 'Unity', name: 'Unity', note: 'Профессиональный 2D/3D движок' },
];

export type PersonalDeviceOwnerRole = 'mine' | 'manager' | 'staff';
export type PersonalDeviceType = 'desktop' | 'laptop';
export type PersonalDeviceStatus = 'reserve' | 'active';

export interface PersonalDeviceRecord {
  id: string;
  name: string;
  ownerRole: PersonalDeviceOwnerRole;
  deviceType: PersonalDeviceType;
  status: PersonalDeviceStatus;
  computerName?: string;
  model: string;
  os: string;
  cpu: string;
  gpu: string;
  ramGb: number;
  ssdTotalGb: number;
  ssdFreeGb: number;
  ssdHealth: string;
  startupCount: number;
  defenderEnabled: boolean | null;
  defenderAgeDays: number | null;
  criticalErrorsCount: number;
  criticalErrorsSummary?: string;
  startupNames?: string[];
  errorHighlights?: string[];
  batteryPresent: boolean;
  batteryWearPct?: number;
  batteryRuntimeMin?: number;
  batteryDead?: boolean;
  notes?: string;
  updatedAtIso: string;
}

