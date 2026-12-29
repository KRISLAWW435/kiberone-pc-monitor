import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Printer,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CHASSIS_IMAGES,
  HEALTH_LABELS,
  KIBERONE_PROGRAMS,
  LOCATION_LABELS,
  POWER_TIER_LABELS,
  SAFE_COMMANDS_META,
  type AgentCommandRecord,
  type ChassisType,
  type CommandType,
  type DiagnosticSnapshot,
  type HealthStatus,
  type LaptopRecord,
  type LocationKey,
  type ManualCheck,
  type UsageStatus,
} from '../types';
import { evaluateHealthAndAdvice, formatManagerReport } from '../lib/diagnostics';
import { LaptopImage } from './LaptopImage';

interface LaptopDrawerProps {
  laptop: LaptopRecord;
  allLaptops: LaptopRecord[];
  commands: AgentCommandRecord[];
  snapshots: DiagnosticSnapshot[];
  whitelistApps: string[];
  onClose: () => void;
  onSave: (laptopId: string, patch: Partial<LaptopRecord>) => Promise<void>;
  onDelete: (laptopId: string) => Promise<void>;
  onQueueCommand: (laptop: LaptopRecord, type: CommandType) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type DrawerTab = 'main' | 'programs' | 'software' | 'remote' | 'raw';

const CHECK_FIELDS: Array<{ key: keyof Omit<ManualCheck, 'notes'>; label: string }> = [
  { key: 'usbOk', label: 'USB-порты' },
  { key: 'portsOk', label: 'HDMI / прочие порты' },
  { key: 'keyboardOk', label: 'Клавиатура' },
  { key: 'mouseOk', label: 'Мышка' },
  { key: 'chargerOk', label: 'Зарядка / гнездо' },
  { key: 'screenOk', label: 'Экран' },
  { key: 'soundOk', label: 'Звук / наушники' },
];

export function LaptopDrawer({
  laptop,
  allLaptops,
  commands,
  snapshots,
  whitelistApps,
  onClose,
  onSave,
  onDelete,
  onQueueCommand,
  onNotify,
}: LaptopDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('main');
  const [viewMode, setViewMode] = useState<'simple' | 'master'>('simple');
  const [aiLoading, setAiLoading] = useState(false);
  const [codeDraft, setCodeDraft] = useState(laptop.code);
  const [marksDraft, setMarksDraft] = useState(laptop.identifyingMarks);
  const [rustdeskDraft, setRustdeskDraft] = useState(laptop.rustdeskId);
  const [notesDraft, setNotesDraft] = useState(laptop.manualCheck?.notes || '');
  const [overrideReason, setOverrideReason] = useState(laptop.manualOverrideReason || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [runningCmd, setRunningCmd] = useState<CommandType | null>(null);

  useEffect(() => {
    setCodeDraft(laptop.code);
    setMarksDraft(laptop.identifyingMarks);
    setRustdeskDraft(laptop.rustdeskId);
    setNotesDraft(laptop.manualCheck?.notes || '');
    setOverrideReason(laptop.manualOverrideReason || '');
    setConfirmDelete(false);
  }, [laptop.id, laptop.code, laptop.identifyingMarks, laptop.rustdeskId, laptop.manualCheck?.notes, laptop.manualOverrideReason]);

  const handleToggleCheck = async (key: keyof Omit<ManualCheck, 'notes'>) => {
    const nextCheck: ManualCheck = {
      ...laptop.manualCheck,
      [key]: !laptop.manualCheck[key],
      notes: notesDraft,
    };
    const evalRes = evaluateHealthAndAdvice({
      ramGb: laptop.ramGb,
      ssdFreeGb: laptop.ssdFreeGb,
      batteryWearPct: laptop.batteryWearPct,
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
    });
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

  const handleSaveDetails = async () => {
    const cleanedCode = codeDraft.trim().toUpperCase();
    if (!cleanedCode) {
      onNotify('Номер ноутбука не может быть пустым.', 'error');
      return;
    }
    const duplicate = allLaptops.find((l) => l.id !== laptop.id && l.code.toUpperCase() === cleanedCode);
    if (duplicate) {
      onNotify(`Номер ${cleanedCode} уже используется.`, 'error');
      return;
    }
    await onSave(laptop.id, {
      code: cleanedCode,
      identifyingMarks: marksDraft.trim(),
      rustdeskId: rustdeskDraft.trim(),
      manualCheck: { ...laptop.manualCheck, notes: notesDraft.trim() },
    });
    onNotify('Данные карточки сохранены', 'success');
  };

  const handleCopyManager = () => {
    const text = formatManagerReport(laptop, LOCATION_LABELS[laptop.locationKey]);
    navigator.clipboard?.writeText(text);
    onNotify('Отчёт для управляющей скопирован', 'success');
  };

  const handleRunAiAnalysis = async () => {
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/analyze-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          laptop,
          rawSnippet: laptop.rawReportSnippet,
          whitelistApps,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        onNotify('ИИ-разбор доступен только при запуске с сервером и VPN. Точные правила оценки работают офлайн.', 'info');
        return;
      }
      const data = await resp.json();
      if (!resp.ok) {
        onNotify(data?.error || 'Не удалось выполнить ИИ-анализ.', 'error');
        return;
      }
      const a = data.analysis;
      await onSave(laptop.id, {
        summaryShort: String(a.summaryShort || laptop.summaryShort).slice(0, 600),
        summaryMaster: String(a.summaryMaster || laptop.summaryMaster).slice(0, 2000),
        upgradeAdvice: String(a.upgradeAdvice || laptop.upgradeAdvice).slice(0, 800),
        actionsForCoord: Array.isArray(a.actionsForCoord) ? a.actionsForCoord.map(String).slice(0, 12) : laptop.actionsForCoord,
        actionsForMaster: Array.isArray(a.actionsForMaster) ? a.actionsForMaster.map(String).slice(0, 12) : laptop.actionsForMaster,
      });
      onNotify('ИИ-разбор обновлён и сохранён в карточку', 'success');
    } catch {
      onNotify('ИИ-разбор доступен только при запуске с сервером и VPN. Точные правила оценки работают офлайн.', 'info');
    } finally {
      setAiLoading(false);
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
  const lastSeenMs = laptop.lastSeenAtIso ? Date.now() - new Date(laptop.lastSeenAtIso).getTime() : Infinity;
  const isRecentlyOnline = laptop.agentConnected && lastSeenMs < 15 * 60 * 1000;

  const statusTone =
    laptop.healthStatus === 'green'
      ? 'text-[#16A34A] bg-emerald-50 border-emerald-200'
      : laptop.healthStatus === 'yellow'
        ? 'text-[#D97706] bg-amber-50 border-amber-200'
        : 'text-[#DC2626] bg-red-50 border-red-200';

  const StatusIcon =
    laptop.healthStatus === 'green' ? CheckCircle2 : laptop.healthStatus === 'yellow' ? AlertTriangle : XCircle;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px] animate-backdrop-in no-print"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-2xl bg-white h-full border-l border-[#E5E7EB] shadow-2xl flex flex-col animate-drawer-in print-only-panel">
        {/* Top bar */}
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <LaptopImage
              chassisType={laptop.chassisType}
              code={laptop.code}
              className="w-20 h-15 rounded-xl border border-[#E5E7EB] shrink-0 hidden sm:block"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold font-mono text-[#111827]">{laptop.code}</h2>
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-lg border ${statusTone}`}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  {HEALTH_LABELS[laptop.healthStatus]}
                </span>
              </div>
              <div className="text-xs text-[#64748B] mt-1 truncate">
                {laptop.model || 'Модель не указана'} · {laptop.hostname || 'Без имени ПК'} · {POWER_TIER_LABELS[laptop.powerTier]}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2.5 no-print">
                <select
                  aria-label="Локация"
                  value={laptop.locationKey}
                  onChange={(e) => onSave(laptop.id, { locationKey: e.target.value as LocationKey })}
                  className="px-2.5 py-1 text-xs font-medium bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg text-[#111827]"
                >
                  <option value="pobeda">Победа</option>
                  <option value="mongora">Монгора</option>
                </select>
                <select
                  aria-label="Статус использования"
                  value={laptop.usageStatus}
                  onChange={(e) => onSave(laptop.id, { usageStatus: e.target.value as UsageStatus })}
                  className="px-2.5 py-1 text-xs font-medium bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg text-[#111827]"
                >
                  <option value="active">В работе</option>
                  <option value="reserve">В резерве</option>
                  <option value="repair">В ремонте</option>
                </select>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg transition-colors no-print"
            aria-label="Закрыть карточку"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action row */}
        <div className="px-6 py-2.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2 bg-[#FAFAFB] no-print">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyManager}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F3F4F6]"
            >
              <Copy className="w-3.5 h-3.5" />
              Для управляющей
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F3F4F6]"
            >
              <Printer className="w-3.5 h-3.5" />
              Печать / PDF
            </button>
          </div>
          <div>
            {confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDelete(laptop.id)}
                  className="px-2.5 py-1 text-xs font-medium bg-[#DC2626] text-white rounded-lg"
                >
                  Точно удалить
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1 text-xs text-[#64748B]"
                >
                  Нет
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#64748B] hover:text-[#DC2626] rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Удалить
              </button>
            )}
          </div>
        </div>

        {/* Verdict box */}
        <div className="px-6 py-4 border-b border-[#E5E7EB] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#E5E7EB]/60 rounded-lg no-print">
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
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors disabled:opacity-60 no-print"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiLoading ? 'Анализируем...' : 'ИИ-разбор отчёта'}
            </button>
          </div>

          <p className="text-sm leading-relaxed text-[#111827]">
            {viewMode === 'simple' ? laptop.summaryShort : laptop.summaryMaster}
          </p>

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

        {/* Tabs */}
        <div className="px-6 border-b border-[#E5E7EB] flex items-center gap-5 overflow-x-auto no-print">
          {(
            [
              { id: 'main', label: 'Главное' },
              { id: 'programs', label: 'Программы' },
              { id: 'software', label: 'Софт и риски' },
              { id: 'remote', label: 'Удалённые действия' },
              { id: 'raw', label: 'Сырой отчёт' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'border-[#2563EB] text-[#2563EB]'
                  : 'border-transparent text-[#64748B] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {tab === 'main' && (
            <>
              {/* Key hardware metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#E5E7EB]">
                <div>
                  <div className="text-xs text-[#64748B]">ОЗУ</div>
                  <div className="text-lg font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                    {laptop.ramGb || '—'} ГБ
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">SSD свободно</div>
                  <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${laptop.ssdFreeGb > 0 && laptop.ssdFreeGb < 25 ? 'text-[#D97706]' : 'text-[#111827]'}`}>
                    {laptop.ssdFreeGb || '—'} ГБ
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Износ АКБ</div>
                  <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${laptop.batteryWearPct >= 55 ? 'text-[#DC2626]' : laptop.batteryWearPct >= 25 ? 'text-[#D97706]' : 'text-[#16A34A]'}`}>
                    {laptop.batteryWearPct}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Циклов</div>
                  <div className="text-lg font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                    {laptop.batteryCycles || '—'}
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#475569] space-y-1.5">
                <div><span className="text-[#64748B]">ОС:</span> {laptop.os || '—'}</div>
                <div><span className="text-[#64748B]">Процессор:</span> {laptop.cpu || '—'}</div>
                <div><span className="text-[#64748B]">Видеокарта:</span> {laptop.gpu || '—'}</div>
                <div><span className="text-[#64748B]">Апгрейд:</span> {laptop.upgradeAdvice || '—'}</div>
              </div>

              {/* Manual inspection checklist */}
              <div className="pt-4 border-t border-[#E5E7EB]">
                <h3 className="text-sm font-semibold text-[#111827] mb-3">Чек-лист ручного осмотра портов и периферии</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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

              {/* Identification & marks editor */}
              <div className="pt-4 border-t border-[#E5E7EB] space-y-3 no-print">
                <h3 className="text-sm font-semibold text-[#111827]">Как найти ноутбук в классе</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="text-xs text-[#64748B] space-y-1">
                    <span>Номер</span>
                    <input
                      value={codeDraft}
                      onChange={(e) => setCodeDraft(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                    />
                  </label>
                  <label className="text-xs text-[#64748B] space-y-1">
                    <span>Внешний вид</span>
                    <select
                      value={laptop.chassisType}
                      onChange={(e) => onSave(laptop.id, { chassisType: e.target.value as ChassisType })}
                      className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg bg-white"
                    >
                      {Object.entries(CHASSIS_IMAGES).map(([k, m]) => (
                        <option key={k} value={k}>{m.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-[#64748B] space-y-1">
                    <span>RustDesk ID</span>
                    <input
                      value={rustdeskDraft}
                      onChange={(e) => setRustdeskDraft(e.target.value)}
                      placeholder="418203914"
                      className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                    />
                  </label>
                </div>
                <label className="block text-xs text-[#64748B] space-y-1">
                  <span>Особые приметы (наклейки, метка на зарядке, царапины)</span>
                  <input
                    value={marksDraft}
                    onChange={(e) => setMarksDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                  />
                </label>
                <label className="block text-xs text-[#64748B] space-y-1">
                  <span>Заметки координатора</span>
                  <textarea
                    rows={2}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSaveDetails}
                  className="px-4 py-2 text-xs font-medium bg-[#111827] text-white rounded-lg hover:bg-[#1E293B]"
                >
                  Сохранить изменения
                </button>
              </div>

              {/* Manual status override */}
              <div className="pt-4 border-t border-[#E5E7EB] space-y-2.5 no-print">
                <div className="text-xs font-medium text-[#64748B]">
                  Ручная корректировка светофора (авторасчёт: {HEALTH_LABELS[laptop.autoHealthStatus]})
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(['green', 'yellow', 'red'] as HealthStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        onSave(laptop.id, {
                          healthStatus: st,
                          manualOverrideReason: overrideReason.trim() || `Установлено вручную (${HEALTH_LABELS[st]})`,
                        })
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        laptop.healthStatus === st
                          ? 'bg-[#111827] text-white border-[#111827]'
                          : 'bg-white text-[#475569] border-[#E5E7EB] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {HEALTH_LABELS[st]}
                    </button>
                  ))}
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
                      Вернуть авторасчёт
                    </button>
                  )}
                </div>
                <input
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Комментарий к ручному статусу (необязательно)"
                  className="w-full px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg"
                />
              </div>

              {/* Snapshot history */}
              {snapshots.length > 0 && (
                <div className="pt-4 border-t border-[#E5E7EB]">
                  <h3 className="text-sm font-semibold text-[#111827] mb-2">История проверок</h3>
                  <div className="divide-y divide-[#F1F5F9] text-xs">
                    {snapshots.slice(0, 6).map((sn) => (
                      <div key={sn.id} className="py-2 flex items-center justify-between gap-2 text-[#475569]">
                        <span className="font-mono">{new Date(sn.capturedAtIso).toLocaleDateString('ru-RU')}</span>
                        <span>
                          SSD {sn.ssdFreeGb} ГБ · АКБ {sn.batteryWearPct}% · {HEALTH_LABELS[sn.healthStatus]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
                  const fitLabel = fit === 'great' ? 'Работает отлично' : fit === 'ok' ? 'Подойдёт с ограничениями' : 'Будет тормозить';
                  const fitColor = fit === 'great' ? 'text-[#16A34A]' : fit === 'ok' ? 'text-[#D97706]' : 'text-[#DC2626]';
                  return (
                    <div key={prog.key} className="px-4 py-3 flex items-center justify-between gap-4 bg-white">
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
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-[#E5E7EB]">
                  <div className="text-xs text-[#64748B]">Антивирус Windows Defender</div>
                  <div className={`font-medium mt-1 ${laptop.defenderStatus === 'Defender выключен' ? 'text-[#DC2626]' : 'text-[#111827]'}`}>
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
            <div className="space-y-5">
              {/* Connection status + RustDesk bridge */}
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-[#2563EB]" />
                      {isRecentlyOnline ? 'Агент на связи' : 'Агент сейчас не в сети'}
                    </div>
                    <div className="text-xs text-[#64748B] mt-0.5">
                      {laptop.lastSeenAtIso
                        ? `Последний сигнал: ${new Date(laptop.lastSeenAtIso).toLocaleString('ru-RU')}`
                        : 'Агент ещё не подключался к этому ноутбуку'}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#64748B]">Удалённый экран (бесплатный RustDesk)</div>
                    <div className="font-mono text-sm font-semibold text-[#111827]">
                      {laptop.rustdeskId || 'ID ещё не указан'}
                    </div>
                  </div>
                  {laptop.rustdeskId && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(laptop.rustdeskId);
                          onNotify('RustDesk ID скопирован', 'success');
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6]"
                      >
                        Копировать ID
                      </button>
                      <a
                        href={`rustdesk://${laptop.rustdeskId.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Открыть
                      </a>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#111827] mb-1">Безопасные команды (белый список)</h4>
                <p className="text-xs text-[#64748B] mb-3">
                  Команда сохраняется в общую папку (Google Диск / Яндекс.Диск) и автоматически выполняется агентом на ноутбуке после включения и синхронизации.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SAFE_COMMANDS_META.map((cmd) => (
                    <button
                      key={cmd.type}
                      type="button"
                      disabled={runningCmd !== null || !laptop.hostname}
                      onClick={() => handleCommand(cmd.type)}
                      className={`p-3 rounded-xl border text-left transition-colors disabled:opacity-50 ${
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
                  <h4 className="text-sm font-semibold text-[#111827] mb-2">Очередь и журнал команд</h4>
                  <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl overflow-hidden text-xs">
                    {laptopCommands.slice(0, 10).map((c) => {
                      const meta = SAFE_COMMANDS_META.find((m) => m.type === c.commandType);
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
                        <div key={c.id} className="px-3.5 py-2.5 bg-white">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#111827]">{meta?.label || c.commandType}</span>
                            <span className={`font-medium ${statusCls}`}>{statusLabel}</span>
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
            <div>
              <p className="text-xs text-[#64748B] mb-2">
                Фрагмент исходного диагностического отчёта для проверки мастером:
              </p>
              <pre className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] font-mono text-[11px] text-[#334155] whitespace-pre-wrap break-words overflow-x-auto">
                {laptop.rawReportSnippet || 'Сырой отчёт для этой карточки ещё не загружен.'}
              </pre>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
