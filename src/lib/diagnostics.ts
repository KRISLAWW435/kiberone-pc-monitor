import {
  type ChassisType,
  type CommandType,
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
  batteryChargePct?: number;
  batteryRuntimeMin?: number;
  batteryDead?: boolean;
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

export function formatBatteryRuntime(minutes?: number): string {
  if (minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) return '';
  const rounded = Math.round(minutes);
  if (rounded < 60) return `~${rounded} мин`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m > 0 ? `~${h} ч ${m} мин` : `~${h} ч`;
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
  estimatedFullLifeMin?: number;
} {
  if (!html) return {};
  const result: {
    model?: string;
    hostname?: string;
    batteryWearPct?: number;
    batteryCycles?: number;
    estimatedFullLifeMin?: number;
  } = {};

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

  // Extract "Battery life estimates" -> "Since OS install" -> AT FULL CHARGE (Active)
  const lifeSection = html.match(/Battery life estimates[\s\S]*?<table[\s\S]*?<\/table>/i)?.[0];
  if (lifeSection) {
    const rows = lifeSection.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const targetRow =
      rows.find((r) => /Since OS install|С момента установки/i.test(strip(r))) ||
      rows.find((r) => /\b\d+:\d{2}:\d{2}\b/.test(strip(r)));
    if (targetRow) {
      const hmMatch = strip(targetRow).match(/\b(\d{1,2}):(\d{2}):(\d{2})\b/);
      if (hmMatch) {
        const mins = Number(hmMatch[1]) * 60 + Number(hmMatch[2]);
        if (mins > 0 && mins <= 1440) {
          result.estimatedFullLifeMin = mins;
        }
      }
    }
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

  const chargePctStr = kv(/^(?:BATTERY_CHARGE_PCT|Заряд АКБ)\s*:\s*(.+)$/i);
  const chargePctNum = chargePctStr ? Math.round(extractFloat(chargePctStr)) : -1;
  const batteryChargePct = chargePctStr && chargePctNum >= 0 && chargePctNum <= 100 ? chargePctNum : undefined;

  const runtimeStr = kv(/^(?:BATTERY_RUNTIME_MIN|Время работы АКБ)\s*:\s*(.+)$/i);
  const runtimeNum = runtimeStr ? Math.round(extractFloat(runtimeStr)) : -1;
  const batteryRuntimeMin =
    runtimeStr && runtimeNum > 0 && runtimeNum <= 2000
      ? runtimeNum
      : bat.estimatedFullLifeMin;

  const batDeadStr = kv(/^(?:BATTERY_DEAD|АКБ неисправна)\s*:\s*(.+)$/i);
  const batPresentStr = kv(/^(?:BATTERY_PRESENT|АКБ обнаружена)\s*:\s*(.+)$/i);
  const explicitDead = /true|да|yes|1/i.test(batDeadStr);
  const explicitMissing = /false|нет|no|0/i.test(batPresentStr);
  const batteryDead =
    explicitDead ||
    explicitMissing ||
    (bat.estimatedFullLifeMin !== undefined && bat.estimatedFullLifeMin > 0 && bat.estimatedFullLifeMin < 15);

  if (batteryDead) flags.push('Батарея не держит заряд (0% от сети или отсутствует)');
  else if (batteryWearPct >= 25) flags.push(`Повышенный износ АКБ (${batteryWearPct}%)`);
  if (ssdFreeGb > 0 && ssdFreeGb < 25) flags.push(`Мало места на SSD (${ssdFreeGb} ГБ)`);
  if (unsecuredAccount) flags.push('Учётная запись без пароля');
  if (defenderStatus === 'Defender выключен') flags.push('Антивирус отключён');
  if (smartWarning) flags.push('Предупреждение SMART диска');
  if (installedGames.length > 0) flags.push(`Игры / торренты: ${installedGames.length}`);

  const snippetParts = [text.slice(0, 9000)];
  if (batteryHtml) {
    snippetParts.push(
      `\n\n--- BATTERY SUMMARY ---\nModel: ${bat.model || '-'}\nHost: ${bat.hostname || '-'}\nWear: ${batteryWearPct}%\nCycles: ${batteryCycles}${
        bat.estimatedFullLifeMin ? `\nObservedLife: ${formatBatteryRuntime(bat.estimatedFullLifeMin)}` : ''
      }`,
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
    batteryChargePct,
    batteryRuntimeMin,
    batteryDead: batteryDead || undefined,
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
    batteryChargePct?: number;
    batteryRuntimeMin?: number;
    batteryDead?: boolean;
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
    rawReportSnippet?: string;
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
  if (data.batteryDead) {
    redReasons.push('батарея не держит заряд (0% от сети)');
    actionsForMaster.push('Заменить аккумуляторную батарею (Windows показывает 0% от сети / не заряжается).');
    actionsForCoord.push('Без розетки ноутбук сразу выключится — до замены АКБ использовать только от сети.');
  } else if (data.batteryRuntimeMin !== undefined && data.batteryRuntimeMin > 0 && data.batteryRuntimeMin < 15) {
    redReasons.push(`батарея держит меньше ${data.batteryRuntimeMin} мин`);
    actionsForMaster.push('Заменить аккумуляторную батарею (критически малое время работы от АКБ).');
    actionsForCoord.push('Держать ноутбук подключённым к розетке на каждом уроке.');
  } else if (data.batteryWearPct >= 55) {
    redReasons.push(`критический износ АКБ (${data.batteryWearPct}%)`);
    actionsForMaster.push('Заменить аккумуляторную батарею.');
    actionsForCoord.push('Держать ноутбук подключённым к розетке на каждом уроке.');
  }

  const windowsErrs = translateWindowsErrors(data.rawReportSnippet);
  const powerLossCount = windowsErrs.filter((e) => /kernel-power/i.test(e.rawLine)).length;

  // Yellow checks (recoverable or preventive, no repair shop required)
  if (powerLossCount >= 3) {
    yellowReasons.push(`частые резкие выключения питания (${powerLossCount} раз за 14д)`);
    actionsForCoord.push('Проверьте ноутбук без розетки 10 секунд: если сразу гаснет, отметьте «Зарядка / держит батарею → Проблема» в чек-листе.');
    actionsForMaster.push('Проверить батарею под нагрузкой и цепь питания (частые Kernel-Power 41 в журнале).');
  } else if (data.criticalErrorsCount >= 10) {
    yellowReasons.push(`накопилось ${data.criticalErrorsCount} сбоев в журнале Windows`);
    actionsForCoord.push('Проверить, не зависает ли ноутбук на уроках, и при желании нажать «Проверка файлов Windows».');
    actionsForMaster.push('Посмотреть список ошибок Windows ниже и при частых зависаниях обновить драйверы.');
  } else if (data.criticalErrorsCount > 0) {
    yellowReasons.push(`мелкие фоновые ошибки Windows (${data.criticalErrorsCount})`);
  }
  if (data.batteryWearPct >= batteryWarn && data.batteryWearPct < 55) {
    yellowReasons.push(`батарея изношена на ${data.batteryWearPct}%`);
    actionsForCoord.push('Сажать ученика к розетке. Если без зарядки сразу тухнет — отметьте поломку батареи в чек-листе.');
  }
  if (!data.powerOnline && data.batteryWearPct >= 30) {
    yellowReasons.push('работает от изношенной батареи');
  }
  if (data.ssdFreeGb > 0 && data.ssdFreeGb < diskWarn) {
    yellowReasons.push(`мало места на диске (${data.ssdFreeGb} ГБ)`);
    actionsForCoord.push('Нажать «Очистить TEMP и кэш» прямо с сайта — освободит место без мастера.');
  }
  if (data.defenderStatus === 'Defender выключен') {
    yellowReasons.push('выключен антивирус Defender');
    actionsForCoord.push('Нажать «Проверка антивирусом» с сайта или включить защиту в Windows.');
  }
  if (data.unsecuredAccount) {
    yellowReasons.push('вход в Windows без пароля');
    actionsForCoord.push('Поставить простой школьный пароль на учётную запись.');
  }
  if (data.installedGames.length > 0) {
    yellowReasons.push(`найдены лишние игры (${data.installedGames.length})`);
    actionsForCoord.push('Удалить посторонние игры, чтобы не забивали память.');
  }
  const bloatStartup = data.startupItems.filter((item) => BLOAT_STARTUP_PATTERNS.some((p) => p.test(item)));
  if (bloatStartup.length >= 2) {
    yellowReasons.push(`лишние программы в автозагрузке (${bloatStartup.length})`);
    actionsForCoord.push('Нажать «Ускорить автозагрузку» на вкладке «Удалённые действия».');
  }
  if (!mc.usbOk || !mc.portsOk) {
    yellowReasons.push('замечание по USB/портам');
    actionsForMaster.push('Проверить и при необходимости перепаять проблемный порт.');
  }
  if (!mc.mouseOk || !mc.soundOk) {
    yellowReasons.push(!mc.mouseOk ? 'проблема с мышью' : 'нет звука');
    actionsForCoord.push(!mc.mouseOk ? 'Подключить другую мышку.' : 'Проверить наушники и громкость в системе.');
  }

  let autoHealthStatus: HealthStatus = 'green';
  if (redReasons.length > 0) autoHealthStatus = 'red';
  else if (yellowReasons.length > 0) autoHealthStatus = 'yellow';

  const powerTier = computePowerTier(data.ramGb, data.gpu, data.cpu);
  const compatibility = computeCompatibility(data.ramGb, data.gpu, data.cpu, data.ssdFreeGb);

  let summaryShort = 'Всё работает исправно — ноутбук полностью готов к урокам, ничего делать не нужно.';
  if (autoHealthStatus === 'red') {
    summaryShort = `Нужен ремонт у мастера: ${redReasons.slice(0, 2).join(', ')}. Остальные узлы в порядке, но до починки лучше отложить в резерв/ремонт.`;
  } else if (autoHealthStatus === 'yellow') {
    const hasWearOrPowerWarning = data.batteryWearPct >= batteryWarn || powerLossCount >= 3 || !mc.usbOk || !mc.portsOk;
    if (powerLossCount >= 3) {
      summaryShort = `Ноутбук работает, но есть частые резкие выключения (${yellowReasons.slice(0, 2).join(', ')}). Проверьте без розетки: если сразу гаснет — отметьте поломку батареи в чек-листе.`;
    } else if (hasWearOrPowerWarning) {
      summaryShort = `Ноутбук рабочий от сети, но требует внимания: ${yellowReasons.slice(0, 2).join(', ')}. Программные мелочи можно поправить самим; если без розетки сразу гаснет — отметьте это в чек-листе.`;
    } else {
      summaryShort = `Ноутбук рабочий, нести в ремонт не нужно. На что обратить внимание: ${yellowReasons.slice(0, 2).join(', ')} — это можно поправить самостоятельно.`;
    }
  }

  const tierText = powerTier === 'strong' ? 'высокая (подходит Unity и Blender)' : powerTier === 'medium' ? 'средняя (Roblox, Figma, Python)' : 'базовая (Scratch, Python)';
  const summaryMaster = `Мощность: ${tierText}. ОЗУ ${data.ramGb || '?'} ГБ, свободно на диске ${data.ssdFreeGb || '?'} ГБ, износ АКБ ${data.batteryWearPct}%, сбоев (14д): ${data.criticalErrorsCount}, ${data.defenderStatus}. ${
    redReasons.length + yellowReasons.length > 0
      ? `Выявлено: ${[...redReasons, ...yellowReasons].join('; ')}.`
      : 'Критических аномалий не обнаружено.'
  }`;

  const upgrades: string[] = [];
  if (data.ramGb > 0 && data.ramGb < 8) upgrades.push('Добавить оперативную память до 16 ГБ — ноутбук станет работать заметно быстрее.');
  else if (data.ramGb >= 8 && data.ramGb < 16) upgrades.push('Расширение ОЗУ до 16 ГБ позволит комфортно вести Unity и Blender.');
  if (data.ssdFreeGb > 0 && data.ssdFreeGb < 30) upgrades.push('Поставить SSD на 512 ГБ (или освободить место от старых проектов).');
  if (data.batteryWearPct >= 35) upgrades.push('При случае заменить батарею, чтобы ноутбук дольше жил без розетки.');
  const upgradeAdvice =
    upgrades.length > 0
      ? upgrades.join(' ')
      : 'Апгрейд сейчас не требуется — ноутбук уверенно справляется с учебными программами.';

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

export interface TranslatedSystemError {
  rawLine: string;
  timestamp: string;
  source: string;
  titleRu: string;
  explanationRu: string;
  canSelfFix: boolean;
}

export function translateWindowsErrors(rawReportSnippet?: string): TranslatedSystemError[] {
  if (!rawReportSnippet) return [];
  const lines = rawReportSnippet.split(/\r?\n/);
  const errLines: string[] = [];
  let inErrors = false;
  for (const line of lines) {
    const t = line.trim();
    if (/^===/.test(t)) {
      if (inErrors) break;
      if (/RECENT CRITICAL ERRORS|ОШИБКИ/i.test(t)) inErrors = true;
      continue;
    }
    if (inErrors && t) errLines.push(t);
  }

  return errLines.slice(0, 15).map((raw) => {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+\[([^\]]+)\]\s*(.*)$/);
    const timestamp = m ? m[1] : '';
    const source = m ? m[2] : 'Windows';
    const msg = m ? m[3] : raw;
    const combined = `${source} ${msg}`.toLowerCase();

    let titleRu = 'Фоновый сбой Windows';
    let explanationRu = 'Обычная программная ошибка Windows. Если компьютер не зависает на уроках, ремонт не нужен — помогает кнопка «Проверка файлов Windows».';
    let canSelfFix = true;

    if (/kernel-power|неждан|unexpected|reboot|перезагрузил|выключил/i.test(combined)) {
      titleRu = 'Резкое выключение или потеря питания';
      explanationRu = 'Ноутбук резко потерял питание: выключили кнопкой, сел до нуля ИЛИ батарея не держит нагрузку без розетки. Если тухнет при отключении зарядки — нужна замена АКБ у мастера.';
      canSelfFix = false;
    } else if (/disk|ntfs|storahci|nvme|volsnap|bad block|диск/i.test(combined)) {
      titleRu = 'Ошибка чтения или записи диска';
      explanationRu = 'Windows с трудом прочитала данные с накопителя. Если ошибка повторяется часто — лучше проверить SSD у мастера.';
      canSelfFix = false;
    } else if (/display|nvlddmkm|amdkmdag|igfx|dwm|видео|график/i.test(combined)) {
      titleRu = 'Сбой драйвера экрана';
      explanationRu = 'На секунду подвисала или моргала картинка из-за видеодрайвера. Ремонт не требуется, можно обновить драйвер.';
      canSelfFix = true;
    } else if (/netwtw|wlan|tcpip|dns|rtwlane|e1d|сеть|wi-fi/i.test(combined)) {
      titleRu = 'Кратковременный сбой Wi-Fi или сети';
      explanationRu = 'Пропадал интернет или сбились настройки сети. Исправляется кнопкой «Сбросить сеть и DNS».';
      canSelfFix = true;
    } else if (/whea|thermal|acpi|battery|перегрев|hardware/i.test(combined)) {
      titleRu = 'Предупреждение по питанию или нагреву';
      explanationRu = 'Датчик зафиксировал перегрев или скачок питания. Проверьте, чтобы ноутбук стоял на ровном столе и зарядка сидела плотно.';
      canSelfFix = false;
    } else if (/service control manager|dcom|distributedcom|update|trustedinstaller|служб/i.test(combined)) {
      titleRu = 'Задержка фоновой службы или обновления';
      explanationRu = 'Одна из служебных программ Windows запустилась с задержкой. На уроки это не влияет и ремонта не требует.';
      canSelfFix = true;
    }

    return {
      rawLine: raw,
      timestamp,
      source,
      titleRu,
      explanationRu,
      canSelfFix,
    };
  });
}

export interface SubsystemDiagnostic {
  key: 'battery' | 'disk' | 'system' | 'security' | 'performance' | 'hardware';
  title: string;
  status: 'ok' | 'warn' | 'error';
  shortBadge: string;
  humanSummary: string;
  advice: string;
  fixMode: 'none' | 'self' | 'master';
  recommendedCommand?: CommandType;
  recommendedCommandLabel?: string;
}

export function buildLaptopDiagnosticsBreakdown(
  laptop: LaptopRecord,
  settings?: Pick<SchoolSettings, 'batteryWarnPct' | 'diskWarnGb'>,
): {
  cardNodes: SubsystemDiagnostic[];
  allNodes: SubsystemDiagnostic[];
  windowsErrors: TranslatedSystemError[];
  overallFixMode: 'ok' | 'self' | 'master';
} {
  const batteryWarn = settings?.batteryWarnPct ?? 25;
  const diskWarn = settings?.diskWarnGb ?? 25;
  const mc = laptop.manualCheck || DEFAULT_MANUAL_CHECK;
  const windowsErrors = translateWindowsErrors(laptop.rawReportSnippet);

  // 1. Battery
  const runtimeLabel = formatBatteryRuntime(laptop.batteryRuntimeMin);
  let battery: SubsystemDiagnostic;
  if (!mc.chargerOk || laptop.batteryDead) {
    battery = {
      key: 'battery',
      title: 'Батарея и питание',
      status: 'error',
      shortBadge: laptop.batteryChargePct === 0 ? '0% / АКБ !' : 'Не держит',
      humanSummary: laptop.batteryDead
        ? `Агент зафиксировал мёртвую батарею: ${laptop.batteryChargePct !== undefined ? `${laptop.batteryChargePct}% заряда при питании от сети (не заряжается)` : 'аккумулятор не определяется'}${laptop.batteryWearPct ? `, хотя по датчику износ ${laptop.batteryWearPct}%` : ''}.`
        : `При осмотре отмечена поломка питания или батареи (выключается без розетки), даже если датчик показывает ${laptop.batteryWearPct}%.`,
      advice: 'Отдайте мастеру на замену батареи или проверку разъёма питания. Программно это не чинится.',
      fixMode: 'master',
    };
  } else if (laptop.batteryWearPct >= 55 || (laptop.batteryRuntimeMin !== undefined && laptop.batteryRuntimeMin > 0 && laptop.batteryRuntimeMin < 15)) {
    battery = {
      key: 'battery',
      title: 'Батарея и питание',
      status: 'error',
      shortBadge: `−${laptop.batteryWearPct}%`,
      humanSummary: `Сильный износ аккумулятора (${laptop.batteryWearPct}%${laptop.batteryCycles ? `, ${laptop.batteryCycles} циклов` : ''})${runtimeLabel ? ` · держит ${runtimeLabel}` : ''}. Быстро садится без розетки.`,
      advice: 'Пора заменить аккумулятор у мастера; пока ноутбук может работать только от розетки.',
      fixMode: 'master',
    };
  } else if (laptop.batteryWearPct >= batteryWarn) {
    battery = {
      key: 'battery',
      title: 'Батарея и питание',
      status: 'warn',
      shortBadge: `−${laptop.batteryWearPct}%`,
      humanSummary: `Износ по датчику Windows ${laptop.batteryWearPct}%${laptop.batteryChargePct !== undefined ? ` · сейчас заряд ${laptop.batteryChargePct}%` : ''}${runtimeLabel ? ` · оценка работы: ${runtimeLabel}` : ''}. Иногда при таком показателе у старой батареи уже слабая ячейка и ноутбук может тухнуть без розетки.`,
      advice: 'Проверьте без розетки 10 секунд: если держит — работайте у розетки; если сразу выключается, отметьте «Зарядка / держит батарею → Проблема» в чек-листе.',
      fixMode: 'self',
    };
  } else {
    battery = {
      key: 'battery',
      title: 'Батарея и питание',
      status: 'ok',
      shortBadge: `−${laptop.batteryWearPct}%`,
      humanSummary: `Аккумулятор по датчику в норме (износ ${laptop.batteryWearPct}%)${laptop.batteryChargePct !== undefined ? ` · заряд ${laptop.batteryChargePct}%` : ''}${runtimeLabel ? ` · держит ${runtimeLabel}` : ''}. ${laptop.powerOnline ? 'Сейчас подключён к сети.' : 'Работает от батареи.'}`,
      advice: 'Если держит заряд без розетки — всё отлично. Если сразу выключается — отметьте это в чек-листе осмотра.',
      fixMode: 'none',
    };
  }

  // 2. Disk SSD
  let disk: SubsystemDiagnostic;
  if (laptop.smartWarning) {
    disk = {
      key: 'disk',
      title: 'Накопитель SSD',
      status: 'error',
      shortBadge: 'SMART !',
      humanSummary: 'Накопитель подаёт сигнал о скорой поломке (SMART). Есть риск потери файлов.',
      advice: 'Срочно скопируйте проекты учеников и отдайте ноутбук мастеру на замену SSD.',
      fixMode: 'master',
    };
  } else if (laptop.ssdFreeGb > 0 && laptop.ssdFreeGb < diskWarn) {
    disk = {
      key: 'disk',
      title: 'Накопитель SSD',
      status: 'warn',
      shortBadge: `${laptop.ssdFreeGb} ГБ`,
      humanSummary: `Осталось мало места на диске (${laptop.ssdFreeGb} ГБ${laptop.diskTotalGb ? ` из ${laptop.diskTotalGb} ГБ` : ''}). Программы могут подтормаживать.`,
      advice: 'Можно поправить самим в один клик — очистить временные файлы и корзину с сайта.',
      fixMode: 'self',
      recommendedCommand: 'clean_temp',
      recommendedCommandLabel: 'Очистить диск с сайта',
    };
  } else {
    disk = {
      key: 'disk',
      title: 'Накопитель SSD',
      status: 'ok',
      shortBadge: laptop.ssdFreeGb ? `${laptop.ssdFreeGb} ГБ` : 'ОК',
      humanSummary: laptop.ssdFreeGb
        ? `Диск исправен, свободно ${laptop.ssdFreeGb} ГБ${laptop.diskTotalGb ? ` из ${laptop.diskTotalGb} ГБ` : ''}. Места под проекты хватает.`
        : 'Проблем с диском не зафиксировано.',
      advice: 'Всё в порядке.',
      fixMode: 'none',
    };
  }

  // 3. System stability (errors + startup bloat + games)
  const bloatStartup = (laptop.startupItems || []).filter((item) => BLOAT_STARTUP_PATTERNS.some((p) => p.test(item)));
  const hasSeriousDiskErr = windowsErrors.some((e) => !e.canSelfFix);
  const powerLossCount = windowsErrors.filter((e) => /kernel-power/i.test(e.rawLine)).length;
  let system: SubsystemDiagnostic;
  if (laptop.criticalErrorsCount >= 10 || powerLossCount >= 3) {
    system = {
      key: 'system',
      title: 'Стабильность Windows',
      status: 'warn',
      shortBadge: `${laptop.criticalErrorsCount} сб.`,
      humanSummary:
        powerLossCount >= 3
          ? `В журнале Windows зафиксировано ${powerLossCount} резких выключений питания (Kernel-Power) — это бывает, если ноутбук сам гаснет без розетки.`
          : `В журнале Windows за 2 недели записано ${laptop.criticalErrorsCount} сбоев${windowsErrors[0] ? ` (чаще всего: ${windowsErrors[0].titleRu.toLowerCase()})` : ''}.`,
      advice:
        powerLossCount >= 3
          ? 'Отсоедините зарядку на 10 секунд: если ноутбук сразу выключается — батарея не держит нагрузку (отметьте это в чек-листе, нужен мастер).'
          : hasSeriousDiskErr
            ? 'Если ноутбук подвисает на уроках — покажите список ошибок ниже мастеру; иначе можно нажать «Проверка файлов Windows».'
            : 'В ремонт нести не нужно. Если ученики не жалуются на вылеты, просто проведите проверку файлов Windows с сайта.',
      fixMode: powerLossCount >= 3 ? 'master' : 'self',
      recommendedCommand: 'check_system_files',
      recommendedCommandLabel: 'Проверить файлы Windows',
    };
  } else if (laptop.criticalErrorsCount > 0 || bloatStartup.length >= 2 || laptop.installedGames.length > 0) {
    const bits: string[] = [];
    if (laptop.criticalErrorsCount > 0) bits.push(`${laptop.criticalErrorsCount} мелких сбоев Windows`);
    if (bloatStartup.length >= 2) bits.push(`перегружена автозагрузка (${bloatStartup.length})`);
    if (laptop.installedGames.length > 0) bits.push(`лишние игры (${laptop.installedGames.length})`);
    system = {
      key: 'system',
      title: 'Стабильность Windows',
      status: 'warn',
      shortBadge: laptop.criticalErrorsCount > 0 ? `${laptop.criticalErrorsCount} сб.` : 'Опт.',
      humanSummary: `Система работает, но замечено: ${bits.join(', ')}. Это не поломка.`,
      advice:
        bloatStartup.length >= 2
          ? 'Можно ускорить загрузку Windows кнопкой с сайта или удалить лишние игры.'
          : 'Ноутбук можно спокойно выдавать на урок; при случае очистите лишнее сами.',
      fixMode: 'self',
      recommendedCommand: bloatStartup.length >= 2 ? 'trim_startup' : undefined,
      recommendedCommandLabel: bloatStartup.length >= 2 ? 'Ускорить автозагрузку' : undefined,
    };
  } else {
    system = {
      key: 'system',
      title: 'Стабильность Windows',
      status: 'ok',
      shortBadge: '0 сб.',
      humanSummary: 'Критических ошибок Windows и тормозов автозагрузки не найдено.',
      advice: 'Система работает стабильно, ничего настраивать не нужно.',
      fixMode: 'none',
    };
  }

  // 4. Security (Defender + password)
  let security: SubsystemDiagnostic;
  if (laptop.defenderStatus === 'Defender выключен') {
    security = {
      key: 'security',
      title: 'Защита и безопасность',
      status: 'warn',
      shortBadge: 'Выкл.',
      humanSummary: 'Встроенный антивирус Windows Defender отключён — детские флешки и загрузки не проверяются.',
      advice: 'Можно исправить самим: запустите проверку антивирусом с сайта или включите «Безопасность Windows».',
      fixMode: 'self',
      recommendedCommand: 'defender_quick_scan',
      recommendedCommandLabel: 'Проверить антивирусом',
    };
  } else if (laptop.unsecuredAccount) {
    security = {
      key: 'security',
      title: 'Защита и безопасность',
      status: 'warn',
      shortBadge: 'Без пар.',
      humanSummary: 'Антивирус работает, но на учётной записи Windows не стоит пароль.',
      advice: 'В ремонт не нужно — при желании задайте простой школьный пароль.',
      fixMode: 'self',
    };
  } else {
    security = {
      key: 'security',
      title: 'Защита и безопасность',
      status: 'ok',
      shortBadge: laptop.defenderStatus === 'Defender активен' ? 'Защита ОК' : 'ОК',
      humanSummary:
        laptop.defenderStatus === 'Defender активен'
          ? 'Антивирус Windows Defender включён и защищает систему.'
          : 'Замечаний по защите нет.',
      advice: 'Всё в порядке.',
      fixMode: 'none',
    };
  }

  // 5. Performance / RAM
  const tierLabel =
    laptop.powerTier === 'strong'
      ? 'Мощный — легко тянет даже Unity и Blender 3D'
      : laptop.powerTier === 'medium'
        ? 'Средний — хорошо подходит для Scratch, Python, Figma и Roblox'
        : 'Базовый — лучше ставить на Scratch, Python и веб-дизайн в браузере';
  const performance: SubsystemDiagnostic = {
    key: 'performance',
    title: 'Память и учебные программы',
    status: laptop.ramGb > 0 && laptop.ramGb < 8 ? 'warn' : 'ok',
    shortBadge: laptop.ramGb ? `${laptop.ramGb} ГБ` : '—',
    humanSummary: `${tierLabel}. Оперативной памяти: ${laptop.ramGb || '?'} ГБ.`,
    advice:
      laptop.ramGb > 0 && laptop.ramGb < 8
        ? 'Это особенность комплектации (не поломка). Для тяжёлых 3D-курсов берите более мощный ноутбук.'
        : 'Подходит для занятий по расписанию без доработок.',
    fixMode: 'none',
  };

  // 6. Hardware physical check
  const brokenHard: string[] = [];
  const minorHard: string[] = [];
  if (!mc.screenOk) brokenHard.push('экран');
  if (!mc.keyboardOk) brokenHard.push('клавиатура');
  if (!mc.chargerOk) brokenHard.push('зарядка / гнездо питания');
  if (!mc.usbOk) minorHard.push('USB-порты');
  if (!mc.portsOk) minorHard.push('HDMI / прочие порты');
  if (!mc.mouseOk) minorHard.push('мышь');
  if (!mc.soundOk) minorHard.push('звук / наушники');

  let hardware: SubsystemDiagnostic;
  if (brokenHard.length > 0) {
    hardware = {
      key: 'hardware',
      title: 'Корпус, экран, клавиатура и порты',
      status: 'error',
      shortBadge: 'Поломка',
      humanSummary: `При осмотре отмечена поломка: ${brokenHard.join(', ')}.`,
      advice: 'Самостоятельно не починить — нужно передать ноутбук мастеру в ремонт.',
      fixMode: 'master',
    };
  } else if (minorHard.length > 0) {
    hardware = {
      key: 'hardware',
      title: 'Корпус, экран, клавиатура и порты',
      status: 'warn',
      shortBadge: 'Осмотр',
      humanSummary: `Основные детали работают, но есть замечание: ${minorHard.join(', ')}.`,
      advice: 'Проверьте замену мышки/наушников или свободный USB-разъём; если порт расшатан — покажите мастеру.',
      fixMode: 'self',
    };
  } else {
    hardware = {
      key: 'hardware',
      title: 'Корпус, экран, клавиатура и порты',
      status: 'ok',
      shortBadge: 'Исправно',
      humanSummary: 'Экран, клавиатура, зарядка, мышь, звук и USB-порты отмечены как исправные.',
      advice: 'Всё работает нормально.',
      fixMode: 'none',
    };
  }

  const cardNodes = [battery, disk, system, security];
  const allNodes = [battery, disk, system, security, performance, hardware];
  const overallFixMode: 'ok' | 'self' | 'master' = allNodes.some((n) => n.fixMode === 'master' || n.status === 'error')
    ? 'master'
    : allNodes.some((n) => n.status === 'warn' || n.fixMode === 'self')
      ? 'self'
      : 'ok';

  return { cardNodes, allNodes, windowsErrors, overallFixMode };
}

export function getNextLaptopCode(existingCodes: string[], prefix = 'NB'): string {
  const safePrefix = prefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'NB';
  const re = new RegExp(`^${safePrefix}-(\\d+)`, 'i');
  let maxNum = 0;
  for (const c of existingCodes) {
    const m = c.match(re);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${safePrefix}-${String(maxNum + 1).padStart(2, '0')}`;
}

const SOFTWARE_NOISE_PATTERNS = [
  /visual c\+\+/i,
  /redistributable/i,
  /\.net (framework|runtime|desktop|sdk)/i,
  /windows sdk/i,
  /update for /i,
  /security update/i,
  /\bkb\d{5,}/i,
  /driver package/i,
  /vulkan runtime/i,
  /webview2/i,
  /app installer/i,
  /directx/i,
  /intel\(r\) (management|chipset|serial|rapid)/i,
  /realtek high definition/i,
  /hotfix/i,
  /language pack/i,
  /mui/i,
];

export function extractInstalledSoftwareList(
  rawReportSnippet?: string,
  extraGames: string[] = [],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (name: string) => {
    const clean = name.trim().slice(0, 80);
    if (!clean || clean.length < 2) return;
    if (SOFTWARE_NOISE_PATTERNS.some((p) => p.test(clean))) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  for (const g of extraGames) pushUnique(g);

  if (rawReportSnippet) {
    const lines = rawReportSnippet.split(/\r?\n/);
    let inSection = false;
    for (const raw of lines) {
      const t = raw.trim();
      if (/^===/.test(t)) {
        if (inSection) break;
        if (/INSTALLED SOFTWARE|ПРОГРАММЫ|СОФТ/i.test(t)) inSection = true;
        continue;
      }
      if (inSection && t) pushUnique(t);
    }
  }

  return result.sort((a, b) => a.localeCompare(b, 'ru'));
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
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildAiPromptForLaptop(
  laptop: LaptopRecord,
  locationName: string,
  whitelistApps: string[] = DEFAULT_WHITELIST,
): string {
  const statusRu =
    laptop.healthStatus === 'green'
      ? 'Готов к уроку'
      : laptop.healthStatus === 'yellow'
        ? 'Нужно внимание'
        : 'Нужен ремонт';
  const autoStatusRu =
    laptop.autoHealthStatus === 'green'
      ? 'Готов к уроку'
      : laptop.autoHealthStatus === 'yellow'
        ? 'Нужно внимание'
        : 'Нужен ремонт';
  const usageRu =
    laptop.usageStatus === 'active'
      ? 'В работе'
      : laptop.usageStatus === 'reserve'
        ? 'В резерве'
        : 'В ремонте';

  const check = laptop.manualCheck || DEFAULT_MANUAL_CHECK;
  const physicalIssues: string[] = [];
  if (!check.usbOk) physicalIssues.push('USB-порты');
  if (!check.portsOk) physicalIssues.push('HDMI/порты');
  if (!check.keyboardOk) physicalIssues.push('клавиатура');
  if (!check.mouseOk) physicalIssues.push('мышь/тачпад');
  if (!check.chargerOk) physicalIssues.push('зарядка/гнездо');
  if (!check.screenOk) physicalIssues.push('экран');
  if (!check.soundOk) physicalIssues.push('звук');

  const safeApps = whitelistApps.length > 0 ? whitelistApps : DEFAULT_WHITELIST;
  const rawExcerpt = (laptop.rawReportSnippet || '').trim().slice(0, 5500);

  const lines = [
    'Ты — опытный системный администратор и заботливый тех-помощник детской школы программирования KIBERone.',
    'Разбери приложенную диагностику школьного ноутбука и ответь простым, понятным обычному человеку (не программисту) языком.',
    '',
    'Структура ответа:',
    '1. Можно ли выдавать ноутбук ученику на урок прямо сейчас (и нужна ли обязательная розетка)?',
    '2. Что мы можем исправить сами на месте (пошагово простыми словами), а с чем точно нужно нести к мастеру в ремонт?',
    '3. Разбор проблем: критические сбои Windows (опасны ли они), износ батареи, место на SSD, защита и лишние программы/игры в автозагрузке.',
    '4. Есть ли смысл в апгрейде (добавить ОЗУ, поменять SSD или батарею) именно для этой модели.',
    '',
    `ВАЖНО: Программы из белого списка (${safeApps.join(', ')}) — это наши разрешённые рабочие инструменты (учебный VPN и сервисы), НЕ считай их угрозой или вирусом.`,
    '',
    '=== ДАННЫЕ НОУТБУКА ===',
    `Код и локация: ${laptop.code} (${locationName}) · Статус использования: ${usageRu}`,
    `Оценка в базе: ${statusRu}${
      laptop.manualOverrideReason && laptop.healthStatus !== laptop.autoHealthStatus
        ? ` (указана вручную: "${laptop.manualOverrideReason}"; автооценка системы: ${autoStatusRu})`
        : ''
    }`,
    `Модель: ${laptop.model || 'Не указана'} | Имя ПК: ${laptop.hostname || '—'}`,
    `ОС: ${laptop.os || '—'}`,
    `Процессор (CPU): ${laptop.cpu || '—'}`,
    `Видеокарта (GPU): ${laptop.gpu || '—'}`,
    `Оперативная память (ОЗУ): ${laptop.ramGb} ГБ`,
    `Диск SSD/HDD: свободно ${laptop.ssdFreeGb} ГБ из ${laptop.diskTotalGb || '?'} ГБ`,
    `Батарея: износ ${laptop.batteryWearPct}%, циклов: ${laptop.batteryCycles || 0}${laptop.batteryChargePct !== undefined ? `, текущий заряд: ${laptop.batteryChargePct}%` : ''}${laptop.batteryRuntimeMin ? `, расчётное время работы: ${formatBatteryRuntime(laptop.batteryRuntimeMin)}` : ''}${laptop.batteryDead ? ' (АКБ мертва / не держит от сети)' : ''}, питание от сети: ${laptop.powerOnline ? 'подключено' : 'от батареи'}`,
    `SMART диска: ${laptop.smartWarning ? 'ЕСТЬ ПРЕДУПРЕЖДЕНИЕ SMART (риск отказа диска)' : 'В норме'}`,
    `Защита Windows Defender: ${laptop.defenderStatus || 'Нет данных'}`,
    `Учётная запись без пароля: ${laptop.unsecuredAccount ? 'Да' : 'Нет'}`,
    `Сбои Windows за 14 дней: ${laptop.criticalErrorsCount}`,
    `Физический осмотр: ${physicalIssues.length > 0 ? `есть замечания — ${physicalIssues.join(', ')}` : 'всё исправно'}`,
    check.notes ? `Заметки по осмотру: ${check.notes}` : '',
    laptop.identifyingMarks ? `Особые приметы: ${laptop.identifyingMarks}` : '',
    laptop.installedGames.length > 0 ? `Игры / торренты: ${laptop.installedGames.join(', ')}` : '',
    laptop.startupItems.length > 0 ? `Автозагрузка (${laptop.startupItems.length}): ${laptop.startupItems.slice(0, 25).join(', ')}` : '',
    laptop.flags.length > 0 ? `Обнаруженные флаги: ${laptop.flags.join('; ')}` : '',
  ].filter(Boolean);

  if (rawExcerpt) {
    lines.push('', '=== ФРАГМЕНТ СЫРОГО ОТЧЁТА И ЖУРНАЛА ОШИБОК ===', rawExcerpt);
  }

  return lines.join('\n');
}

export function exportLaptopsCsv(laptops: LaptopRecord[], locationMap: Record<LocationKey, string>): void {
  const header = ['Номер', 'Локация', 'Использование', 'Тех. статус', 'Имя ПК', 'Модель', 'Мощность', 'ОЗУ (ГБ)', 'Диск свободно (ГБ)', 'Износ АКБ %', 'Особые приметы', 'Вывод', 'Замечания'];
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
  activities: Array<{
    laptopCode: string;
    locationKey: LocationKey;
    appName: string;
    windowTitle?: string;
    category: 'study' | 'browser' | 'game' | 'system';
    minutes: number;
    date: string;
    startedAtIso?: string;
    lastSeenAtIso?: string;
  }>;
} {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const rawBase: Array<Omit<LaptopRecord, 'id' | 'ownerId'>> = [
    {
      code: 'NB-01',
      locationKey: 'pobeda',
      usageStatus: 'active',
      hostname: 'KIBER-BDM7RCE',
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
      {
        laptopCode: 'NB-01',
        locationKey: 'pobeda',
        appName: 'RobloxStudioBeta',
        windowTitle: 'Roblox Studio — Obby Parkour v2',
        category: 'study',
        minutes: 45,
        date: today,
        startedAtIso: `${today}T12:15:00`,
        lastSeenAtIso: `${today}T13:00:00`,
      },
      {
        laptopCode: 'NB-01',
        locationKey: 'pobeda',
        appName: 'Code',
        windowTitle: 'bot.py — Visual Studio Code',
        category: 'study',
        minutes: 35,
        date: today,
        startedAtIso: `${today}T11:30:00`,
        lastSeenAtIso: `${today}T12:05:00`,
      },
      {
        laptopCode: 'NB-01',
        locationKey: 'pobeda',
        appName: 'chrome',
        windowTitle: 'Google Картинки — Google Chrome',
        category: 'browser',
        minutes: 12,
        date: today,
        startedAtIso: `${today}T12:20:00`,
        lastSeenAtIso: `${today}T12:32:00`,
      },
      {
        laptopCode: 'NB-02',
        locationKey: 'pobeda',
        appName: 'Scratch',
        windowTitle: 'Scratch 3 — Космическая игра',
        category: 'study',
        minutes: 50,
        date: today,
        startedAtIso: `${today}T10:10:00`,
        lastSeenAtIso: `${today}T11:00:00`,
      },
      {
        laptopCode: 'NB-02',
        locationKey: 'pobeda',
        appName: 'cs2',
        windowTitle: 'Counter-Strike 2',
        category: 'game',
        minutes: 25,
        date: today,
        startedAtIso: `${today}T12:20:00`,
        lastSeenAtIso: `${today}T12:45:00`,
      },
      {
        laptopCode: 'NB-02',
        locationKey: 'pobeda',
        appName: 'msedge',
        windowTitle: 'YouTube — Microsoft Edge',
        category: 'game',
        minutes: 18,
        date: yesterday,
        startedAtIso: `${yesterday}T14:40:00`,
        lastSeenAtIso: `${yesterday}T14:58:00`,
      },
      {
        laptopCode: 'NB-03',
        locationKey: 'mongora',
        appName: 'Unity',
        windowTitle: 'Unity 2022.3 — Level_1.unity',
        category: 'study',
        minutes: 60,
        date: today,
        startedAtIso: `${today}T11:00:00`,
        lastSeenAtIso: `${today}T12:00:00`,
      },
      {
        laptopCode: 'NB-03',
        locationKey: 'mongora',
        appName: 'blender',
        windowTitle: 'Blender — character.blend',
        category: 'study',
        minutes: 55,
        date: yesterday,
        startedAtIso: `${yesterday}T15:10:00`,
        lastSeenAtIso: `${yesterday}T16:05:00`,
      },
      {
        laptopCode: 'NB-03',
        locationKey: 'mongora',
        appName: 'chrome',
        windowTitle: 'Figma — Главный экран приложения — Google Chrome',
        category: 'study',
        minutes: 40,
        date: yesterday,
        startedAtIso: `${yesterday}T16:10:00`,
        lastSeenAtIso: `${yesterday}T16:50:00`,
      },
    ],
  };
}
