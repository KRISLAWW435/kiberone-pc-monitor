import type {
  ChassisType,
  LaptopRecord,
  LocationKey,
  PowerTier,
  SoftwareProfile,
} from '../types';

export interface PowerScoreBreakdown {
  total: number; // 1..100
  cpuScore: number; // 0..40
  gpuScore: number; // 0..35
  ramScore: number; // 0..25
  tier: PowerTier;
  cpuClass: 'basic' | 'mid' | 'high';
  hasDedicatedGpu: boolean;
  hasModernIgpu: boolean;
  gpuClass: 'basic' | 'modern_igpu' | 'entry_dgpu' | 'mid_dgpu' | 'strong_dgpu';
  ssdLowWarning: boolean;
  bottleneckNote: string;
}

export interface ModelGroupSummary {
  key: string;
  modelName: string;
  count: number;
  pobedaCount: number;
  mongoraCount: number;
  readyCount: number;
  repairCount: number;
  avgScore: number;
  minScore: number;
  maxScore: number;
  avgRamGb: number;
  avgSsdFreeGb: number;
  representativeCpu: string;
  representativeGpu: string;
  representativeChassis: ChassisType;
  laptops: LaptopRecord[];
}

export interface SoftwareLaptopEvaluation {
  laptop: LaptopRecord;
  power: PowerScoreBreakdown;
  hardwareFit: 'great' | 'ok' | 'slow';
  effectiveFit: 'great' | 'ok' | 'slow' | 'unavailable';
  reasons: string[];
  available: boolean; // respects includeReserve and excludes repair/red
}

export interface LessonReadinessSummary {
  totalInBranch: number;
  suitableReady: SoftwareLaptopEvaluation[];
  suitableWithLag: SoftwareLaptopEvaluation[];
  blockedByStatus: SoftwareLaptopEvaluation[];
  reserveCandidates: SoftwareLaptopEvaluation[];
  crossBranchTransfers: SoftwareLaptopEvaluation[];
  shortage: number;
  neededCount: number;
}

function scoreCpu(cpuRaw: string): { score: number; cpuClass: 'basic' | 'mid' | 'high' } {
  const cpu = (cpuRaw || '').toLowerCase();
  if (!cpu.trim()) return { score: 12, cpuClass: 'basic' };

  // Apple Silicon (rare in school Windows fleet, handled cleanly)
  if (/m[34]\s*(pro|max)/.test(cpu)) return { score: 40, cpuClass: 'high' };
  if (/\bm[234]\b/.test(cpu)) return { score: 34, cpuClass: 'high' };
  if (/\bm1\b/.test(cpu)) return { score: 28, cpuClass: 'mid' };

  // Intel Core Ultra
  if (/ultra\s*9/.test(cpu)) return { score: 40, cpuClass: 'high' };
  if (/ultra\s*7/.test(cpu)) return { score: 37, cpuClass: 'high' };
  if (/ultra\s*5/.test(cpu)) return { score: 33, cpuClass: 'high' };

  // AMD Ryzen
  const ryzenMatch = cpu.match(/ryzen\s*([3579])\s*(\d{4})?([a-z]{0,2})/);
  if (ryzenMatch) {
    const family = Number(ryzenMatch[1]);
    const modelNum = Number(ryzenMatch[2] || 0);
    const suffix = ryzenMatch[3] || '';
    const gen = modelNum >= 1000 ? Math.floor(modelNum / 1000) : 0;
    const isH = suffix.includes('h');
    if (family === 9) return { score: 40, cpuClass: 'high' };
    if (family === 7) {
      if (gen >= 7) return { score: isH ? 39 : 35, cpuClass: 'high' };
      if (gen >= 5) return { score: isH ? 36 : 32, cpuClass: 'high' };
      if (gen >= 4) return { score: 29, cpuClass: 'mid' };
      return { score: 25, cpuClass: 'mid' };
    }
    if (family === 5) {
      if (gen >= 7) return { score: isH ? 34 : 30, cpuClass: 'high' };
      if (gen >= 5) return { score: isH ? 31 : 27, cpuClass: 'mid' };
      if (gen >= 4) return { score: 24, cpuClass: 'mid' };
      return { score: 20, cpuClass: 'mid' };
    }
    if (family === 3) {
      if (gen >= 7) return { score: 22, cpuClass: 'mid' };
      if (gen >= 5) return { score: 19, cpuClass: 'basic' };
      return { score: 15, cpuClass: 'basic' };
    }
  }

  // Intel Core i3 / i5 / i7 / i9
  const intelMatch = cpu.match(/i([3579])[\s\-]*(\d{4,5})([a-z]{0,2})/);
  if (intelMatch) {
    const family = Number(intelMatch[1]);
    const digits = intelMatch[2];
    const suffix = intelMatch[3] || '';
    const gen = digits.length === 5 ? Number(digits.slice(0, 2)) : Number(digits.slice(0, 1));
    const isH = suffix.includes('h');
    if (family === 9) return { score: 40, cpuClass: 'high' };
    if (family === 7) {
      if (gen >= 12) return { score: isH ? 39 : 35, cpuClass: 'high' };
      if (gen >= 10) return { score: isH ? 34 : 30, cpuClass: 'high' };
      if (gen >= 8) return { score: isH ? 30 : 25, cpuClass: 'mid' };
      return { score: 20, cpuClass: 'mid' };
    }
    if (family === 5) {
      if (gen >= 12) return { score: isH ? 36 : 30, cpuClass: 'high' };
      if (gen >= 11) return { score: isH ? 31 : 26, cpuClass: 'mid' };
      if (gen >= 10) return { score: isH ? 28 : 23, cpuClass: 'mid' };
      if (gen >= 8) return { score: 21, cpuClass: 'mid' };
      return { score: 16, cpuClass: 'basic' };
    }
    if (family === 3) {
      if (gen >= 12) return { score: 23, cpuClass: 'mid' };
      if (gen >= 10) return { score: 19, cpuClass: 'basic' };
      return { score: 13, cpuClass: 'basic' };
    }
  }

  // Fallback for family names without model numbers
  if (/\bi9\b|ryzen\s*9/.test(cpu)) return { score: 38, cpuClass: 'high' };
  if (/\bi7\b|ryzen\s*7/.test(cpu)) return { score: 30, cpuClass: 'high' };
  if (/\bi5\b|ryzen\s*5/.test(cpu)) return { score: 24, cpuClass: 'mid' };
  if (/\bi3\b|ryzen\s*3/.test(cpu)) return { score: 17, cpuClass: 'basic' };
  if (/n[12]00|n95|n97/.test(cpu)) return { score: 12, cpuClass: 'basic' };
  if (/celeron|pentium|athlon|atom|sempron|silver\s*n\d/.test(cpu)) return { score: 8, cpuClass: 'basic' };

  return { score: 15, cpuClass: 'basic' };
}

function scoreGpu(gpuRaw: string): {
  score: number;
  hasDedicatedGpu: boolean;
  hasModernIgpu: boolean;
  gpuClass: PowerScoreBreakdown['gpuClass'];
} {
  const gpu = (gpuRaw || '').toLowerCase();
  if (!gpu.trim()) {
    return { score: 6, hasDedicatedGpu: false, hasModernIgpu: false, gpuClass: 'basic' };
  }

  // Strong dedicated GPUs
  if (/rtx\s*(40[6789]0|30[6789]0|20[78]0|50[6789]0)|rx\s*(6[789]\d{2}|7[6789]\d{2})/.test(gpu)) {
    return { score: 35, hasDedicatedGpu: true, hasModernIgpu: false, gpuClass: 'strong_dgpu' };
  }
  // Mid dedicated GPUs (great for Unity, Blender, Photoshop, Resolve)
  if (/rtx\s*(4050|3050|2050|2060)|gtx\s*(1660|1650|1070|1060)|rx\s*(65\d{2}|66\d{2}|55\d{2}|56\d{2})|arc\s*a[57]\d{2}|quadro\s*(rtx|t[12]\d{3})/.test(gpu)) {
    return { score: 29, hasDedicatedGpu: true, hasModernIgpu: false, gpuClass: 'mid_dgpu' };
  }
  // Older / entry dedicated GPUs
  if (/gtx\s*(1050|960|950|860|850)|arc\s*a3\d{2}|mx\s*(450|550|570)|radeon\s*rx\s*5\d{2}|quadro/.test(gpu)) {
    return { score: 21, hasDedicatedGpu: true, hasModernIgpu: false, gpuClass: 'entry_dgpu' };
  }
  if (/mx\s*(1[135]0|2[35]0|3[35]0)|gt\s*(9[24]0|7[2345]0|8[24]0)|geforce\s*(9[24]0|8[24]0|7[1234]0)|radeon\s*r[579]\s*m/.test(gpu)) {
    return { score: 13, hasDedicatedGpu: true, hasModernIgpu: false, gpuClass: 'entry_dgpu' };
  }

  // Modern strong integrated graphics (often outperforms old GT/MX cards!)
  if (/radeon\s*(780m|760m|680m|660m|880m|890m)|arc\s*graphics|intel\s*arc/.test(gpu)) {
    return { score: 20, hasDedicatedGpu: false, hasModernIgpu: true, gpuClass: 'modern_igpu' };
  }
  if (/iris\s*xe|iris\s*plus|radeon\s*vega\s*(8|10|11)|apple\s*m[1234]/.test(gpu)) {
    return { score: 15, hasDedicatedGpu: false, hasModernIgpu: true, gpuClass: 'modern_igpu' };
  }

  // Basic integrated graphics
  if (/radeon\s*(graphics|vega\s*[36])|uhd\s*(6[123]0|7[137]0)/.test(gpu)) {
    return { score: 9, hasDedicatedGpu: false, hasModernIgpu: false, gpuClass: 'basic' };
  }
  if (/hd\s*graphics|uhd|intel\s*graphics/.test(gpu)) {
    return { score: 6, hasDedicatedGpu: false, hasModernIgpu: false, gpuClass: 'basic' };
  }

  return { score: 8, hasDedicatedGpu: false, hasModernIgpu: false, gpuClass: 'basic' };
}

function scoreRam(ramGb: number): number {
  if (ramGb >= 31.5) return 25;
  if (ramGb >= 23.5) return 24;
  if (ramGb >= 15.5) return 22;
  if (ramGb >= 11.5) return 18;
  if (ramGb >= 7.5) return 13;
  if (ramGb >= 5.5) return 8;
  if (ramGb > 0) return 4;
  return 0;
}

export function computePowerScore(
  ramGb: number,
  gpu: string,
  cpu: string,
  ssdFreeGb = 0,
): PowerScoreBreakdown {
  const cpuInfo = scoreCpu(cpu);
  const gpuInfo = scoreGpu(gpu);
  const ramScore = scoreRam(ramGb);

  const rawTotal = cpuInfo.score + gpuInfo.score + ramScore;
  const total = Math.max(1, Math.min(100, Math.round(rawTotal)));

  // Honest tier derived from numeric score
  const tier: PowerTier = total >= 65 ? 'strong' : total >= 38 ? 'medium' : 'weak';

  let bottleneckNote = '';
  if (ramGb > 0 && ramGb < 8) {
    bottleneckNote = 'Мало ОЗУ (< 8 ГБ) — узкое место даже для браузера';
  } else if (gpuInfo.hasDedicatedGpu && ramGb > 0 && ramGb < 12) {
    bottleneckNote = 'Дискретная видеокарта ограничена 8 ГБ ОЗУ';
  } else if (ssdFreeGb > 0 && ssdFreeGb < 20) {
    bottleneckNote = `Мало места на SSD (${ssdFreeGb} ГБ) — тормозит тяжёлые программы`;
  } else if (gpuInfo.hasModernIgpu && !gpuInfo.hasDedicatedGpu) {
    bottleneckNote = 'Современная встроенная графика — лучше старых GT/MX';
  }

  return {
    total,
    cpuScore: cpuInfo.score,
    gpuScore: gpuInfo.score,
    ramScore,
    tier,
    cpuClass: cpuInfo.cpuClass,
    hasDedicatedGpu: gpuInfo.hasDedicatedGpu,
    hasModernIgpu: gpuInfo.hasModernIgpu,
    gpuClass: gpuInfo.gpuClass,
    ssdLowWarning: ssdFreeGb > 0 && ssdFreeGb < 20,
    bottleneckNote,
  };
}

export function getLaptopPowerScore(lap: Pick<LaptopRecord, 'ramGb' | 'gpu' | 'cpu' | 'ssdFreeGb'>): PowerScoreBreakdown {
  return computePowerScore(lap.ramGb, lap.gpu, lap.cpu, lap.ssdFreeGb);
}

export function normalizeModelName(rawModel: string): string {
  const cleaned = (rawModel || '')
    .replace(/\s+/g, ' ')
    .replace(/[\(\[].*?[\)\]]/g, '')
    .replace(/\b(default string|to be filled by o\.e\.m\.|system product name)\b/gi, '')
    .trim();
  return cleaned || 'Модель не указана';
}

export function groupLaptopsByModel(laptops: LaptopRecord[]): ModelGroupSummary[] {
  const map = new Map<string, LaptopRecord[]>();
  for (const lap of laptops) {
    const norm = normalizeModelName(lap.model);
    const key = norm.toLowerCase();
    const arr = map.get(key);
    if (arr) arr.push(lap);
    else map.set(key, [lap]);
  }

  const groups: ModelGroupSummary[] = [];
  for (const [key, list] of map.entries()) {
    const scores = list.map((l) => getLaptopPowerScore(l).total);
    const avgScore = Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);
    const minScore = Math.min(...scores);
    const maxScore = Math.max(...scores);
    const validRam = list.filter((l) => l.ramGb > 0);
    const avgRamGb = validRam.length
      ? Math.round((validRam.reduce((s, l) => s + l.ramGb, 0) / validRam.length) * 10) / 10
      : 0;
    const validSsd = list.filter((l) => l.ssdFreeGb > 0);
    const avgSsdFreeGb = validSsd.length
      ? Math.round(validSsd.reduce((s, l) => s + l.ssdFreeGb, 0) / validSsd.length)
      : 0;

    // Pick most common non-empty CPU and GPU label
    const first = list[0];
    const bestCpu = list.find((l) => l.cpu?.trim())?.cpu || '—';
    const bestGpu = list.find((l) => l.gpu?.trim())?.gpu || '—';

    groups.push({
      key,
      modelName: normalizeModelName(first.model),
      count: list.length,
      pobedaCount: list.filter((l) => l.locationKey === 'pobeda').length,
      mongoraCount: list.filter((l) => l.locationKey === 'mongora').length,
      readyCount: list.filter((l) => l.usageStatus !== 'repair' && l.healthStatus === 'green').length,
      repairCount: list.filter((l) => l.usageStatus === 'repair' || l.healthStatus === 'red').length,
      avgScore,
      minScore,
      maxScore,
      avgRamGb,
      avgSsdFreeGb,
      representativeCpu: bestCpu,
      representativeGpu: bestGpu,
      representativeChassis: first.chassisType,
      laptops: [...list].sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true })),
    });
  }

  return groups.sort((a, b) => b.avgScore - a.avgScore || b.count - a.count);
}

export const DEFAULT_SOFTWARE_PROFILES: SoftwareProfile[] = [
  {
    id: 'builtin_scratch',
    name: 'Scratch 3',
    category: 'program',
    minRamGb: 4,
    recRamGb: 8,
    minSsdFreeGb: 2,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: false,
    cpuTierNeeded: 'basic',
    isBrowserBased: true,
    summary: 'Блочное программирование в браузере или приложении — идёт даже на базовых ноутбуках.',
    cpuRequirementText: 'Любой 2-ядерный CPU',
    gpuRequirementText: 'Встроенная графика',
    lessonTips: ['При работе в браузере закрывайте лишние вкладки на машинах с 4 ГБ ОЗУ.'],
    isCustom: false,
  },
  {
    id: 'builtin_python',
    name: 'Python / VS Code',
    category: 'program',
    minRamGb: 4,
    recRamGb: 8,
    minSsdFreeGb: 5,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: false,
    cpuTierNeeded: 'basic',
    isBrowserBased: false,
    summary: 'Редактор кода, скрипты, боты и консольные проекты — комфортно от 8 ГБ ОЗУ.',
    cpuRequirementText: 'Core i3 / Ryzen 3 и выше',
    gpuRequirementText: 'Встроенная графика',
    lessonTips: ['Если ставите расширения и эмуляторы, желательно минимум 8 ГБ ОЗУ.'],
    isCustom: false,
  },
  {
    id: 'builtin_figma',
    name: 'Figma',
    category: 'website',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 5,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: false,
    cpuTierNeeded: 'basic',
    isBrowserBased: true,
    summary: 'Дизайн интерфейсов в браузере: на 4 ГБ заметно тормозит, на 8 ГБ работает хорошо.',
    cpuRequirementText: 'Любой современный Core i3 / Ryzen 3+',
    gpuRequirementText: 'Поддержка WebGL (UHD / Iris Xe / Radeon)',
    lessonTips: ['Для больших макетов с прототипами лучше выдавать машины от 8–16 ГБ ОЗУ.'],
    isCustom: false,
  },
  {
    id: 'builtin_tinkercad',
    name: 'Tinkercad',
    category: 'website',
    minRamGb: 4,
    recRamGb: 8,
    minSsdFreeGb: 3,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: false,
    cpuTierNeeded: 'basic',
    isBrowserBased: true,
    summary: 'Лёгкое 3D-моделирование и схемотехника прямо в браузере.',
    cpuRequirementText: 'Core i3 / Ryzen 3',
    gpuRequirementText: 'WebGL (встроенная графика)',
    isCustom: false,
  },
  {
    id: 'builtin_construct3',
    name: 'Construct 3',
    category: 'game_engine',
    minRamGb: 4,
    recRamGb: 8,
    minSsdFreeGb: 3,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: false,
    cpuTierNeeded: 'basic',
    isBrowserBased: true,
    summary: '2D-игры в браузере, очень лёгкие требования к железу.',
    cpuRequirementText: 'Любой 2–4 ядерный CPU',
    gpuRequirementText: 'WebGL',
    isCustom: false,
  },
  {
    id: 'builtin_roblox',
    name: 'Roblox Studio',
    category: 'game_engine',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 12,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'mid',
    isBrowserBased: false,
    summary: 'Создание 3D-игр и скриптов Lua: критичны 8+ ГБ ОЗУ и запас места на SSD под кэш.',
    cpuRequirementText: 'Core i5 / Ryzen 5 или свежий i3',
    gpuRequirementText: 'Iris Xe / Radeon 680M или дискретная видеокарта',
    lessonTips: ['На картах с большим числом объектов и освещением встроенная графика UHD снижает FPS.'],
    isCustom: false,
  },
  {
    id: 'builtin_photoshop',
    name: 'Adobe Photoshop 2025',
    category: 'program',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 25,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'mid',
    isBrowserBased: false,
    summary: 'Графика и ретушь: кроме установки нужен свободный SSD от 20–25 ГБ под scratch disk.',
    cpuRequirementText: 'Core i5 / Ryzen 5 с поддержкой AVX2',
    gpuRequirementText: 'Iris Xe / Radeon 680M или дискретная от 2–4 ГБ VRAM',
    lessonTips: [
      'Если на SSD меньше 20 ГБ свободно, Photoshop может выдавать ошибку scratch disk при открытии макета.',
      'Для детских 2D-коллажей хватает 8 ГБ ОЗУ, для нейрофильтров и 300 dpi лучше 16 ГБ.',
    ],
    dataFreshnessNote: 'Базовый профиль (обновляйте вручную при выходе новых версий)',
    isCustom: false,
  },
  {
    id: 'builtin_minecraft',
    name: 'Minecraft Education',
    category: 'game_engine',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 8,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: false,
    cpuTierNeeded: 'mid',
    isBrowserBased: false,
    summary: 'Образовательный Minecraft с кодом: идёт почти везде от 8 ГБ ОЗУ.',
    cpuRequirementText: 'Core i3-10xxx / Ryzen 3 и выше',
    gpuRequirementText: 'Встроенная Iris Xe / Radeon или дискретная',
    isCustom: false,
  },
  {
    id: 'builtin_godot',
    name: 'Godot 4',
    category: 'game_engine',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 10,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'mid',
    isBrowserBased: false,
    summary: '2D-проекты работают на любом современном ноутбуке, для 3D нужна свежая графика.',
    cpuRequirementText: 'Core i5 / Ryzen 5',
    gpuRequirementText: 'Поддержка Vulkan (Iris Xe / Radeon 680M / GTX / RTX)',
    isCustom: false,
  },
  {
    id: 'builtin_blender',
    name: 'Blender',
    category: 'program',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 15,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'mid',
    isBrowserBased: false,
    summary: '3D-моделирование: базовые сцены тянет Iris Xe/Ryzen, рендер и сложные сцены — только дискретка.',
    cpuRequirementText: 'Core i5-11xxx / Ryzen 5 5xxx и выше',
    gpuRequirementText: 'Рекомендуется GTX 1650 / RTX 3050+',
    lessonTips: ['Без дискретной видеокарты лучше использовать рендер EEVEE, а не Cycles.'],
    isCustom: false,
  },
  {
    id: 'builtin_unity',
    name: 'Unity',
    category: 'game_engine',
    minRamGb: 16,
    recRamGb: 16,
    minSsdFreeGb: 30,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'high',
    isBrowserBased: false,
    summary: 'Тяжёлый движок: нужны 16 ГБ ОЗУ, от 25–30 ГБ свободного SSD и хороший CPU/GPU.',
    cpuRequirementText: 'Core i5-11xxx+ / i7 / Ryzen 5-7',
    gpuRequirementText: 'Рекомендуется дискретная GTX 1650 / RTX 2050/3050+',
    lessonTips: ['На 8 ГБ ОЗУ Unity запускается очень медленно при одновременной работе с VS Code.'],
    isCustom: false,
  },
  {
    id: 'builtin_spline',
    name: 'Spline (spline.design)',
    category: 'website',
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 5,
    needsDedicatedGpu: false,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'mid',
    isBrowserBased: true,
    summary: 'Браузерный 3D-редактор: сильно нагружает видеоядро и память в Chrome.',
    cpuRequirementText: 'Core i5 / Ryzen 5',
    gpuRequirementText: 'Iris Xe / Radeon 680M или дискретная',
    isCustom: false,
  },
  {
    id: 'builtin_davinci',
    name: 'DaVinci Resolve',
    category: 'program',
    minRamGb: 16,
    recRamGb: 32,
    minSsdFreeGb: 30,
    needsDedicatedGpu: true,
    recommendsDedicatedGpu: true,
    cpuTierNeeded: 'high',
    isBrowserBased: false,
    summary: 'Видеомонтаж и цветокоррекция: требуется дискретная видеокарта и 16+ ГБ ОЗУ.',
    cpuRequirementText: 'Core i5-H / i7 / Ryzen 7',
    gpuRequirementText: 'Дискретная GTX 1650 / RTX 3050+ (от 4 ГБ VRAM)',
    isCustom: false,
  },
];

const CPU_RANK: Record<'basic' | 'mid' | 'high', number> = { basic: 1, mid: 2, high: 3 };

export function evaluateLaptopForSoftware(
  lap: LaptopRecord,
  profile: SoftwareProfile,
): SoftwareLaptopEvaluation {
  const power = getLaptopPowerScore(lap);
  const reasons: string[] = [];

  let hardwareFit: 'great' | 'ok' | 'slow' = 'great';

  // 1. RAM check (critical for browsers + multi-tab Chrome too); tolerate Windows-reserved ~0.5 GB
  const ramTolerance = 0.5;
  if (lap.ramGb > 0 && lap.ramGb + ramTolerance < profile.minRamGb) {
    hardwareFit = 'slow';
    reasons.push(`Мало ОЗУ: ${lap.ramGb} ГБ (нужно от ${profile.minRamGb} ГБ)`);
  } else if (lap.ramGb > 0 && lap.ramGb + ramTolerance < profile.recRamGb) {
    if (hardwareFit === 'great') hardwareFit = 'ok';
    reasons.push(`ОЗУ ${lap.ramGb} ГБ (для комфорта ${profile.recRamGb} ГБ)`);
  } else if (lap.ramGb === 0) {
    hardwareFit = 'ok';
    reasons.push('ОЗУ не определено');
  }

  // 2. CPU + GPU class check
  const needCpuRank = CPU_RANK[profile.cpuTierNeeded];
  const haveCpuRank = CPU_RANK[power.cpuClass];
  if (haveCpuRank < needCpuRank) {
    if (needCpuRank - haveCpuRank >= 2) {
      hardwareFit = 'slow';
    } else if (hardwareFit === 'great') {
      hardwareFit = 'ok';
    }
    reasons.push('Процессор слабее рекомендуемого');
  }

  if (profile.needsDedicatedGpu && !power.hasDedicatedGpu) {
    hardwareFit = 'slow';
    reasons.push('Нужна дискретная видеокарта');
  } else if (profile.needsDedicatedGpu && power.gpuClass === 'entry_dgpu') {
    if (hardwareFit === 'great') hardwareFit = 'ok';
    reasons.push('Слабая старая дискретная карта');
  } else if (profile.recommendsDedicatedGpu && !power.hasDedicatedGpu) {
    if (power.hasModernIgpu) {
      if (hardwareFit === 'great') hardwareFit = 'ok';
      reasons.push('Современная встроенная графика (потянет базово)');
    } else {
      hardwareFit = 'slow';
      reasons.push('Базовая встроенная графика (будет тормозить)');
    }
  }

  // 3. Free SSD right now (installation + scratch disk)
  if (lap.ssdFreeGb > 0 && lap.ssdFreeGb < profile.minSsdFreeGb) {
    hardwareFit = 'slow';
    reasons.push(`Мало SSD: ${lap.ssdFreeGb} ГБ (нужно от ${profile.minSsdFreeGb} ГБ)`);
  }

  // 4. School availability & health status
  const isRepairOrRed = lap.usageStatus === 'repair' || lap.healthStatus === 'red';
  if (isRepairOrRed) {
    reasons.unshift(lap.usageStatus === 'repair' ? 'Статус «В ремонте»' : 'Светофор: нужен ремонт');
  } else if (lap.healthStatus === 'yellow') {
    reasons.push('Светофор: требует внимания');
  }
  if (lap.usageStatus === 'reserve') {
    reasons.push('В резерве');
  }

  const effectiveFit: SoftwareLaptopEvaluation['effectiveFit'] = isRepairOrRed
    ? 'unavailable'
    : hardwareFit;

  return {
    laptop: lap,
    power,
    hardwareFit,
    effectiveFit,
    reasons: reasons.length > 0 ? reasons : ['Отлично подходит под требования'],
    available: !isRepairOrRed,
  };
}

export function buildLessonReadiness(
  allLaptops: LaptopRecord[],
  profile: SoftwareProfile,
  branch: 'all' | LocationKey,
  includeReserve: boolean,
  neededCount: number,
): LessonReadinessSummary {
  const inBranch = branch === 'all' ? allLaptops : allLaptops.filter((l) => l.locationKey === branch);
  const evals = inBranch.map((lap) => evaluateLaptopForSoftware(lap, profile));

  const fitWeight = { great: 3, ok: 2, slow: 1, unavailable: 0 };
  const sortEvals = (list: SoftwareLaptopEvaluation[]) =>
    [...list].sort(
      (a, b) =>
        fitWeight[b.effectiveFit] - fitWeight[a.effectiveFit] ||
        (b.laptop.usageStatus === 'active' ? 1 : 0) - (a.laptop.usageStatus === 'active' ? 1 : 0) ||
        b.power.total - a.power.total,
    );

  const blockedByStatus = evals.filter((e) => e.effectiveFit === 'unavailable');
  const reserveCandidates = evals.filter(
    (e) => e.laptop.usageStatus === 'reserve' && e.effectiveFit !== 'unavailable',
  );

  const eligiblePool = evals.filter((e) => {
    if (e.effectiveFit === 'unavailable') return false;
    if (!includeReserve && e.laptop.usageStatus === 'reserve') return false;
    return true;
  });

  const suitableReady = sortEvals(
    eligiblePool.filter((e) => e.effectiveFit === 'great' || e.effectiveFit === 'ok'),
  );
  const suitableWithLag = sortEvals(eligiblePool.filter((e) => e.effectiveFit === 'slow'));

  const shortage = Math.max(0, neededCount - suitableReady.length);

  // Suggest transfers from the other branch when filtered to a single branch and short on machines
  const crossBranchTransfers: SoftwareLaptopEvaluation[] = [];
  if (branch !== 'all' && shortage > 0) {
    const otherBranch = branch === 'pobeda' ? 'mongora' : 'pobeda';
    const otherReady = allLaptops
      .filter((l) => l.locationKey === otherBranch)
      .map((l) => evaluateLaptopForSoftware(l, profile))
      .filter(
        (e) =>
          e.effectiveFit !== 'unavailable' &&
          (e.effectiveFit === 'great' || e.effectiveFit === 'ok') &&
          (includeReserve || e.laptop.usageStatus === 'active'),
      )
      .sort((a, b) => fitWeight[b.effectiveFit] - fitWeight[a.effectiveFit] || b.power.total - a.power.total);
    crossBranchTransfers.push(...otherReady.slice(0, Math.min(shortage + 2, 6)));
  }

  return {
    totalInBranch: inBranch.length,
    suitableReady,
    suitableWithLag,
    blockedByStatus,
    reserveCandidates,
    crossBranchTransfers,
    shortage,
    neededCount,
  };
}

export function getPowerScoreTone(score: number): { text: string; bg: string; bar: string } {
  if (score >= 65) return { text: 'text-[#15803D]', bg: 'bg-emerald-50 border-emerald-200', bar: 'bg-[#16A34A]' };
  if (score >= 38) return { text: 'text-[#B45309]', bg: 'bg-amber-50 border-amber-200', bar: 'bg-[#D97706]' };
  return { text: 'text-[#DC2626]', bg: 'bg-red-50 border-red-200', bar: 'bg-[#DC2626]' };
}

export function getSoftwareFitMeta(fit: SoftwareLaptopEvaluation['effectiveFit']): {
  label: string;
  textClass: string;
  bgClass: string;
} {
  switch (fit) {
    case 'great':
      return { label: 'Отлично', textClass: 'text-[#15803D]', bgClass: 'bg-emerald-50 border-emerald-200' };
    case 'ok':
      return { label: 'Нормально', textClass: 'text-[#B45309]', bgClass: 'bg-amber-50 border-amber-200' };
    case 'slow':
      return { label: 'Будет тормозить', textClass: 'text-[#DC2626]', bgClass: 'bg-red-50 border-red-200' };
    case 'unavailable':
    default:
      return { label: 'Недоступен', textClass: 'text-[#475569]', bgClass: 'bg-slate-100 border-slate-200' };
  }
}

export interface PlainLaptopDescription {
  levelTitle: string;
  bestFor: string;
  cpuPlain: string;
  gpuPlain: string;
  ramPlain: string;
  ssdPlain: string;
  batteryPlain: string;
  runsWell: string[];
  runsHard: string[];
}

export function describeLaptopPlainly(
  lap: Pick<
    LaptopRecord,
    'ramGb' | 'gpu' | 'cpu' | 'ssdFreeGb' | 'batteryDead' | 'batteryWearPct' | 'batteryRuntimeMin'
  >,
): PlainLaptopDescription {
  const power = getLaptopPowerScore(lap);

  const levelTitle =
    power.tier === 'strong'
      ? 'Мощный (для 3D и игр)'
      : power.tier === 'medium'
        ? 'Универсальный (для большинства уроков)'
        : 'Базовый (для учёбы и браузера)';

  const bestFor =
    power.tier === 'strong'
      ? 'Потянет почти любые курсы: 3D, создание игр, графику, монтаж и много вкладок одновременно.'
      : power.tier === 'medium'
        ? 'Уверенно подходит для Python, Figma, Scratch, Roblox и базового Photoshop. Тяжёлое 3D и монтаж будут медленнее.'
        : 'Лучше выдавать для Scratch, лёгкого Python, текстовых задач и простых сайтов.';

  const cpuPlain =
    power.cpuClass === 'high'
      ? 'Быстрый — не тормозит на сложных программах'
      : power.cpuClass === 'mid'
        ? 'Средний — хватает для большинства уроков'
        : 'Простой — лучше для лёгких задач и браузера';

  const gpuPlain =
    power.gpuClass === 'strong_dgpu'
      ? 'Сильная игровая — отлично для Unity, Blender и монтажа'
      : power.gpuClass === 'mid_dgpu'
        ? 'Игровая — тянет 3D, Roblox, Photoshop и видео'
        : power.gpuClass === 'entry_dgpu'
          ? 'Начальная отдельная — для 2D, Roblox и простого 3D'
          : power.hasModernIgpu
            ? 'Хорошая встроенная — потянет Photoshop, Figma и лёгкое 3D'
            : 'Обычная офисная — только для сайтов, 2D и кода';

  const ramPlain =
    lap.ramGb >= 16
      ? 'Отличный запас — можно держать много вкладок и программ'
      : lap.ramGb >= 12
        ? 'Хороший запас для учёбы и графики'
        : lap.ramGb >= 8
          ? 'Норма для школы, но лишние вкладки лучше закрывать'
          : lap.ramGb > 0
            ? 'Мало памяти — в браузере и программах может подвисать'
            : 'Не указана';

  const ssdPlain =
    lap.ssdFreeGb === 0
      ? 'Не указано'
      : lap.ssdFreeGb >= 80
        ? 'Свободного места с большим запасом'
        : lap.ssdFreeGb >= 30
          ? 'Места достаточно для программ урока'
          : lap.ssdFreeGb >= 15
            ? 'Впритык — для Photoshop и Unity лучше освободить'
            : 'Очень мало — тяжёлые программы могут не запуститься';

  const batteryPlain = lap.batteryDead
    ? 'Не держит — работать только от розетки'
    : lap.batteryWearPct >= 50
      ? 'Сильно изношена — держите зарядку рядом'
      : lap.batteryWearPct >= 25
        ? 'Средний износ — на 1–2 урока может не хватить без розетки'
        : 'Хорошее состояние батареи';

  const keyIds = [
    'builtin_scratch',
    'builtin_python',
    'builtin_figma',
    'builtin_roblox',
    'builtin_photoshop',
    'builtin_blender',
    'builtin_unity',
    'builtin_davinci',
  ];
  const runsWell: string[] = [];
  const runsHard: string[] = [];
  for (const id of keyIds) {
    const sw = DEFAULT_SOFTWARE_PROFILES.find((p) => p.id === id);
    if (!sw) continue;
    const ev = evaluateLaptopForSoftware(
      { usageStatus: 'active', healthStatus: 'green', ...lap } as LaptopRecord,
      sw,
    );
    if (ev.hardwareFit === 'great') runsWell.push(sw.name.replace(' 2025', '').replace(' (spline.design)', ''));
    else if (ev.hardwareFit === 'slow') runsHard.push(sw.name.replace(' 2025', '').replace(' (spline.design)', ''));
  }

  return {
    levelTitle,
    bestFor,
    cpuPlain,
    gpuPlain,
    ramPlain,
    ssdPlain,
    batteryPlain,
    runsWell: runsWell.slice(0, 5),
    runsHard: runsHard.slice(0, 4),
  };
}

export interface SimpleSoftwarePreset {
  id: string;
  label: string;
  examples: string;
  hint: string;
  category: SoftwareProfile['category'];
  isBrowserBased: boolean;
  minRamGb: number;
  recRamGb: number;
  minSsdFreeGb: number;
  cpuTierNeeded: SoftwareProfile['cpuTierNeeded'];
  gpuLevel: 'basic' | 'modern_ok' | 'dedicated';
}

export const SIMPLE_SOFTWARE_PRESETS: SimpleSoftwarePreset[] = [
  {
    id: 'light_site',
    label: 'Лёгкий сайт / тренажёр',
    examples: 'Code.org, тесты, документы, Scratch',
    hint: 'Пойдёт почти на любом ноутбуке',
    category: 'website',
    isBrowserBased: true,
    minRamGb: 4,
    recRamGb: 8,
    minSsdFreeGb: 2,
    cpuTierNeeded: 'basic',
    gpuLevel: 'basic',
  },
  {
    id: 'design_site',
    label: 'Дизайн / 2D-редактор в браузере',
    examples: 'Canva, Figma, Photopea, Construct 3',
    hint: 'Важно 8+ ГБ памяти, чтобы вкладки не тормозили',
    category: 'website',
    isBrowserBased: true,
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 5,
    cpuTierNeeded: 'basic',
    gpuLevel: 'basic',
  },
  {
    id: 'heavy_3d_site',
    label: '3D-сайт / тяжёлый онлайн-сервис',
    examples: 'Spline, WebGL-игры, 3D-конструкторы',
    hint: 'Нужно 8–16 ГБ памяти и свежая графика',
    category: 'website',
    isBrowserBased: true,
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 8,
    cpuTierNeeded: 'mid',
    gpuLevel: 'modern_ok',
  },
  {
    id: 'desktop_medium',
    label: 'Обычная программа для графики / кода',
    examples: 'Photoshop, Krita, Roblox, Godot 2D',
    hint: 'Важны 8+ ГБ памяти и запас места на SSD',
    category: 'program',
    isBrowserBased: false,
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 20,
    cpuTierNeeded: 'mid',
    gpuLevel: 'modern_ok',
  },
];

