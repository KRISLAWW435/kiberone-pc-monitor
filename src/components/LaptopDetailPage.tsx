import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BatteryCharging,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Edit3,
  ExternalLink,
  HardDrive,
  ImagePlus,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  CHASSIS_IMAGES,
  HEALTH_LABELS,
  KIBERONE_PROGRAMS,
  LOCATION_LABELS,
  POWER_TIER_LABELS,
  USAGE_STATUS_LABELS,
  SAFE_COMMANDS_META,
  type AgentCommandRecord,
  type ChassisType,
  type CommandType,
  type DiagnosticSnapshot,
  type HealthStatus,
  type LaptopRecord,
  type LocationKey,
  type ManualCheck,
  type SchoolSettings,
  type UsageStatus,
} from '../types';
import {
  buildLaptopDiagnosticsBreakdown,
  buildAiPromptForLaptop,
  evaluateHealthAndAdvice,
  formatBatteryRuntime,
  formatManagerReport,
  type SubsystemDiagnostic,
} from '../lib/diagnostics';
import { compressImageFileToDataUrl } from '../lib/storage';
import { HoverTooltip } from './HoverTooltip';

interface LaptopDetailPageProps {
  laptop: LaptopRecord;
  allLaptops: LaptopRecord[];
  commands: AgentCommandRecord[];
  snapshots: DiagnosticSnapshot[];
  whitelistApps: string[];
  settings?: Pick<SchoolSettings, 'batteryWarnPct' | 'diskWarnGb'>;
  onBack: () => void;
  onOpenLaptop?: (laptopId: string) => void;
  onSave: (laptopId: string, patch: Partial<LaptopRecord>) => Promise<void>;
  onMoveToTrash: (laptopId: string) => Promise<void>;
  onQueueCommand: (laptop: LaptopRecord, type: CommandType) => Promise<void>;
  onCancelCommand?: (commandId: string) => Promise<void>;
  onClearCommands?: (opts: { laptopId?: string; mode: 'pending' | 'finished' | 'all' }) => Promise<void>;
  onOpenActivity?: (laptopId: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type DetailTab = 'specs' | 'programs' | 'software' | 'remote' | 'raw';

const CHECK_FIELDS: Array<{ key: keyof Omit<ManualCheck, 'notes'>; label: string }> = [
  { key: 'usbOk', label: 'USB-порты' },
  { key: 'portsOk', label: 'HDMI / прочие порты' },
  { key: 'keyboardOk', label: 'Клавиатура' },
  { key: 'mouseOk', label: 'Мышка' },
  { key: 'chargerOk', label: 'Зарядка / держит батарею' },
  { key: 'screenOk', label: 'Экран' },
  { key: 'soundOk', label: 'Звук / наушники' },
];

const NODE_ICONS: Record<SubsystemDiagnostic['key'], typeof BatteryCharging> = {
  battery: BatteryCharging,
  disk: HardDrive,
  system: Activity,
  security: ShieldCheck,
  performance: Cpu,
  hardware: Wrench,
};

export function LaptopDetailPage({
  laptop,
  allLaptops,
  commands,
  snapshots,
  whitelistApps,
  settings,
  onBack,
  onOpenLaptop,
  onSave,
  onMoveToTrash,
  onQueueCommand,
  onCancelCommand,
  onClearCommands,
  onOpenActivity,
  onNotify,
}: LaptopDetailPageProps) {
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<DetailTab>('specs');
  const [viewMode, setViewMode] = useState<'simple' | 'master'>('simple');
  const [aiPromptCopied, setAiPromptCopied] = useState(false);
  const [showAiPrompt, setShowAiPrompt] = useState(false);
  const [runningCmd, setRunningCmd] = useState<CommandType | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [editingSpecs, setEditingSpecs] = useState(false);
  const [showWindowsErrors, setShowWindowsErrors] = useState(laptop.criticalErrorsCount > 0);
  const [overrideReason, setOverrideReason] = useState(laptop.manualOverrideReason || '');
  const [remoteUrlInput, setRemoteUrlInput] = useState(laptop.googleRemoteUrl || '');

  // Editable full spec draft
  const [draft, setDraft] = useState({
    code: laptop.code,
    model: laptop.model,
    hostname: laptop.hostname,
    os: laptop.os,
    cpu: laptop.cpu,
    gpu: laptop.gpu,
    ramGb: String(laptop.ramGb || 0),
    diskTotalGb: String(laptop.diskTotalGb || 0),
    ssdFreeGb: String(laptop.ssdFreeGb || 0),
    batteryWearPct: String(laptop.batteryWearPct || 0),
    batteryCycles: String(laptop.batteryCycles || 0),
    googleRemoteUrl: laptop.googleRemoteUrl || '',
    identifyingMarks: laptop.identifyingMarks,
    notes: laptop.manualCheck?.notes || '',
    chassisType: laptop.chassisType,
  });

  useEffect(() => {
    setDraft({
      code: laptop.code,
      model: laptop.model,
      hostname: laptop.hostname,
      os: laptop.os,
      cpu: laptop.cpu,
      gpu: laptop.gpu,
      ramGb: String(laptop.ramGb || 0),
      diskTotalGb: String(laptop.diskTotalGb || 0),
      ssdFreeGb: String(laptop.ssdFreeGb || 0),
      batteryWearPct: String(laptop.batteryWearPct || 0),
      batteryCycles: String(laptop.batteryCycles || 0),
      googleRemoteUrl: laptop.googleRemoteUrl || '',
      identifyingMarks: laptop.identifyingMarks,
      notes: laptop.manualCheck?.notes || '',
      chassisType: laptop.chassisType,
    });
    setOverrideReason(laptop.manualOverrideReason || '');
    setRemoteUrlInput(laptop.googleRemoteUrl || '');
    setActivePhotoIdx(0);
    setEditingSpecs(false);
    setShowWindowsErrors(laptop.criticalErrorsCount > 0);
  }, [laptop.id]);

  const customPhotos = laptop.customPhotos || [];
  const presetSrc = (CHASSIS_IMAGES[laptop.chassisType] || CHASSIS_IMAGES.dark_office).src;
  const galleryImages = customPhotos.length > 0 ? customPhotos : [presetSrc];
  const currentImgSrc = galleryImages[Math.min(activePhotoIdx, galleryImages.length - 1)] || presetSrc;

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const next = [...customPhotos];
    for (const file of Array.from(files)) {
      if (next.length >= 4) {
        onNotify('Максимум 4 фотографии на один ноутбук.', 'info');
        break;
      }
      try {
        const compressed = await compressImageFileToDataUrl(file);
        next.push(compressed);
      } catch {
        onNotify(`Не удалось обработать фото ${file.name}`, 'error');
      }
    }
    await onSave(laptop.id, { customPhotos: next });
    setActivePhotoIdx(Math.max(0, next.length - 1));
    onNotify('Фотография добавлена в карточку', 'success');
  };

  const handleRemovePhoto = async (idx: number) => {
    const next = customPhotos.filter((_, i) => i !== idx);
    await onSave(laptop.id, { customPhotos: next });
    setActivePhotoIdx(0);
    onNotify('Фотография удалена', 'info');
  };

  const handleSaveSpecs = async () => {
    const cleanedCode = draft.code.trim().toUpperCase();
    if (!cleanedCode) {
      onNotify('Номер ноутбука не может быть пустым.', 'error');
      return;
    }
    const duplicate = allLaptops.find(
      (l) => !l.deletedAtIso && l.id !== laptop.id && l.code.toUpperCase() === cleanedCode,
    );
    if (duplicate) {
      onNotify(`Номер ${cleanedCode} уже используется.`, 'error');
      return;
    }

    const cleanedHost = draft.hostname.trim();
    const prevHostUpper = (laptop.hostname || '').trim().toUpperCase();
    const nextHostUpper = cleanedHost.toUpperCase();
    if (cleanedHost && nextHostUpper !== prevHostUpper) {
      const dupHost = allLaptops.find(
        (l) =>
          !l.deletedAtIso &&
          l.id !== laptop.id &&
          (l.hostname || '').trim().toUpperCase() === nextHostUpper,
      );
      if (dupHost) {
        onNotify(
          `Имя ПК «${cleanedHost}» уже используется в карточке ${dupHost.code}. Укажите другое имя или сначала исправьте ту карточку.`,
          'error',
        );
        return;
      }
    }

    const ramNum = Math.max(0, Number(draft.ramGb) || 0);
    const diskTotalNum = Math.max(0, Number(draft.diskTotalGb) || 0);
    const ssdFreeNum = Math.max(0, Number(draft.ssdFreeGb) || 0);
    const wearNum = Math.max(0, Math.min(100, Number(draft.batteryWearPct) || 0));
    const cyclesNum = Math.max(0, Math.round(Number(draft.batteryCycles) || 0));
    const nextCheck: ManualCheck = { ...laptop.manualCheck, notes: draft.notes.trim() };

    const evalRes = evaluateHealthAndAdvice(
      {
        ramGb: ramNum,
        ssdFreeGb: ssdFreeNum,
        batteryWearPct: wearNum,
        batteryChargePct: laptop.batteryChargePct,
        batteryRuntimeMin: laptop.batteryRuntimeMin,
        batteryDead: laptop.batteryDead,
        powerOnline: laptop.powerOnline,
        smartWarning: laptop.smartWarning,
        defenderStatus: laptop.defenderStatus,
        unsecuredAccount: laptop.unsecuredAccount,
        criticalErrorsCount: laptop.criticalErrorsCount,
        installedGames: laptop.installedGames,
        startupItems: laptop.startupItems,
        gpu: draft.gpu.trim(),
        cpu: draft.cpu.trim(),
        manualCheck: nextCheck,
        rawReportSnippet: laptop.rawReportSnippet,
      },
      settings,
    );

    const cleanGoogleUrl = draft.googleRemoteUrl.trim();
    const safeGoogleUrl = /^https?:\/\//i.test(cleanGoogleUrl) ? cleanGoogleUrl : '';

    await onSave(laptop.id, {
      code: cleanedCode,
      model: draft.model.trim() || 'Модель не указана',
      hostname: cleanedHost,
      os: draft.os.trim(),
      cpu: draft.cpu.trim(),
      gpu: draft.gpu.trim(),
      ramGb: ramNum,
      diskTotalGb: diskTotalNum,
      ssdFreeGb: ssdFreeNum,
      batteryWearPct: wearNum,
      batteryCycles: cyclesNum,
      googleRemoteUrl: safeGoogleUrl,
      identifyingMarks: draft.identifyingMarks.trim(),
      chassisType: draft.chassisType,
      manualCheck: nextCheck,
      powerTier: evalRes.powerTier,
      compatibility: evalRes.compatibility,
      autoHealthStatus: evalRes.autoHealthStatus,
      healthStatus: laptop.manualOverrideReason ? laptop.healthStatus : evalRes.autoHealthStatus,
      summaryShort: evalRes.summaryShort,
      summaryMaster: evalRes.summaryMaster,
      upgradeAdvice: evalRes.upgradeAdvice,
      actionsForCoord: evalRes.actionsForCoord,
      actionsForMaster: evalRes.actionsForMaster,
    });

    setRemoteUrlInput(safeGoogleUrl);
    setEditingSpecs(false);
    onNotify('Изменения сохранены', 'success');
  };

  const handleToggleCheck = async (key: keyof Omit<ManualCheck, 'notes'>) => {
    const nextCheck: ManualCheck = {
      ...laptop.manualCheck,
      [key]: !laptop.manualCheck[key],
      notes: draft.notes,
    };
    const evalRes = evaluateHealthAndAdvice(
      {
        ramGb: laptop.ramGb,
        ssdFreeGb: laptop.ssdFreeGb,
        batteryWearPct: laptop.batteryWearPct,
        batteryChargePct: laptop.batteryChargePct,
        batteryRuntimeMin: laptop.batteryRuntimeMin,
        batteryDead: laptop.batteryDead,
        powerOnline: laptop.powerOnline,
        smartWarning: laptop.smartWarning,
        defenderStatus: laptop.defenderStatus,
        unsecuredAccount: laptop.unsecuredAccount,
        criticalErrorsCount: laptop.criticalErrorsCount,
        installedGames: laptop.installedGames,
        startupItems: laptop.startupItems,
        gpu: laptop.gpu,
        cpu: laptop.cpu,
        manualCheck: nextCheck,
        rawReportSnippet: laptop.rawReportSnippet,
      },
      settings,
    );
    await onSave(laptop.id, {
      manualCheck: nextCheck,
      autoHealthStatus: evalRes.autoHealthStatus,
      healthStatus: laptop.manualOverrideReason ? laptop.healthStatus : evalRes.autoHealthStatus,
      summaryShort: evalRes.summaryShort,
      summaryMaster: evalRes.summaryMaster,
      actionsForCoord: evalRes.actionsForCoord,
      actionsForMaster: evalRes.actionsForMaster,
    });
  };

  const handleCopyManager = () => {
    const text = formatManagerReport(laptop, LOCATION_LABELS[laptop.locationKey]);
    navigator.clipboard?.writeText(text);
    onNotify('Отчёт для управляющей скопирован', 'success');
  };

  const aiPromptText = buildAiPromptForLaptop(
    laptop,
    LOCATION_LABELS[laptop.locationKey],
    whitelistApps,
  );

  const handleCopyAiPrompt = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(aiPromptText);
        setAiPromptCopied(true);
        setTimeout(() => setAiPromptCopied(false), 2500);
        onNotify('Промт скопирован — вставьте его в ChatGPT, Gemini или DeepSeek', 'success');
      } else {
        setShowAiPrompt(true);
        onNotify('Скопируйте текст промта из окна ниже и вставьте в любой ИИ-чат', 'info');
      }
    } catch {
      setShowAiPrompt(true);
      onNotify('Не удалось скопировать автоматически — скопируйте текст из окна ниже', 'info');
    }
  };

  const handleCommand = async (type: CommandType) => {
    setRunningCmd(type);
    try {
      await onQueueCommand(laptop, type);
    } finally {
      setRunningCmd(null);
    }
  };

  const laptopCommands = commands.filter((c) => c.laptopId === laptop.id);
  const pendingLaptopCmdsCount = laptopCommands.filter(
    (c) => c.status === 'queued' || c.status === 'sent',
  ).length;
  const finishedLaptopCmdsCount = laptopCommands.length - pendingLaptopCmdsCount;
  const normalizedHost = (laptop.hostname || '').trim().toUpperCase();
  const duplicateHostLaptops = normalizedHost
    ? allLaptops.filter(
        (l) =>
          !l.deletedAtIso &&
          l.id !== laptop.id &&
          (l.hostname || '').trim().toUpperCase() === normalizedHost,
      )
    : [];
  const draftHostUpper = draft.hostname.trim().toUpperCase();
  const draftHostConflict = draftHostUpper
    ? allLaptops.find(
        (l) =>
          !l.deletedAtIso &&
          l.id !== laptop.id &&
          (l.hostname || '').trim().toUpperCase() === draftHostUpper,
      )
    : undefined;
  const lastSeenMs = laptop.lastSeenAtIso ? Date.now() - new Date(laptop.lastSeenAtIso).getTime() : Infinity;
  const isRecentlyOnline = laptop.agentConnected && lastSeenMs < 15 * 60 * 1000;
  const breakdown = buildLaptopDiagnosticsBreakdown(laptop, settings);

  const statusTone =
    laptop.healthStatus === 'green'
      ? 'text-[#16A34A]'
      : laptop.healthStatus === 'yellow'
        ? 'text-[#D97706]'
        : 'text-[#DC2626]';
  const StatusIcon =
    laptop.healthStatus === 'green' ? CheckCircle2 : laptop.healthStatus === 'yellow' ? AlertTriangle : XCircle;
  const fixHeadline =
    breakdown.overallFixMode === 'master'
      ? 'Вердикт: нужен осмотр или ремонт у мастера'
      : breakdown.overallFixMode === 'self'
        ? 'Вердикт: нести в ремонт не нужно — мелкие замечания исправимы самим'
        : 'Вердикт: всё работает отлично, готов к урокам';

  return (
    <div className="space-y-6 animate-fade-up print-only-panel">
      {/* Top Breadcrumb & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Все ноутбуки
          </button>
          <div className="hidden sm:flex items-center gap-2 text-xs text-[#64748B] truncate">
            <span>{LOCATION_LABELS[laptop.locationKey]}</span>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-semibold text-[#111827]">{laptop.code}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenActivity && (
            <button
              type="button"
              onClick={() => onOpenActivity(laptop.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5 text-[#2563EB]" />
              Активность
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyManager}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            Для управляющей
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Печать / PDF
          </button>
          <a
            href={`#laptop=${encodeURIComponent(laptop.id)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] whitespace-nowrap"
            title="Открыть эту карточку в новой вкладке браузера"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            В отдельной вкладке
          </a>
          <button
            type="button"
            onClick={() => onMoveToTrash(laptop.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-red-200 text-[#DC2626] rounded-xl hover:bg-red-50 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            В корзину
          </button>
        </div>
      </div>

      {/* Storefront-style Hero Card: Gallery Left + Identity & Status Controls Right */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 lg:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Product Gallery */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
            <div className="relative aspect-[4/3] w-full rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] overflow-hidden">
              <img
                src={currentImgSrc}
                alt={`Ноутбук ${laptop.code} ${laptop.model}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Thumbnail strip & photo controls */}
            <div className="space-y-2.5 no-print">
              <div className="flex flex-wrap items-center gap-2">
                {galleryImages.map((src, idx) => (
                  <div key={`${src.slice(0, 24)}_${idx}`} className="relative group">
                    <button
                      type="button"
                      onClick={() => setActivePhotoIdx(idx)}
                      className={`w-16 h-12 rounded-lg border overflow-hidden transition-all ${
                        activePhotoIdx === idx
                          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                          : 'border-[#E5E7EB] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <img
                        src={src}
                        alt={`Фото ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    {customPhotos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(idx)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#111827] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Удалить фото"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}

                {customPhotos.length < 4 && (
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="h-12 px-3 rounded-lg border border-dashed border-[#CBD5E1] hover:border-[#2563EB] text-xs font-medium text-[#475569] hover:text-[#2563EB] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ImagePlus className="w-4 h-4" />
                    Загрузить фото
                  </button>
                )}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleUploadPhotos(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {customPhotos.length === 0 && (
                <div className="flex items-center gap-2 text-xs text-[#64748B]">
                  <span>Вид по умолчанию:</span>
                  <select
                    value={laptop.chassisType}
                    onChange={(e) => onSave(laptop.id, { chassisType: e.target.value as ChassisType })}
                    className="px-2 py-1 text-xs border border-[#E5E7EB] rounded-lg bg-white text-[#111827]"
                  >
                    {Object.entries(CHASSIS_IMAGES).map(([k, m]) => (
                      <option key={k} value={k}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Right: Title, Verdict, Manual Statuses & Google Remote Desktop */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              {/* Quiet metadata line */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                <span>{LOCATION_LABELS[laptop.locationKey]}</span>
                <span aria-hidden="true">·</span>
                <span>{USAGE_STATUS_LABELS[laptop.usageStatus]}</span>
                <span aria-hidden="true">·</span>
                <span>Мощность: {POWER_TIER_LABELS[laptop.powerTier]}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{laptop.hostname || 'Без имени ПК'}</span>
              </div>

              {/* Main Product Heading */}
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="text-2xl sm:text-3xl font-bold font-mono text-[#111827] tracking-tight">
                      {laptop.code}
                    </h2>
                    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${statusTone}`}>
                      <StatusIcon className="w-4 h-4" />
                      {HEALTH_LABELS[laptop.healthStatus]}
                    </span>
                  </div>
                  <div className="text-base sm:text-lg font-semibold text-[#111827] mt-1">
                    {laptop.model || 'Модель не указана'}
                  </div>
                  {laptop.identifyingMarks && (
                    <div className="text-sm text-[#475569] mt-1">
                      Приметы в классе: <span className="text-[#111827]">{laptop.identifyingMarks}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingSpecs(true);
                    setTab('specs');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg no-print whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Редактировать
                </button>
              </div>

              {duplicateHostLaptops.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1 no-print">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Обнаружен дубль имени компьютера (COMPUTERNAME):{' '}
                      <span className="font-mono">{laptop.hostname}</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900 pl-6 leading-relaxed">
                    Такое же имя уже указано у{' '}
                    {duplicateHostLaptops.map((dup, idx) => (
                      <span key={dup.id}>
                        {idx > 0 ? ', ' : ''}
                        <button
                          type="button"
                          onClick={() => onOpenLaptop?.(dup.id)}
                          className="font-mono font-semibold text-[#2563EB] hover:underline"
                        >
                          {dup.code} ({LOCATION_LABELS[dup.locationKey]})
                        </button>
                      </span>
                    ))}
                    . Исправьте имя или удалите лишнюю карточку, чтобы отчёты не путались.
                  </p>
                </div>
              )}

              {/* Store-style Variant / Status Selectors */}
              <div className="pt-4 border-t border-[#F1F5F9] space-y-3.5 no-print">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs font-medium text-[#64748B] mb-1.5">Локация</div>
                    <div className="inline-flex items-center p-1 bg-[#F3F4F6] rounded-xl">
                      {(['pobeda', 'mongora'] as LocationKey[]).map((locKey) => (
                        <button
                          key={locKey}
                          type="button"
                          onClick={() => onSave(laptop.id, { locationKey: locKey })}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                            laptop.locationKey === locKey
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#64748B] hover:text-[#111827]'
                          }`}
                        >
                          {LOCATION_LABELS[locKey]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-[#64748B] mb-1.5">Статус использования</div>
                    <div className="inline-flex items-center p-1 bg-[#F3F4F6] rounded-xl">
                      {(['active', 'reserve', 'repair'] as UsageStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onSave(laptop.id, { usageStatus: st })}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                            laptop.usageStatus === st
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#64748B] hover:text-[#111827]'
                          }`}
                        >
                          {USAGE_STATUS_LABELS[st]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-medium text-[#64748B]">
                      Состояние вручную (автооценка: {HEALTH_LABELS[laptop.autoHealthStatus]})
                    </span>
                    {laptop.manualOverrideReason && (
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideReason('');
                          onSave(laptop.id, {
                            healthStatus: laptop.autoHealthStatus,
                            manualOverrideReason: '',
                          });
                        }}
                        className="text-xs text-[#2563EB] hover:underline"
                      >
                        Вернуть автооценку
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-1 bg-[#F3F4F6] rounded-xl">
                      {(['green', 'yellow', 'red'] as HealthStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            const customReason = overrideReason.trim();
                            const isAuto = st === laptop.autoHealthStatus && !customReason;
                            if (isAuto) setOverrideReason('');
                            onSave(laptop.id, {
                              healthStatus: st,
                              manualOverrideReason: isAuto
                                ? ''
                                : customReason || `Выбрано вручную (${HEALTH_LABELS[st]})`,
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                            laptop.healthStatus === st
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#64748B] hover:text-[#111827]'
                          }`}
                        >
                          {HEALTH_LABELS[st]}
                        </button>
                      ))}
                    </div>
                    <input
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Причина (необязательно)"
                      className="flex-1 min-w-[180px] px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Plain summary */}
              <div className="pt-4 border-t border-[#F1F5F9] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 no-print">
                  <div className="inline-flex items-center gap-1 p-0.5 bg-[#F3F4F6] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setViewMode('simple')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        viewMode === 'simple' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'
                      }`}
                    >
                      Просто о главном
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('master')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        viewMode === 'master' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'
                      }`}
                    >
                      Для мастера
                    </button>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <HoverTooltip
                      title="Готовый промт для любого ИИ"
                      description="Копирует запрос со всеми характеристиками, ошибками Windows и логом отчёта. Вставьте его в ChatGPT, Gemini или DeepSeek, чтобы получить подробный совет."
                    >
                      <button
                        type="button"
                        onClick={handleCopyAiPrompt}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                          aiPromptCopied
                            ? 'text-[#16A34A] bg-emerald-50 border border-emerald-200'
                            : 'text-[#2563EB] bg-blue-50 hover:bg-blue-100'
                        }`}
                      >
                        {aiPromptCopied ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {aiPromptCopied ? 'Промт скопирован' : 'Промт для ИИ'}
                      </button>
                    </HoverTooltip>
                    <HoverTooltip
                      title="Посмотреть или поправить текст промта"
                      description="Откроет готовый текст запроса прямо здесь, чтобы прочитать, дополнить своими вопросами или скопировать вручную."
                    >
                      <button
                        type="button"
                        onClick={() => setShowAiPrompt((v) => !v)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#111827] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E5E7EB] rounded-lg transition-colors"
                      >
                        {showAiPrompt ? 'Скрыть текст' : 'Текст'}
                      </button>
                    </HoverTooltip>
                  </div>
                </div>

                {showAiPrompt && (
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] space-y-2 no-print">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#374151]">
                        Готовый промт — скопируйте и вставьте в ChatGPT, Gemini или DeepSeek
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyAiPrompt}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors"
                        >
                          <Copy className="w-3 h-3" />
                          Копировать
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAiPrompt(false)}
                          className="p-1 text-[#64748B] hover:text-[#111827] rounded-md"
                          aria-label="Закрыть окно промта"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      readOnly
                      value={aiPromptText}
                      onFocus={(e) => e.currentTarget.select()}
                      rows={8}
                      className="w-full p-2.5 text-xs font-mono leading-relaxed text-[#1E293B] bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                )}

                <p className="text-sm leading-relaxed text-[#111827]">
                  {viewMode === 'simple' ? laptop.summaryShort : laptop.summaryMaster}
                </p>

                {viewMode === 'simple' && (
                  <div
                    className={`text-xs font-semibold ${
                      breakdown.overallFixMode === 'master'
                        ? 'text-[#DC2626]'
                        : breakdown.overallFixMode === 'self'
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]'
                    }`}
                  >
                    {fixHeadline}
                  </div>
                )}

                {laptop.manualOverrideReason && laptop.healthStatus !== laptop.autoHealthStatus && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                    <span>
                      Сверху статус выбран вручную («{laptop.manualOverrideReason}»). По точному расчёту отчёта:{' '}
                      <strong>{HEALTH_LABELS[laptop.autoHealthStatus]}</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOverrideReason('');
                        onSave(laptop.id, {
                          healthStatus: laptop.autoHealthStatus,
                          manualOverrideReason: '',
                        });
                      }}
                      className="font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                    >
                      Вернуть автооценку
                    </button>
                  </div>
                )}

                {viewMode === 'simple' && laptop.actionsForCoord.length > 0 && (
                  <div className="text-xs text-[#475569]">
                    <span className="font-semibold text-[#111827]">Что сделать самим: </span>
                    {laptop.actionsForCoord.join(' · ')}
                  </div>
                )}
                {viewMode === 'master' && laptop.actionsForMaster.length > 0 && (
                  <div className="text-xs text-[#475569]">
                    <span className="font-semibold text-[#111827]">Задачи мастеру: </span>
                    {laptop.actionsForMaster.join(' · ')}
                  </div>
                )}
              </div>
            </div>

            {/* Remote Access & On-demand Diagnostic Action Bar */}
            <div className="pt-4 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="min-w-0">
                <div className="text-xs text-[#64748B]">Удалённое подключение и свежая проверка</div>
                <div className="text-xs font-medium text-[#111827] mt-0.5 truncate">
                  {laptop.googleRemoteUrl
                    ? 'Прямая ссылка на экран в Google сохранена'
                    : `Google Remote Desktop · выберите ${laptop.code} в списке`}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <HoverTooltip
                  title="Запросить свежий отчёт"
                  description={
                    laptop.hostname
                      ? 'Отправит агенту на ноутбуке задачу заново проверить батарею, диск и ошибки прямо сейчас (обновится автоматически).'
                      : 'Заработает автоматически, как только агент ноутбука отправит первый отчёт в общую папку.'
                  }
                >
                  <button
                    type="button"
                    disabled={runningCmd !== null || !laptop.hostname}
                    onClick={() => handleCommand('collect_report_now')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#2563EB] ${runningCmd === 'collect_report_now' ? 'animate-spin' : ''}`} />
                    {runningCmd === 'collect_report_now' ? 'Запрашиваем...' : 'Запросить свежий отчёт'}
                  </button>
                </HoverTooltip>
                <HoverTooltip
                  title="Удалённый рабочий стол Google"
                  description={
                    laptop.googleRemoteUrl
                      ? 'Сразу откроет экран этого ноутбука в новой вкладке браузера.'
                      : 'Откроет список всех ноутбуков в Google Remote Desktop — выберите нужный компьютер для подключения.'
                  }
                >
                  <a
                    href={
                      laptop.googleRemoteUrl && /^https?:\/\//i.test(laptop.googleRemoteUrl)
                        ? laptop.googleRemoteUrl
                        : 'https://remotedesktop.google.com/access'
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {laptop.googleRemoteUrl ? 'Открыть экран (Google)' : 'Экраны Google'}
                  </a>
                </HoverTooltip>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4-Column Key Specs Strip right below Hero */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="text-xs text-[#64748B]">Оперативная память</div>
          <div className="text-2xl font-mono font-semibold text-[#111827] tabular-nums mt-1">
            {laptop.ramGb || '—'} ГБ
          </div>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="text-xs text-[#64748B]">Свободно на SSD</div>
          <div
            className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
              laptop.ssdFreeGb > 0 && laptop.ssdFreeGb < (settings?.diskWarnGb ?? 25) ? 'text-[#D97706]' : 'text-[#111827]'
            }`}
          >
            {laptop.ssdFreeGb || '—'} ГБ
          </div>
          {laptop.diskTotalGb > 0 && (
            <div className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
              из {laptop.diskTotalGb} ГБ
            </div>
          )}
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="text-xs text-[#64748B]">Батарея и автономность</div>
          <div
            className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
              laptop.batteryDead || laptop.batteryWearPct >= 55
                ? 'text-[#DC2626]'
                : laptop.batteryWearPct >= (settings?.batteryWarnPct ?? 25)
                  ? 'text-[#D97706]'
                  : 'text-[#16A34A]'
            }`}
          >
            {laptop.batteryDead
              ? 'Не держит'
              : laptop.batteryRuntimeMin
                ? formatBatteryRuntime(laptop.batteryRuntimeMin)
                : `−${laptop.batteryWearPct}%`}
          </div>
          <div className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
            {[
              `износ ${laptop.batteryWearPct}%`,
              laptop.batteryChargePct !== undefined ? `заряд ${laptop.batteryChargePct}%` : '',
              laptop.batteryCycles ? `${laptop.batteryCycles} цик.` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
          <div className="text-xs text-[#64748B]">Питание и защита</div>
          <div className="text-base font-semibold text-[#111827] mt-1">
            {laptop.powerOnline ? 'От сети' : 'От батареи'}
          </div>
          <div className="text-xs text-[#64748B] mt-0.5 truncate">{laptop.defenderStatus || 'Не проверено'}</div>
        </div>
      </div>

      {/* Node-by-Node Human-Readable Diagnostics Breakdown */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#111827]">Что работает, а что требует внимания</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Понятная расшифровка состояния по каждому узлу: где можно поправить самим, а где нужен мастер.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
            {laptop.lastReportAtIso && (
              <span className="text-[#64748B] font-mono tabular-nums">
                Отчёт от {new Date(laptop.lastReportAtIso).toLocaleString('ru-RU')}
              </span>
            )}
            <button
              type="button"
              disabled={runningCmd !== null || !laptop.hostname}
              onClick={() => handleCommand('collect_report_now')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg disabled:opacity-50 whitespace-nowrap no-print"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#2563EB] ${runningCmd === 'collect_report_now' ? 'animate-spin' : ''}`} />
              Обновить отчёт
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#F1F5F9]">
          {breakdown.allNodes.map((node) => {
            const NodeIcon = NODE_ICONS[node.key];
            const nodeTone =
              node.status === 'ok'
                ? 'text-[#16A34A]'
                : node.status === 'warn'
                  ? 'text-[#D97706]'
                  : 'text-[#DC2626]';
            const statusText =
              node.status === 'ok' ? 'Норма' : node.status === 'warn' ? 'Внимание' : 'Нужен ремонт';
            const fixLabel =
              node.fixMode === 'master'
                ? 'Нужен мастер'
                : node.fixMode === 'self'
                  ? 'Исправимо самим'
                  : 'Всё в порядке';

            return (
              <div key={node.key} className="px-6 py-4 space-y-2.5">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <NodeIcon className={`w-5 h-5 shrink-0 mt-0.5 ${nodeTone}`} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-sm font-semibold text-[#111827]">{node.title}</span>
                        <span className={`text-xs font-medium ${nodeTone}`}>{statusText}</span>
                        <span className="text-xs font-mono text-[#64748B] tabular-nums">{node.shortBadge}</span>
                      </div>
                      <p className="text-sm text-[#334155] leading-relaxed">{node.humanSummary}</p>
                      <p className="text-xs text-[#475569]">
                        <span className={`font-semibold ${nodeTone}`}>{fixLabel}:</span> {node.advice}
                      </p>
                    </div>
                  </div>

                  {node.recommendedCommand && (
                    <button
                      type="button"
                      disabled={runningCmd !== null || !laptop.hostname}
                      onClick={() => handleCommand(node.recommendedCommand!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F8FAFC] border border-[#E5E7EB] hover:border-[#2563EB] text-[#111827] rounded-lg whitespace-nowrap shrink-0 self-start disabled:opacity-50 no-print"
                    >
                      {runningCmd === node.recommendedCommand ? 'Отправка...' : node.recommendedCommandLabel}
                    </button>
                  )}
                </div>

                {node.key === 'system' && breakdown.windowsErrors.length > 0 && (
                  <div className="pl-8 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowWindowsErrors((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline no-print"
                    >
                      {showWindowsErrors ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      {showWindowsErrors
                        ? `Скрыть расшифровку сбоев Windows (${breakdown.windowsErrors.length})`
                        : `Посмотреть расшифровку сбоев Windows (${breakdown.windowsErrors.length})`}
                    </button>

                    {showWindowsErrors && (
                      <div className="mt-2.5 divide-y divide-[#E5E7EB] bg-[#F8FAFC] rounded-xl px-4">
                        {breakdown.windowsErrors.map((err, idx) => (
                          <div key={`${err.rawLine}_${idx}`} className="py-2.5 space-y-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[#111827]">
                                {err.titleRu}{' '}
                                <span
                                  className={`font-medium ${
                                    err.canSelfFix ? 'text-[#D97706]' : 'text-[#DC2626]'
                                  }`}
                                >
                                  · {err.canSelfFix ? 'обычно не поломка' : 'проверить если тормозит'}
                                </span>
                              </span>
                              {err.timestamp && (
                                <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                                  {err.timestamp}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#475569] leading-snug">{err.explanationRu}</p>
                            <div className="text-[11px] font-mono text-[#94A3B8] truncate">{err.rawLine}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Product Details Tabs */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="px-6 border-b border-[#E5E7EB] flex items-center gap-6 overflow-x-auto no-print">
          {(
            [
              { id: 'specs', label: 'Характеристики и осмотр' },
              { id: 'programs', label: 'Программы KIBERone' },
              { id: 'software', label: 'Софт и риски' },
              { id: 'remote', label: 'Удалённые действия' },
              { id: 'raw', label: 'Сырой отчёт и история' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'border-[#2563EB] text-[#2563EB]'
                  : 'border-transparent text-[#64748B] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 lg:p-8 space-y-8">
          {tab === 'specs' && (
            <>
              {/* Retail-style Specification Table + Full Edit Mode */}
              <div>
                <div className="flex items-center justify-between gap-4 mb-4">
                  <h3 className="text-base font-semibold text-[#111827]">Технические характеристики</h3>
                  {!editingSpecs ? (
                    <button
                      type="button"
                      onClick={() => setEditingSpecs(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg no-print"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Изменить данные
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 no-print">
                      <button
                        type="button"
                        onClick={handleSaveSpecs}
                        className="px-3.5 py-1.5 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8]"
                      >
                        Сохранить изменения
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSpecs(false)}
                        className="px-3 py-1.5 text-xs text-[#64748B] hover:text-[#111827]"
                      >
                        Отмена
                      </button>
                    </div>
                  )}
                </div>

                {editingSpecs ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Номер ноутбука</span>
                      <input
                        value={draft.code}
                        onChange={(e) => setDraft((p) => ({ ...p, code: e.target.value }))}
                        className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Модель</span>
                      <input
                        value={draft.model}
                        onChange={(e) => setDraft((p) => ({ ...p, model: e.target.value }))}
                        className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Имя ПК (Windows)</span>
                      <input
                        value={draft.hostname}
                        onChange={(e) => setDraft((p) => ({ ...p, hostname: e.target.value }))}
                        className={`w-full px-3 py-2 text-sm font-mono text-[#111827] border rounded-lg ${
                          draftHostConflict ? 'border-amber-400 bg-amber-50/40' : 'border-[#E5E7EB]'
                        }`}
                      />
                      {draftHostConflict && (
                        <span className="block text-[11px] text-amber-800">
                          Совпадает с {draftHostConflict.code} ({LOCATION_LABELS[draftHostConflict.locationKey]})
                        </span>
                      )}
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Процессор</span>
                      <input
                        value={draft.cpu}
                        onChange={(e) => setDraft((p) => ({ ...p, cpu: e.target.value }))}
                        className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Видеокарта</span>
                      <input
                        value={draft.gpu}
                        onChange={(e) => setDraft((p) => ({ ...p, gpu: e.target.value }))}
                        className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Операционная система</span>
                      <input
                        value={draft.os}
                        onChange={(e) => setDraft((p) => ({ ...p, os: e.target.value }))}
                        className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>ОЗУ (ГБ)</span>
                      <input
                        type="number"
                        value={draft.ramGb}
                        onChange={(e) => setDraft((p) => ({ ...p, ramGb: e.target.value }))}
                        className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>SSD всего / свободно (ГБ)</span>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          value={draft.diskTotalGb}
                          onChange={(e) => setDraft((p) => ({ ...p, diskTotalGb: e.target.value }))}
                          placeholder="Всего"
                          className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                        />
                        <input
                          type="number"
                          value={draft.ssdFreeGb}
                          onChange={(e) => setDraft((p) => ({ ...p, ssdFreeGb: e.target.value }))}
                          placeholder="Свободно"
                          className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                        />
                      </div>
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Износ АКБ (%) / циклы</span>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          value={draft.batteryWearPct}
                          onChange={(e) => setDraft((p) => ({ ...p, batteryWearPct: e.target.value }))}
                          placeholder="Износ %"
                          className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                        />
                        <input
                          type="number"
                          value={draft.batteryCycles}
                          onChange={(e) => setDraft((p) => ({ ...p, batteryCycles: e.target.value }))}
                          placeholder="Циклы"
                          className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                        />
                      </div>
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1">
                      <span>Прямая ссылка Google Remote Desktop</span>
                      <input
                        value={draft.googleRemoteUrl}
                        onChange={(e) => setDraft((p) => ({ ...p, googleRemoteUrl: e.target.value }))}
                        placeholder="https://remotedesktop.google.com/access/session/..."
                        className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1 sm:col-span-2">
                      <span>Особые приметы в классе</span>
                      <input
                        value={draft.identifyingMarks}
                        onChange={(e) => setDraft((p) => ({ ...p, identifyingMarks: e.target.value }))}
                        className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                    <label className="text-xs text-[#64748B] space-y-1 sm:col-span-3">
                      <span>Заметки координатора</span>
                      <textarea
                        rows={2}
                        value={draft.notes}
                        onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                        className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1F5F9] border-t border-b border-[#E5E7EB] text-sm">
                    {[
                      ['Номер в школе', laptop.code],
                      ['Модель', laptop.model || '—'],
                      ['Процессор', laptop.cpu || '—'],
                      ['Видеокарта', laptop.gpu || '—'],
                      ['Оперативная память', laptop.ramGb ? `${laptop.ramGb} ГБ` : '—'],
                      [
                        'Накопитель SSD',
                        laptop.diskTotalGb || laptop.ssdFreeGb
                          ? `Свободно ${laptop.ssdFreeGb || '—'} ГБ из ${laptop.diskTotalGb || '—'} ГБ`
                          : '—',
                      ],
                      ['Операционная система', laptop.os || '—'],
                      ['Имя компьютера (Windows)', laptop.hostname || '—'],
                      ['Особые приметы', laptop.identifyingMarks || 'Не указаны'],
                      ['Заметки координатора', laptop.manualCheck?.notes || 'Нет заметок'],
                      ['Совет по апгрейду', laptop.upgradeAdvice || '—'],
                    ].map(([label, val]) => (
                      <div key={label} className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="text-[#64748B]">{label}</div>
                        <div className="sm:col-span-2 font-medium text-[#111827]">{val}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Physical checklist */}
              <div className="pt-2">
                <h3 className="text-base font-semibold text-[#111827] mb-3">
                  Чек-лист осмотра портов и периферии
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {CHECK_FIELDS.map(({ key, label }) => {
                    const ok = laptop.manualCheck?.[key] ?? true;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleToggleCheck(key)}
                        className={`px-3.5 py-2.5 rounded-xl border text-left text-sm flex items-center justify-between transition-colors ${
                          ok
                            ? 'bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F8FAFC]'
                            : 'bg-red-50 border-red-200 text-red-800'
                        }`}
                      >
                        <span>{label}</span>
                        <span className="text-xs font-medium">{ok ? 'Исправно' : 'Проблема'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'programs' && (
            <div className="space-y-4">
              <p className="text-sm text-[#64748B]">
                Оценка по железу ноутбука ({laptop.ramGb} ГБ ОЗУ · {laptop.gpu || 'встроенная графика'}).
              </p>
              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl overflow-hidden">
                {KIBERONE_PROGRAMS.map((prog) => {
                  const fit = laptop.compatibility?.[prog.key] || 'ok';
                  const fitLabel =
                    fit === 'great' ? 'Работает отлично' : fit === 'ok' ? 'Подойдёт с ограничениями' : 'Будет тормозить';
                  const fitColor =
                    fit === 'great' ? 'text-[#16A34A]' : fit === 'ok' ? 'text-[#D97706]' : 'text-[#DC2626]';
                  return (
                    <div key={prog.key} className="px-4 py-3.5 flex items-center justify-between gap-4 bg-white">
                      <div>
                        <div className="text-sm font-medium text-[#111827]">{prog.name}</div>
                        <div className="text-xs text-[#64748B]">{prog.note}</div>
                      </div>
                      <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${fitColor}`}>
                        {fitLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'software' && (
            <div className="space-y-6 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-[#E5E7EB]">
                  <div className="text-xs text-[#64748B]">Антивирус Windows Defender</div>
                  <div
                    className={`font-medium mt-1 ${
                      laptop.defenderStatus === 'Defender выключен' ? 'text-[#DC2626]' : 'text-[#111827]'
                    }`}
                  >
                    {laptop.defenderStatus || 'Не проверено'}
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-[#E5E7EB]">
                  <div className="text-xs text-[#64748B]">Пароль учётной записи</div>
                  <div className={`font-medium mt-1 ${laptop.unsecuredAccount ? 'text-[#D97706]' : 'text-[#16A34A]'}`}>
                    {laptop.unsecuredAccount ? 'Без пароля (лучше задать)' : 'Защищено / в норме'}
                  </div>
                </div>
              </div>

              {laptop.flags.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-[#64748B] mb-2">Метки и примечания</h4>
                  <ul className="space-y-1.5 text-sm text-[#111827]">
                    {laptop.flags.map((f, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        {f.includes('Рабочий VPN') ? (
                          <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                        )}
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-[#64748B] mb-2">
                  Обнаруженные игры и торренты ({laptop.installedGames.length})
                </h4>
                {laptop.installedGames.length === 0 ? (
                  <p className="text-xs text-[#64748B]">Посторонних игр не найдено.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-[#111827] font-mono">
                    {laptop.installedGames.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#64748B] mb-2">
                  Автозагрузка ({laptop.startupItems.length})
                </h4>
                {laptop.startupItems.length === 0 ? (
                  <p className="text-xs text-[#64748B]">Список автозагрузки пуст или не передан.</p>
                ) : (
                  <ul className="space-y-1 text-xs text-[#475569] font-mono break-all">
                    {laptop.startupItems.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {tab === 'remote' && (
            <div className="space-y-6">
              {/* Google Remote Desktop Card */}
              <div className="p-5 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#111827]">Удалённый рабочий стол Google</div>
                    <div className="text-xs text-[#64748B] mt-0.5">
                      Все подключённые ноутбуки открываются списком в одном Google-аккаунте. Чтобы открывался сразу экран {laptop.code}, вставьте его прямую ссылку ниже.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={
                        laptop.googleRemoteUrl && /^https?:\/\//i.test(laptop.googleRemoteUrl)
                          ? laptop.googleRemoteUrl
                          : 'https://remotedesktop.google.com/access'
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {laptop.googleRemoteUrl ? `Открыть ${laptop.code}` : 'Открыть все экраны'}
                    </a>
                    <a
                      href="https://remotedesktop.google.com/access"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] whitespace-nowrap"
                    >
                      Настроить / список Google
                    </a>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[#E5E7EB]">
                  <input
                    value={remoteUrlInput}
                    onChange={(e) => setRemoteUrlInput(e.target.value)}
                    placeholder="Прямая ссылка из адресной строки (например, https://remotedesktop.google.com/access/session/...)"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const trimmed = remoteUrlInput.trim();
                      if (trimmed && !/^https?:\/\//i.test(trimmed)) {
                        onNotify('Ссылка должна начинаться с https://', 'error');
                        return;
                      }
                      await onSave(laptop.id, { googleRemoteUrl: trimmed });
                      setDraft((p) => ({ ...p, googleRemoteUrl: trimmed }));
                      onNotify(
                        trimmed ? 'Прямая ссылка для этого ноутбука сохранена' : 'Прямая ссылка очищена',
                        'success',
                      );
                    }}
                    className="px-4 py-2 text-xs font-medium bg-[#111827] text-white rounded-lg hover:bg-[#1E293B] whitespace-nowrap"
                  >
                    Сохранить ссылку
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white border border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#2563EB]" />
                    {isRecentlyOnline ? 'Агент Google Диска на связи' : 'Агент Google Диска сейчас не в сети'}
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5">
                    {laptop.lastSeenAtIso
                      ? `Последний сигнал: ${new Date(laptop.lastSeenAtIso).toLocaleString('ru-RU')}`
                      : 'Агент ещё не подключался к этому ноутбуку'}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#111827] mb-1">Безопасные команды (белый список)</h4>
                <p className="text-xs text-[#64748B] mb-3">
                  Команда сохраняется в общую папку (Google Диск / Яндекс.Диск) и выполняется агентом на ноутбуке после включения и синхронизации.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {SAFE_COMMANDS_META.map((cmd) => (
                    <button
                      key={cmd.type}
                      type="button"
                      disabled={runningCmd !== null || !laptop.hostname}
                      onClick={() => handleCommand(cmd.type)}
                      className={`p-3.5 rounded-xl border text-left transition-colors disabled:opacity-50 ${
                        cmd.danger
                          ? 'border-red-200 bg-red-50/40 hover:bg-red-50'
                          : 'border-[#E5E7EB] bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className={`text-xs font-semibold ${cmd.danger ? 'text-[#DC2626]' : 'text-[#111827]'}`}>
                        {runningCmd === cmd.type ? 'Ставим в очередь...' : cmd.label}
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-0.5 leading-snug">{cmd.description}</div>
                    </button>
                  ))}
                </div>
              </div>

              {laptopCommands.length > 0 && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h4 className="text-sm font-semibold text-[#111827]">
                      Очередь и журнал команд ({laptopCommands.length})
                    </h4>
                    {onClearCommands && (
                      <div className="flex flex-wrap items-center gap-2">
                        {pendingLaptopCmdsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onClearCommands({ laptopId: laptop.id, mode: 'pending' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-amber-50 border border-amber-200 text-amber-900 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                          >
                            <X className="w-3 h-3" />
                            Очистить зависшие ({pendingLaptopCmdsCount})
                          </button>
                        )}
                        {finishedLaptopCmdsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onClearCommands({ laptopId: laptop.id, mode: 'finished' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-[#E5E7EB] text-[#475569] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
                          >
                            <Trash2 className="w-3 h-3" />
                            Очистить историю ({finishedLaptopCmdsCount})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl overflow-hidden text-xs">
                    {laptopCommands.slice(0, 15).map((c) => {
                      const meta = SAFE_COMMANDS_META.find((m) => m.type === c.commandType);
                      const isPending = c.status === 'queued' || c.status === 'sent';
                      const statusLabel =
                        c.status === 'queued'
                          ? 'Ждёт включения'
                          : c.status === 'sent'
                            ? 'Выполняется'
                            : c.status === 'done'
                              ? 'Готово'
                              : 'Ошибка';
                      const statusCls =
                        c.status === 'done'
                          ? 'text-[#16A34A]'
                          : c.status === 'error'
                            ? 'text-[#DC2626]'
                            : 'text-[#2563EB]';
                      return (
                        <div key={c.id} className="px-4 py-3 bg-white">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-[#111827]">{meta?.label || c.commandType}</span>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className={`font-medium ${statusCls}`}>{statusLabel}</span>
                              {isPending && onCancelCommand && (
                                <button
                                  type="button"
                                  onClick={() => onCancelCommand(c.id)}
                                  className="px-2 py-0.5 text-[11px] font-medium text-[#DC2626] bg-red-50 hover:bg-red-100 border border-red-200 rounded-md whitespace-nowrap"
                                >
                                  Отменить
                                </button>
                              )}
                            </div>
                          </div>
                          {c.resultMessage && <p className="text-[#64748B] mt-1">{c.resultMessage}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'raw' && (
            <div className="space-y-6">
              {snapshots.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-[#111827] mb-2">История проверок</h3>
                  <div className="divide-y divide-[#F1F5F9] border border-[#E5E7EB] rounded-xl text-xs">
                    {snapshots.slice(0, 8).map((sn) => (
                      <div key={sn.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-[#475569]">
                        <span className="font-mono">{new Date(sn.capturedAtIso).toLocaleString('ru-RU')}</span>
                        <span className="font-mono tabular-nums">
                          SSD {sn.ssdFreeGb} ГБ · АКБ {sn.batteryWearPct}% · {HEALTH_LABELS[sn.healthStatus]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-[#111827] mb-2">Исходный диагностический отчёт</h3>
                <pre className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] font-mono text-[11px] text-[#334155] whitespace-pre-wrap break-words overflow-x-auto">
                  {laptop.rawReportSnippet || 'Сырой отчёт для этой карточки ещё не загружен.'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
