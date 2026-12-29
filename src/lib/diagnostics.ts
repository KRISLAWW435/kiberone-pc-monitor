import {
  type ChassisType,
  DEFAULT_MANUAL_CHECK,
  type HealthStatus,
  type LaptopRecord,
  type LocationKey,
  type ManualCheck,
  type PowerTier,
  type ProgramFit,
  type SchoolSettings,
} from '../types';

export interface ParsedReportResult {
  hostname: string;
  model: string;
  os: string;
  cpu: string;
  gpu: string;
  ramGb: number;
  diskTotalGb: number;
  ssdFreeGb: number;
  batteryWearPct: number;
  batteryCycles: number;
  powerOnline: boolean;
  defenderStatus: string;
  unsecuredAccount: boolean;
  smartWarning: boolean;
  criticalErrorsCount: number;
  installedGames: string[];
  startupItems: string[];
  flags: string[];
  rawReportSnippet: string;
  chassisType: ChassisType;
}

const DEFAULT_WHITELIST = ['FlClashX', 'Koala-Clash'];

const GAME_PATTERNS = [
  /steam/i,
  /epic games/i,
  /cs:?go|counter-strike/i,
  /dota/i,
  /fortnite/i,
  /valorant/i,
  /world of tanks|wot/i,
  /war thunder/i,
  /tlauncher/i,
  /utorrent|bittorrent|qbittorrent|zona/i,
  /genshin/i,
  /gta/i,
];

const BLOAT_STARTUP_PATTERNS = [
  /steam/i,
  /epic/i,
  /discord/i,
  /utorrent|bittorrent|qbittorrent|zona/i,
  /yandex.*browser/i,
  /opera/i,
  /telegram/i,
  /onedrive/i,
];

export function decodeFileBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // UTF-16 LE BOM (powercfg /batteryreport sometimes writes UTF-16)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  // UTF-16 BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  // UTF-8 BOM or standard UTF-8
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (utf8.includes('\uFFFD')) {
    try {
      return new TextDecoder('windows-1251').decode(bytes);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

function extractNumber(str: string | undefined): number {
  if (!str) return 0;
  const cleaned = str.replace(/[\s,\u00a0]/g, '').replace(',', '.');
  const m = cleaned.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

function extractFloat(str: string | undefined): number {
  if (!str) return 0;
  const m = str.replace(/\u00a0/g, ' ').match(/(\d+[.,]?\d*)/);
  return m ? Number(m[1].replace(',', '.')) : 0;
}

export function guessChassisType(model: string, gpu: string): ChassisType {
  const combined = `${model} ${gpu}`.toLowerCase();
  if (/rtx|gtx|radeon rx|legion|nitro|tuf|rog|omen|victus|katana|predator|ideapad gaming/.test(combined)) {
    return 'black_gaming';
  }
  if (/macbook|zenbook|matebook|yoga|spectre|swift|modern|silver|pavilion/.test(combined)) {
    return 'silver_ultrabook';
  }
  if (/vivobook|inspiron|ideapad 3|aspire 3|white|pearl/.test(combined)) {
    return 'light_compact';
  }
  return 'dark_office';
}

export function parseBatteryReportHtml(html: string): {
  model?: string;
  hostname?: string;
  batteryWearPct?: number;
  batteryCycles?: number;
} {
  if (!html) return {};
  const result: { model?: string; hostname?: string; batteryWearPct?: number; batteryCycles?: number } = {};

  const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

  const findRowValue = (labelRegex: RegExp): string | undefined => {
    const trMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trMatches) {
      const cells = tr.match(/<td[\s\S]*?<\/td>/gi);
      if (cells && cells.length >= 2) {
        const key = strip(cells[0]);
        if (labelRegex.test(key)) {
          return strip(cells[1]);
        }
      }
    }
    return undefined;
  };

  const host = findRowValue(/COMPUTER NAME/i);
  if (host) result.hostname = host.slice(0, 80);

  const model = findRowValue(/SYSTEM PRODUCT NAME/i);
  if (model) result.model = model.slice(0, 160);

  const designStr = findRowValue(/DESIGN CAPACITY/i);
  const fullStr = findRowValue(/FULL CHARGE CAPACITY/i);
  const cyclesStr = findRowValue(/CYCLE COUNT/i);

  const designVal = extractNumber(designStr);
  const fullVal = extractNumber(fullStr);
  if (designVal > 0 && fullVal > 0) {
    const wear = Math.round(Math.max(0, Math.min(100, (1 - fullVal / designVal) * 100)) * 10) / 10;
    result.batteryWearPct = wear;
  }

  const cycles = Math.round(extractNumber(cyclesStr));
  if (cycles > 0) {
    result.batteryCycles = Math.min(20000, cycles);
  }

  return result;
}

export function parseDiagnosticText(
  reportText: string,
  batteryHtml: string,
  whitelistApps: string[] = DEFAULT_WHITELIST,
): ParsedReportResult {
  const bat = parseBatteryReportHtml(batteryHtml);
  const text = reportText || '';
  const lines = text.split(/\r?\n/);

  const kv = (regex: RegExp): string => {
    for (const line of lines) {
      const m = line.match(regex);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };

  const getSection = (headerRegex: RegExp): string[] => {
    const out: string[] = [];
    let active = false;
    for (const line of lines) {
      if (/^===/.test(line.trim())) {
        if (active) break;
        if (headerRegex.test(line)) active = true;
        continue;
      }
      if (active && line.trim()) out.push(line.trim());
    }
    return out;
  };

  const hostname = (kv(/^(?:COMPUTERNAME|Имя компьютера|HostName)\s*:\s*(.+)$/i) || bat.hostname || 'UNKNOWN-PC').slice(0, 80);
  const model = (kv(/^(?:MODEL|Модель|System Model)\s*:\s*(.+)$/i) || bat.model || 'Модель не указана').slice(0, 160);
  const os = (kv(/^(?:OS|ОС|Operating System)\s*:\s*(.+)$/i) || 'Windows').slice(0, 160);
  const cpu = (kv(/^(?:CPU|Процессор)\s*:\s*(.+)$/i) || 'Процессор не определён').slice(0, 160);
  const gpu = (kv(/^(?:GPU|Видеокарта)\s*:\s*(.+)$/i) || 'Встроенная графика').slice(0, 200);

  const ramGb = Math.max(0, Math.min(512, extractFloat(kv(/^(?:RAM_GB|RAM|ОЗУ)\s*:\s*(.+)$/i))));
  const diskTotalGb = Math.max(0, Math.min(16000, extractFloat(kv(/^(?:DISK_TOTAL_GB|Диск всего)\s*:\s*(.+)$/i))));
  const ssdFreeGb = Math.max(0, Math.min(16000, extractFloat(kv(/^(?:DISK_FREE_GB|Диск свободно|SSD_FREE_GB)\s*:\s*(.+)$/i))));

  const powerOnlineStr = kv(/^(?:POWER_ONLINE|Питание от сети)\s*:\s*(.+)$/i);
  const powerOnline = powerOnlineStr ? !/false|нет|0|no/i.test(powerOnlineStr) : true;

  const smartStr = kv(/^(?:SMART_WARNING|SMART)\s*:\s*(.+)$/i);
  const smartWarning = /true|да|fail|bad|warning|unhealthy/i.test(smartStr);

  const pwdStr = kv(/^(?:PASSWORD_EMPTY|Без пароля)\s*:\s*(.+)$/i);
  const unsecuredAccount = /true|да|yes/i.test(pwdStr);

  const defStr = kv(/^(?:DEFENDER_ENABLED|Антивирус)\s*:\s*(.+)$/i);
  const defenderStatus = /true|enabled|включ/i.test(defStr)
    ? 'Defender активен'
    : /false|disabled|выключ/i.test(defStr)
      ? 'Defender выключен'
      : 'Не проверено';

  const errCountRaw = Math.round(extractFloat(kv(/^(?:CRITICAL_ERRORS_COUNT|Критические ошибки)\s*:\s*(.+)$/i)));
  const errLines = getSection(/RECENT CRITICAL ERRORS|ОШИБКИ/i);
  const criticalErrorsCount = Math.max(errCountRaw, errLines.length);

  const startupRaw = getSection(/STARTUP|АВТОЗАГРУЗКА/i);
  const softwareRaw = getSection(/INSTALLED SOFTWARE|ПРОГРАММЫ|СОФТ/i);

  const installedGames: string[] = [];
  const startupItems: string[] = startupRaw.slice(0, 30);
  const flags: string[] = [];

  const allTextLower = text.toLowerCase();
  for (const w of whitelistApps) {
    if (w && allTextLower.includes(w.toLowerCase())) {
      flags.push(`Рабочий VPN для ИИ: ${w}`);
    }
  }

  for (const s of softwareRaw) {
    if (GAME_PATTERNS.some((p) => p.test(s))) {
      const short = s.slice(0, 60);
      if (!installedGames.includes(short) && installedGames.length < 25) {
        installedGames.push(short);
      }
    }
  }

  const batteryWearPct = bat.batteryWearPct ?? 0;
  const batteryCycles = bat.batteryCycles ?? 0;

  if (batteryWearPct >= 25) flags.push(`Повышенный износ АКБ (${batteryWearPct}%)`);
  if (ssdFreeGb > 0 && ssdFreeGb < 25) flags.push(`Мало места на SSD (${ssdFreeGb} ГБ)`);
  if (unsecuredAccount) flags.push('Учётная запись без пароля');
  if (defenderStatus === 'Defender выключен') flags.push('Антивирус отключён');
  if (smartWarning) flags.push('Предупреждение SMART диска');
  if (installedGames.length > 0) flags.push(`Игры / торренты: ${installedGames.length}`);

  const snippetParts = [text.slice(0, 9000)];
  if (batteryHtml) {
    snippetParts.push(
      `\n\n--- BATTERY SUMMARY ---\nModel: ${bat.model || '-'}\nHost: ${bat.hostname || '-'}\nWear: ${batteryWearPct}%\nCycles: ${batteryCycles}`,
    );
  }

  return {
    hostname,
    model,
    os,
    cpu,
    gpu,
    ramGb,
    diskTotalGb,
    ssdFreeGb,
    batteryWearPct,
    batteryCycles,
    powerOnline,
    defenderStatus,
    unsecuredAccount,
    smartWarning,
    criticalErrorsCount,
    installedGames,
    startupItems,
    flags: flags.slice(0, 20),
    rawReportSnippet: snippetParts.join('').slice(0, 12000),
    chassisType: guessChassisType(model, gpu),
  };
}

export function computePowerTier(ramGb: number, gpu: string, cpu: string): PowerTier {
  const gpuLower = gpu.toLowerCase();
  const cpuLower = cpu.toLowerCase();
  const hasDedicatedGpu = /rtx|gtx|radeon rx|quadro|arc a\d|mx\d{3}/.test(gpuLower);
  const strongCpu = /i7|i9|ryzen 7|ryzen 9|core ultra|i5-1[12345]\d{2}|ryzen 5 [5678]/.test(cpuLower);

  if ((ramGb >= 16 && (hasDedicatedGpu || strongCpu)) || hasDedicatedGpu && ramGb >= 12) {
    return 'strong';
  }
  if (ramGb >= 8) {
    return 'medium';
  }
  return 'weak';
}

export function computeCompatibility(ramGb: number, gpu: string, cpu: string, ssdFreeGb: number): Record<string, ProgramFit> {
  const tier = computePowerTier(ramGb, gpu, cpu);
  const lowDisk = ssdFreeGb > 0 && ssdFreeGb < 12;

  return {
    Scratch: 'great',
    Python: ramGb >= 8 ? 'great' : 'ok',
    Figma: ramGb >= 8 ? 'great' : 'ok',
    Minecraft: tier === 'strong' ? 'great' : tier === 'medium' ? 'ok' : 'slow',
    Roblox: lowDisk ? 'slow' : tier === 'strong' ? 'great' : tier === 'medium' ? 'ok' : 'slow',
    Blender: tier === 'strong' ? 'great' : tier === 'medium' ? 'ok' : 'slow',
    Unity: lowDisk ? 'slow' : tier === 'strong' ? 'great' : tier === 'medium' ? 'slow' : 'slow',
  };
}

export function evaluateHealthAndAdvice(
  data: {
    ramGb: number;
    ssdFreeGb: number;
    batteryWearPct: number;
    powerOnline: boolean;
    smartWarning: boolean;
    defenderStatus: string;
    unsecuredAccount: boolean;
    criticalErrorsCount: number;
    installedGames: string[];
    startupItems: string[];
    gpu: string;
    cpu: string;
    manualCheck: ManualCheck;
  },
  settings?: Pick<SchoolSettings, 'batteryWarnPct' | 'diskWarnGb'>,
): {
  autoHealthStatus: HealthStatus;
  powerTier: PowerTier;
  compatibility: Record<string, ProgramFit>;
  summaryShort: string;
  summaryMaster: string;
  actionsForCoord: string[];
  actionsForMaster: string[];
  upgradeAdvice: string;
} {
  const batteryWarn = settings?.batteryWarnPct ?? 25;
  const diskWarn = settings?.diskWarnGb ?? 25;
  const mc = data.manualCheck || DEFAULT_MANUAL_CHECK;

  const redReasons: string[] = [];
  const yellowReasons: string[] = [];
  const actionsForCoord: string[] = [];
  const actionsForMaster: string[] = [];

  if (data.smartWarning) {
    redReasons.push('ошибка SMART диска');
    actionsForMaster.push('Срочно сделать бэкап проектов и проверить/заменить SSD.');
  }
  if (!mc.chargerOk) {
    redReasons.push('проблема с зарядкой/питанием');
    actionsForMaster.push('Проверить блок питания и разъём зарядки.');
  }
  if (!mc.screenOk) {
    redReasons.push('неисправен экран');
    actionsForMaster.push('Диагностика матрицы / шлейфа дисплея.');
  }
  if (!mc.keyboardOk) {
    redReasons.push('проблема с клавиатурой');
    actionsForMaster.push('Проверить/заменить клавиатуру; временно подключить внешнюю USB.');
  }
  if (data.batteryWearPct >= 55) {
    redReasons.push(`критический износ АКБ (${data.batteryWearPct}%)`);
    actionsForMaster.push('Заменить аккумуляторную батарею.');
    actionsForCoord.push('Держать ноутбук подключённым к розетке на каждом уроке.');
  }
  if (data.criticalErrorsCount >= 10) {
    redReasons.push(`частые критические сбои Windows (${data.criticalErrorsCount})`);
    actionsForMaster.push('Проверить журнал событий Windows, драйверы и системные файлы (sfc/DISM).');
  }

  // Yellow checks
  if (data.batteryWearPct >= batteryWarn && data.batteryWearPct < 55) {
    yellowReasons.push(`износ АКБ ${data.batteryWearPct}%`);
    actionsForCoord.push('Желательно ставить ближе к розетке.');
  }
  if (!data.powerOnline && data.batteryWearPct >= 30) {
    yellowReasons.push('работает от изношенной батареи');
  }
  if (data.ssdFreeGb > 0 && data.ssdFreeGb < diskWarn) {
    yellowReasons.push(`мало места на SSD (${data.ssdFreeGb} ГБ)`);
    actionsForCoord.push('Запустите удалённую очистку TEMP и кэша или удалите старые загрузки.');
  }
  if (data.defenderStatus === 'Defender выключен') {
    yellowReasons.push('выключен антивирус Defender');
    actionsForCoord.push('Включить защиту Windows Defender и запустить быструю проверку.');
  }
  if (data.unsecuredAccount) {
    yellowReasons.push('учётная запись без пароля');
    actionsForCoord.push('Установить простой школьный пароль на учётную запись Windows.');
  }
  if (data.installedGames.length > 0) {
    yellowReasons.push(`лишние игры (${data.installedGames.length})`);
    actionsForCoord.push('Удалить посторонние игры и торренты.');
  }
  const bloatStartup = data.startupItems.filter((item) => BLOAT_STARTUP_PATTERNS.some((p) => p.test(item)));
  if (bloatStartup.length >= 2) {
    yellowReasons.push(`перегружена автозагрузка (${bloatStartup.length})`);
    actionsForCoord.push('Нажать «Ускорить автозагрузку» в разделе «Удалённые действия».');
  }
  if (!mc.usbOk || !mc.portsOk) {
    yellowReasons.push('замечание по USB/портам');
    actionsForMaster.push('Проверить и при необходимости перепаять проблемный порт.');
  }
  if (!mc.mouseOk || !mc.soundOk) {
    yellowReasons.push(!mc.mouseOk ? 'проблема с мышью' : 'нет звука');
    actionsForCoord.push(!mc.mouseOk ? 'Заменить мышку.' : 'Проверить драйвер звука и наушники.');
  }
  if (data.criticalErrorsCount > 0 && data.criticalErrorsCount < 10) {
    yellowReasons.push(`ошибки Windows (${data.criticalErrorsCount})`);
  }

  let autoHealthStatus: HealthStatus = 'green';
  if (redReasons.length > 0) autoHealthStatus = 'red';
  else if (yellowReasons.length > 0) autoHealthStatus = 'yellow';

  const powerTier = computePowerTier(data.ramGb, data.gpu, data.cpu);
  const compatibility = computeCompatibility(data.ramGb, data.gpu, data.cpu, data.ssdFreeGb);

  let summaryShort = 'Ноутбук в полном порядке — можно спокойно проводить уроки.';
  if (autoHealthStatus === 'red') {
    summaryShort = `Нужен ремонт или замена: ${redReasons.slice(0, 2).join(', ')}.`;
  } else if (autoHealthStatus === 'yellow') {
    summaryShort = `Работать можно, но обратите внимание: ${yellowReasons.slice(0, 2).join(', ')}.`;
  }

  const tierText = powerTier === 'strong' ? 'высокая (подходит Unity и Blender)' : powerTier === 'medium' ? 'средняя (Roblox, Figma, Python)' : 'базовая (Scratch, Python)';
  const summaryMaster = `Мощность: ${tierText}. ОЗУ ${data.ramGb || '?'} ГБ, свободно на диске ${data.ssdFreeGb || '?'} ГБ, износ АКБ ${data.batteryWearPct}%, сбоев (14д): ${data.criticalErrorsCount}, ${data.defenderStatus}. ${
    redReasons.length + yellowReasons.length > 0
      ? `Выявлено: ${[...redReasons, ...yellowReasons].join('; ')}.`
      : 'Критических аномалий не обнаружено.'
  }`;

  const upgrades: string[] = [];
  if (data.ramGb > 0 && data.ramGb < 8) upgrades.push('Добавить ОЗУ до 16 ГБ — даст самый заметный прирост скорости.');
  else if (data.ramGb >= 8 && data.ramGb < 16) upgrades.push('Расширение ОЗУ до 16 ГБ позволит комфортно вести Unity и Blender.');
  if (data.ssdFreeGb > 0 && data.ssdFreeGb < 30) upgrades.push('Поставить SSD на 512 ГБ (или освободить место под проекты).');
  if (data.batteryWearPct >= 35) upgrades.push('Планово заменить батарею для автономной работы без розеток.');
  const upgradeAdvice =
    upgrades.length > 0
      ? upgrades.join(' ')
      : 'Апгрейд сейчас не требуется — конфигурация хорошо закрывает задачи KIBERone.';

  return {
    autoHealthStatus,
    powerTier,
    compatibility,
    summaryShort,
    summaryMaster,
    actionsForCoord: actionsForCoord.slice(0, 12),
    actionsForMaster: actionsForMaster.slice(0, 12),
    upgradeAdvice,
  };
}

export function getNextLaptopCode(existingCodes: string[]): string {
  let maxNum = 0;
  for (const c of existingCodes) {
    const m = c.match(/NB-(\d+)/i);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `NB-${String(maxNum + 1).padStart(2, '0')}`;
}

export function formatManagerReport(laptop: LaptopRecord, locationName: string): string {
  const statusRu = laptop.healthStatus === 'green' ? 'Зелёная зона (готов)' : laptop.healthStatus === 'yellow' ? 'Жёлтая зона (внимание)' : 'Красная зона (нужен ремонт)';
  const usageRu = laptop.usageStatus === 'active' ? 'В работе' : laptop.usageStatus === 'reserve' ? 'В резерве' : 'В ремонте';
  return [
    `Отчёт по ноутбуку ${laptop.code} (${locationName})`,
    `Статус: ${statusRu} · ${usageRu}`,
    `Модель: ${laptop.model} (${laptop.hostname || '—'})`,
    laptop.identifyingMarks ? `Особые приметы: ${laptop.identifyingMarks}` : '',
    `Железо: ОЗУ ${laptop.ramGb} ГБ · SSD свободно ${laptop.ssdFreeGb} ГБ · Износ АКБ ${laptop.batteryWearPct}%`,
    `Вывод: ${laptop.summaryShort}`,
    laptop.actionsForCoord.length ? `Что сделать самим: ${laptop.actionsForCoord.join('; ')}` : '',
    laptop.actionsForMaster.length ? `Для мастера: ${laptop.actionsForMaster.join('; ')}` : '',
    laptop.rustdeskId ? `RustDesk ID: ${laptop.rustdeskId}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function exportLaptopsCsv(laptops: LaptopRecord[], locationMap: Record<LocationKey, string>): void {
  const header = ['Номер', 'Локация', 'Использование', 'Тех. статус', 'Имя ПК', 'Модель', 'Мощность', 'ОЗУ (ГБ)', 'Диск свободно (ГБ)', 'Износ АКБ %', 'Особые приметы', 'RustDesk ID', 'Вывод', 'Замечания'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = laptops.map((l) => [
    l.code,
    locationMap[l.locationKey],
    l.usageStatus === 'active' ? 'В работе' : l.usageStatus === 'reserve' ? 'В резерве' : 'В ремонте',
    l.healthStatus === 'green' ? 'Готов к уроку' : l.healthStatus === 'yellow' ? 'Внимание' : 'Нужен ремонт',
    l.hostname,
    l.model,
    l.powerTier === 'strong' ? 'Сильный' : l.powerTier === 'medium' ? 'Средний' : 'Слабый',
    l.ramGb,
    l.ssdFreeGb,
    l.batteryWearPct,
    l.identifyingMarks,
    l.rustdeskId,
    l.summaryShort,
    l.manualCheck?.notes || '',
  ]);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kiberone_laptops_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateAgentToken(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = 'kb_';
  const arr = new Uint8Array(24);
  crypto.getRandomValues(arr);
  for (let i = 0; i < arr.length; i++) {
    out += chars[arr[i] % chars.length];
  }
  return out;
}

export function getDemoSeedData(ownerId: string): {
  laptops: Array<Omit<LaptopRecord, 'id' | 'ownerId'>>;
  activities: Array<{ laptopCode: string; locationKey: LocationKey; appName: string; category: 'study' | 'browser' | 'game' | 'system'; minutes: number; date: string }>;
} {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const rawBase: Array<Omit<LaptopRecord, 'id' | 'ownerId'>> = [
    {
      code: 'NB-01',
      locationKey: 'pobeda',
      usageStatus: 'active',
      hostname: 'KIBER-BDM7RCE',
      rustdeskId: '418203914',
      chassisType: 'dark_office',
      identifyingMarks: 'Тёмно-серый корпус, на зарядке белая бирка «П1»',
      model: 'Lenovo ThinkPad E15 Gen 4',
      os: 'Windows 11 Pro 23H2',
      cpu: 'Intel Core i5-1235U',
      gpu: 'Intel Iris Xe Graphics',
      ramGb: 16,
      diskTotalGb: 512,
      ssdFreeGb: 142,
      batteryWearPct: 11,
      batteryCycles: 84,
      powerOnline: true,
      powerTier: 'strong',
      healthStatus: 'green',
      autoHealthStatus: 'green',
      manualOverrideReason: '',
      summaryShort: 'Ноутбук в полном порядке — можно спокойно проводить уроки, включая Roblox и Blender.',
      summaryMaster: 'Конфигурация 16 ГБ / Iris Xe / SSD 512 ГБ (свободно 142 ГБ). Износ АКБ 11% (84 цикла). Критических ошибок нет, FlClashX распознан как рабочий инструмент.',
      upgradeAdvice: 'Апгрейд сейчас не требуется — конфигурация с запасом закрывает учебный план.',
      defenderStatus: 'Defender активен',
      unsecuredAccount: false,
      smartWarning: false,
      criticalErrorsCount: 0,
      flags: ['Рабочий VPN для ИИ: FlClashX'],
      actionsForCoord: [],
      actionsForMaster: [],
      installedGames: [],
      startupItems: ['FlClashX', 'Windows Security'],
      compatibility: computeCompatibility(16, 'Intel Iris Xe', 'Intel Core i5-1235U', 142),
      manualCheck: { ...DEFAULT_MANUAL_CHECK, notes: 'Все порты плотные, мышь в комплекте.' },
      rawReportSnippet: '=== KIBERONE DIAGNOSTIC REPORT ===\nCOMPUTERNAME: KIBER-BDM7RCE\nMODEL: Lenovo ThinkPad E15 Gen 4\nRAM_GB: 16\nDISK_FREE_GB: 142\nDEFENDER_ENABLED: True\nFlClashX detected (Whitelisted AI VPN)',
      agentConnected: true,
      lastSeenAtIso: new Date(Date.now() - 4 * 60000).toISOString(),
      lastReportAtIso: new Date(Date.now() - 18 * 60000).toISOString(),
    },
    {
      code: 'NB-02',
      locationKey: 'pobeda',
      usageStatus: 'active',
      hostname: 'KIBER-POBEDA-02',
      rustdeskId: '502918344',
      chassisType: 'silver_ultrabook',
      identifyingMarks: 'Серебристый металл, маленькая наклейка робота справа',
      model: 'ASUS VivoBook 15 X1502',
      os: 'Windows 11 Home',
      cpu: 'Intel Core i3-1215U',
      gpu: 'Intel UHD Graphics',
      ramGb: 8,
      diskTotalGb: 256,
      ssdFreeGb: 18,
      batteryWearPct: 29,
      batteryCycles: 312,
      powerOnline: true,
      powerTier: 'medium',
      healthStatus: 'yellow',
      autoHealthStatus: 'yellow',
      manualOverrideReason: '',
      summaryShort: 'Работать можно, но мало места на SSD (18 ГБ) и повышен износ батареи (29%).',
      summaryMaster: 'SSD заполнен на 93% (осталось 18 ГБ), износ АКБ 29%, в автозагрузке найдены Steam и Discord. Рекомендуется очистка TEMP и удаление игр.',
      upgradeAdvice: 'Поставить SSD на 512 ГБ и добавить ОЗУ до 16 ГБ для комфортного Roblox Studio.',
      defenderStatus: 'Defender активен',
      unsecuredAccount: true,
      smartWarning: false,
      criticalErrorsCount: 2,
      flags: ['Рабочий VPN для ИИ: Koala-Clash', 'Мало места на SSD (18 ГБ)', 'Повышенный износ АКБ (29%)', 'Учётная запись без пароля'],
      actionsForCoord: ['Запустите удалённую очистку TEMP и кэша.', 'Нажмите «Ускорить автозагрузку».', 'Поставить школьный пароль на учётную запись.'],
      actionsForMaster: [],
      installedGames: ['Steam Client', 'TLauncher (Minecraft)'],
      startupItems: ['Steam | steam.exe -silent', 'Discord | Update.exe', 'Koala-Clash'],
      compatibility: computeCompatibility(8, 'Intel UHD', 'Intel Core i3-1215U', 18),
      manualCheck: { ...DEFAULT_MANUAL_CHECK, notes: 'Правый USB немного тугой, но работает.' },
      rawReportSnippet: '=== KIBERONE DIAGNOSTIC REPORT ===\nCOMPUTERNAME: KIBER-POBEDA-02\nMODEL: ASUS VivoBook 15 X1502\nRAM_GB: 8\nDISK_FREE_GB: 18\nPASSWORD_EMPTY: True',
      agentConnected: true,
      lastSeenAtIso: new Date(Date.now() - 25 * 60000).toISOString(),
      lastReportAtIso: new Date(Date.now() - 120 * 60000).toISOString(),
    },
    {
      code: 'NB-03',
      locationKey: 'mongora',
      usageStatus: 'active',
      hostname: 'KIBER-MONGORA-01',
      rustdeskId: '771934120',
      chassisType: 'black_gaming',
      identifyingMarks: 'Матовый чёрный корпус, тяжёлый блок питания с зелёной стяжкой',
      model: 'Acer Nitro 5 AN515-58',
      os: 'Windows 11 Pro',
      cpu: 'Intel Core i5-12500H',
      gpu: 'NVIDIA GeForce RTX 3050 Laptop',
      ramGb: 16,
      diskTotalGb: 512,
      ssdFreeGb: 215,
      batteryWearPct: 16,
      batteryCycles: 121,
      powerOnline: true,
      powerTier: 'strong',
      healthStatus: 'green',
      autoHealthStatus: 'green',
      manualOverrideReason: '',
      summaryShort: 'Самый сильный ноутбук класса — отлично тянет Unity, Blender и 3D-проекты.',
      summaryMaster: 'i5-12500H / RTX 3050 / 16 ГБ RAM / SSD 512 ГБ (215 ГБ свободно). SMART Healthy, Defender активен, критических сбоев 0.',
      upgradeAdvice: 'Апгрейд не требуется — оптимальная рабочая станция для старших модулей.',
      defenderStatus: 'Defender активен',
      unsecuredAccount: false,
      smartWarning: false,
      criticalErrorsCount: 0,
      flags: ['Рабочий VPN для ИИ: FlClashX'],
      actionsForCoord: [],
      actionsForMaster: [],
      installedGames: [],
      startupItems: ['NVIDIA Share', 'FlClashX'],
      compatibility: computeCompatibility(16, 'NVIDIA RTX 3050', 'Intel Core i5-12500H', 215),
      manualCheck: { ...DEFAULT_MANUAL_CHECK, notes: 'Выдан для модуля Unity / 3D.' },
      rawReportSnippet: '=== KIBERONE DIAGNOSTIC REPORT ===\nCOMPUTERNAME: KIBER-MONGORA-01\nMODEL: Acer Nitro 5 AN515-58\nGPU: NVIDIA GeForce RTX 3050\nRAM_GB: 16\nDISK_FREE_GB: 215',
      agentConnected: true,
      lastSeenAtIso: new Date(Date.now() - 2 * 60000).toISOString(),
      lastReportAtIso: new Date(Date.now() - 10 * 60000).toISOString(),
    },
    {
      code: 'NB-04',
      locationKey: 'mongora',
      usageStatus: 'repair',
      hostname: 'KIBER-MONGORA-07',
      rustdeskId: '',
      chassisType: 'light_compact',
      identifyingMarks: 'Светло-серый, небольшая потёртость на левом углу крышки',
      model: 'HP Laptop 15s-eq2',
      os: 'Windows 10 Home',
      cpu: 'AMD Ryzen 3 5300U',
      gpu: 'AMD Radeon Graphics',
      ramGb: 4,
      diskTotalGb: 256,
      ssdFreeGb: 39,
      batteryWearPct: 61,
      batteryCycles: 589,
      powerOnline: false,
      powerTier: 'weak',
      healthStatus: 'red',
      autoHealthStatus: 'red',
      manualOverrideReason: '',
      summaryShort: 'Нужен ремонт: критический износ АКБ (61%) и не работает разъём зарядки.',
      summaryMaster: '4 ГБ ОЗУ (узкое место), АКБ изношена на 61% (589 циклов), зафиксированы проблемы с зарядкой при осмотре и 12 ошибок питания в журнале.',
      upgradeAdvice: 'При ремонте имеет смысл заменить батарею и добавить планку ОЗУ до 8–16 ГБ.',
      defenderStatus: 'Defender выключен',
      unsecuredAccount: false,
      smartWarning: false,
      criticalErrorsCount: 12,
      flags: ['Критический износ АКБ (61%)', 'Антивирус отключён'],
      actionsForCoord: ['Держать в статусе «В ремонте» до возврата от мастера.'],
      actionsForMaster: ['Проверить разъём питания и блок зарядки.', 'Заменить аккумуляторную батарею.', 'Проверить журнал сбоев питания Windows.'],
      installedGames: [],
      startupItems: ['OneDrive'],
      compatibility: computeCompatibility(4, 'AMD Radeon Graphics', 'AMD Ryzen 3 5300U', 39),
      manualCheck: { ...DEFAULT_MANUAL_CHECK, chargerOk: false, usbOk: false, notes: 'Штекер зарядки отходит, левый USB не видит мышь.' },
      rawReportSnippet: '=== KIBERONE DIAGNOSTIC REPORT ===\nCOMPUTERNAME: KIBER-MONGORA-07\nMODEL: HP Laptop 15s-eq2\nRAM_GB: 4\nDISK_FREE_GB: 39\nCRITICAL_ERRORS_COUNT: 12',
      agentConnected: false,
      lastSeenAtIso: new Date(Date.now() - 3 * 86400000).toISOString(),
      lastReportAtIso: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      code: 'NB-05',
      locationKey: 'pobeda',
      usageStatus: 'reserve',
      hostname: 'KIBER-POBEDA-RES',
      rustdeskId: '634901288',
      chassisType: 'dark_office',
      identifyingMarks: 'Чёрный матовый Dell, лежит на верхней полке шкафа',
      model: 'Dell Latitude 5420',
      os: 'Windows 11 Pro',
      cpu: 'Intel Core i5-1135G7',
      gpu: 'Intel Iris Xe Graphics',
      ramGb: 8,
      diskTotalGb: 256,
      ssdFreeGb: 98,
      batteryWearPct: 19,
      batteryCycles: 145,
      powerOnline: true,
      powerTier: 'medium',
      healthStatus: 'green',
      autoHealthStatus: 'green',
      manualOverrideReason: '',
      summaryShort: 'Запасной ноутбук в полном порядке — готов выйти на замену в любой момент.',
      summaryMaster: 'Резервный Dell Latitude 5420, 8 ГБ RAM, свободно 98 ГБ, износ АКБ 19%. Замечаний нет.',
      upgradeAdvice: 'Можно добавить ещё 8 ГБ ОЗУ для перехода в категорию «Сильный».',
      defenderStatus: 'Defender активен',
      unsecuredAccount: false,
      smartWarning: false,
      criticalErrorsCount: 0,
      flags: [],
      actionsForCoord: [],
      actionsForMaster: [],
      installedGames: [],
      startupItems: ['Windows Security'],
      compatibility: computeCompatibility(8, 'Intel Iris Xe', 'Intel Core i5-1135G7', 98),
      manualCheck: { ...DEFAULT_MANUAL_CHECK, notes: 'Проверен и убран в резерв на случай замены.' },
      rawReportSnippet: '=== KIBERONE DIAGNOSTIC REPORT ===\nCOMPUTERNAME: KIBER-POBEDA-RES\nMODEL: Dell Latitude 5420\nRAM_GB: 8\nDISK_FREE_GB: 98',
      agentConnected: false,
      lastSeenAtIso: new Date(Date.now() - 2 * 86400000).toISOString(),
      lastReportAtIso: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
  ];

  void ownerId;
  return {
    laptops: rawBase,
    activities: [
      { laptopCode: 'NB-01', locationKey: 'pobeda', appName: 'Roblox Studio', category: 'study', minutes: 140, date: today },
      { laptopCode: 'NB-01', locationKey: 'pobeda', appName: 'VS Code (Python)', category: 'study', minutes: 95, date: today },
      { laptopCode: 'NB-01', locationKey: 'pobeda', appName: 'Chrome (Figma)', category: 'browser', minutes: 45, date: today },
      { laptopCode: 'NB-02', locationKey: 'pobeda', appName: 'Scratch', category: 'study', minutes: 80, date: today },
      { laptopCode: 'NB-02', locationKey: 'pobeda', appName: 'Steam / CS2', category: 'game', minutes: 35, date: today },
      { laptopCode: 'NB-02', locationKey: 'pobeda', appName: 'Chrome', category: 'browser', minutes: 50, date: yesterday },
      { laptopCode: 'NB-03', locationKey: 'mongora', appName: 'Unity', category: 'study', minutes: 165, date: today },
      { laptopCode: 'NB-03', locationKey: 'mongora', appName: 'Blender 3D', category: 'study', minutes: 110, date: yesterday },
      { laptopCode: 'NB-03', locationKey: 'mongora', appName: 'Figma', category: 'study', minutes: 40, date: yesterday },
    ],
  };
}
