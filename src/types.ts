export type LocationKey = 'pobeda' | 'mongora';

export type UsageStatus = 'active' | 'reserve' | 'repair';

export type HealthStatus = 'green' | 'yellow' | 'red';

export type PowerTier = 'strong' | 'medium' | 'weak';

export type ChassisType = 'dark_office' | 'silver_ultrabook' | 'black_gaming' | 'light_compact';

export type ProgramFit = 'great' | 'ok' | 'slow';

export type CommandType =
  | 'clean_temp'
  | 'reset_network'
  | 'defender_quick_scan'
  | 'check_system_files'
  | 'trim_startup'
  | 'identify_screen'
  | 'reboot_graceful'
  | 'collect_report_now';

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
  agentConnected: boolean;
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
}

export interface PendingAgentReport {
  id: string;
  hostname: string;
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
