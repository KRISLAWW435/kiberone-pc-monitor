import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileUp,
  FolderOpen,
  HardDrive,
  Monitor,
  Plus,
  RefreshCw,
  Shield,
  Terminal,
  UploadCloud,
} from 'lucide-react';
import {
  CHASSIS_IMAGES,
  LOCATION_LABELS,
  type ChassisType,
  type LaptopRecord,
  type LocationKey,
  type PendingAgentReport,
  type SchoolSettings,
  type UsageStatus,
} from '../types';
import {
  decodeFileBuffer,
  getNextLaptopCode,
  parseDiagnosticText,
  type ParsedReportResult,
} from '../lib/diagnostics';
import {
  buildDiagnosticPs1,
  buildFolderAgentPs1,
  downloadTextFile,
} from '../lib/psScripts';
import { supportsDirectoryPicker } from '../lib/storage';

interface UploadAgentViewProps {
  laptops: LaptopRecord[];
  settings: SchoolSettings | null;
  pendingReports: PendingAgentReport[];
  syncingAgent: boolean;
  syncFolderPath: string;
  connectedFolderName: string;
  folderPermissionNeeded: boolean;
  lastSyncAtIso: string;
  onChangeSyncFolderPath: (path: string) => void;
  onConnectFolder: () => Promise<void>;
  onDisconnectFolder: () => Promise<void>;
  onSaveDbToFolder: () => Promise<void>;
  onSyncAgent: () => Promise<void>;
  onIgnorePending: (reportId: string) => void;
  onImportParsed: (params: {
    parsed: ParsedReportResult;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    code: string;
    existingLaptopId?: string;
    identifyingMarks: string;
    rustdeskId: string;
    source: 'upload' | 'agent';
    activity?: PendingAgentReport['activity'];
    pendingReportId?: string;
  }) => Promise<void>;
  onCreateManual: (params: {
    code: string;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    model: string;
    chassisType: ChassisType;
    identifyingMarks: string;
    rustdeskId: string;
  }) => Promise<void>;
  onUpdateSettings: (updates: Partial<SchoolSettings>) => Promise<void>;
  onExportCsv: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function UploadAgentView({
  laptops,
  settings,
  pendingReports,
  syncingAgent,
  syncFolderPath,
  connectedFolderName,
  folderPermissionNeeded,
  lastSyncAtIso,
  onChangeSyncFolderPath,
  onConnectFolder,
  onDisconnectFolder,
  onSaveDbToFolder,
  onSyncAgent,
  onIgnorePending,
  onImportParsed,
  onCreateManual,
  onUpdateSettings,
  onExportCsv,
  onExportJson,
  onImportJson,
  onLoadDemo,
  onNotify,
}: UploadAgentViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [reportText, setReportText] = useState('');
  const [batteryHtml, setBatteryHtml] = useState('');
  const [reportFileName, setReportFileName] = useState('');
  const [batteryFileName, setBatteryFileName] = useState('');
  const [parsedPreview, setParsedPreview] = useState<ParsedReportResult | null>(null);
  const [targetLoc, setTargetLoc] = useState<LocationKey>('pobeda');
  const [targetUsage, setTargetUsage] = useState<UsageStatus>('active');
  const [targetCode, setTargetCode] = useState(() => getNextLaptopCode(laptops.map((l) => l.code)));
  const [targetMarks, setTargetMarks] = useState('');
  const [targetRustdesk, setTargetRustdesk] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [includeGoogleRemote, setIncludeGoogleRemote] = useState(false);
  const [includeScreenMonitor, setIncludeScreenMonitor] = useState(false);
  const [includeRustdesk, setIncludeRustdesk] = useState(false);
  const canPickFolder = supportsDirectoryPicker();

  // Manual form
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState(() => getNextLaptopCode(laptops.map((l) => l.code)));
  const [manualLoc, setManualLoc] = useState<LocationKey>('pobeda');
  const [manualUsage, setManualUsage] = useState<UsageStatus>('active');
  const [manualModel, setManualModel] = useState('');
  const [manualChassis, setManualChassis] = useState<ChassisType>('dark_office');
  const [manualMarks, setManualMarks] = useState('');
  const [manualRustdesk, setManualRustdesk] = useState('');

  // Whitelist editor
  const [whitelistInput, setWhitelistInput] = useState('');

  const matchingExisting = parsedPreview
    ? laptops.find((l) => l.hostname && parsedPreview.hostname && l.hostname.toUpperCase() === parsedPreview.hostname.toUpperCase())
    : undefined;

  const processFiles = async (files: FileList | File[]) => {
    let nextReport = reportText;
    let nextBattery = batteryHtml;
    let nextReportName = reportFileName;
    let nextBatteryName = batteryFileName;
    let jsonRustdesk = '';

    for (const file of Array.from(files)) {
      const buf = await file.arrayBuffer();
      const content = decodeFileBuffer(buf);
      const lowerName = file.name.toLowerCase();

      if (lowerName.endsWith('.json')) {
        try {
          const data = JSON.parse(content);
          if (data?.hostname && data?.reportText) {
            nextReport = String(data.reportText);
            nextReportName = file.name;
            if (data.batteryHtml) {
              nextBattery = String(data.batteryHtml);
              nextBatteryName = `${file.name} (АКБ)`;
            }
            if (data.rustdeskId) {
              jsonRustdesk = String(data.rustdeskId);
            }
            continue;
          }
        } catch {
          // Fall through to plain text check
        }
      }

      if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || /BATTERY USAGE|DESIGN CAPACITY/i.test(content)) {
        nextBattery = content;
        nextBatteryName = file.name;
      } else {
        nextReport = content;
        nextReportName = file.name;
      }
    }

    setReportText(nextReport);
    setBatteryHtml(nextBattery);
    setReportFileName(nextReportName);
    setBatteryFileName(nextBatteryName);

    const parsed = parseDiagnosticText(nextReport, nextBattery, settings?.whitelistApps);
    setParsedPreview(parsed);
    const dup = laptops.find((l) => l.hostname && l.hostname.toUpperCase() === parsed.hostname.toUpperCase());
    setTargetCode(dup ? dup.code : getNextLaptopCode(laptops.map((l) => l.code)));
    if (dup) {
      setTargetLoc(dup.locationKey);
      setTargetUsage(dup.usageStatus);
      setTargetMarks(dup.identifyingMarks);
      setTargetRustdesk(jsonRustdesk || dup.rustdeskId);
    } else if (jsonRustdesk) {
      setTargetRustdesk(jsonRustdesk);
    }
  };

  const handleConfirmImport = async (updateExisting: boolean) => {
    if (!parsedPreview) return;
    const code = targetCode.trim().toUpperCase();
    if (!code) {
      onNotify('Укажите номер ноутбука (например, NB-06).', 'error');
      return;
    }
    if (!updateExisting && laptops.some((l) => l.code.toUpperCase() === code)) {
      onNotify(`Номер ${code} уже занят. Выберите другой номер или обновите существующую запись.`, 'error');
      return;
    }
    setSaving(true);
    try {
      await onImportParsed({
        parsed: parsedPreview,
        locationKey: targetLoc,
        usageStatus: targetUsage,
        code,
        existingLaptopId: updateExisting && matchingExisting ? matchingExisting.id : undefined,
        identifyingMarks: targetMarks.trim(),
        rustdeskId: targetRustdesk.trim(),
        source: 'upload',
      });
      setParsedPreview(null);
      setReportText('');
      setBatteryHtml('');
      setReportFileName('');
      setBatteryFileName('');
      setTargetMarks('');
      setTargetRustdesk('');
      setTargetCode(getNextLaptopCode([...laptops.map((l) => l.code), code]));
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptPending = async (item: PendingAgentReport) => {
    const parsed = parseDiagnosticText(item.reportText, item.batteryHtml, settings?.whitelistApps);
    const dup = laptops.find((l) => l.hostname && l.hostname.toUpperCase() === item.hostname.toUpperCase());
    setSaving(true);
    try {
      await onImportParsed({
        parsed,
        locationKey: dup ? dup.locationKey : targetLoc,
        usageStatus: dup ? dup.usageStatus : 'active',
        code: dup ? dup.code : getNextLaptopCode(laptops.map((l) => l.code)),
        existingLaptopId: dup?.id,
        identifyingMarks: dup?.identifyingMarks || '',
        rustdeskId: item.rustdeskId || dup?.rustdeskId || '',
        source: 'agent',
        activity: item.activity,
        pendingReportId: item.id,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim().toUpperCase();
    if (!code) {
      onNotify('Введите номер ноутбука.', 'error');
      return;
    }
    if (laptops.some((l) => l.code.toUpperCase() === code)) {
      onNotify(`Номер ${code} уже существует.`, 'error');
      return;
    }
    setSaving(true);
    try {
      await onCreateManual({
        code,
        locationKey: manualLoc,
        usageStatus: manualUsage,
        model: manualModel.trim() || 'Модель не указана',
        chassisType: manualChassis,
        identifyingMarks: manualMarks.trim(),
        rustdeskId: manualRustdesk.trim(),
      });
      setManualModel('');
      setManualMarks('');
      setManualRustdesk('');
      setManualOpen(false);
      setManualCode(getNextLaptopCode([...laptops.map((l) => l.code), code]));
    } finally {
      setSaving(false);
    }
  };

  const agentQuickCmd = `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\KIBERone-Agent.ps1"`;

  const copyCmd = (txt: string) => {
    navigator.clipboard?.writeText(txt);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
    onNotify('Скопировано в буфер обмена', 'success');
  };

  const addWhitelist = async () => {
    const val = whitelistInput.trim();
    if (!val || !settings) return;
    if (settings.whitelistApps.includes(val)) return;
    await onUpdateSettings({ whitelistApps: [...settings.whitelistApps, val].slice(0, 20) });
    setWhitelistInput('');
  };

  const removeWhitelist = async (item: string) => {
    if (!settings) return;
    await onUpdateSettings({ whitelistApps: settings.whitelistApps.filter((x) => x !== item) });
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#111827]">Агент и загрузка отчётов</h2>
          <p className="text-sm text-[#64748B] mt-1">
            Подключите бесплатную общую папку Google Диска или Яндекс.Диска, скачайте PowerShell-агент или перетащите готовые отчёты.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setManualCode(getNextLaptopCode(laptops.map((l) => l.code)));
              setManualOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Создать вручную
          </button>
          <button
            type="button"
            onClick={connectedFolderName ? onSyncAgent : onConnectFolder}
            disabled={syncingAgent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {connectedFolderName ? (
              <RefreshCw className={`w-4 h-4 ${syncingAgent ? 'animate-spin' : ''}`} />
            ) : (
              <FolderOpen className="w-4 h-4" />
            )}
            {connectedFolderName
              ? folderPermissionNeeded
                ? 'Подтвердить доступ'
                : 'Синхронизировать'
              : 'Подключить папку'}
          </button>
        </div>
      </div>

      {/* Shared Cloud Folder Sync Panel (Google Drive / Yandex.Disk) */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#111827] flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#2563EB]" />
              Общая папка синхронизации (Google Диск / Яндекс.Диск)
            </h3>
            <p className="text-xs text-[#64748B]">
              100% бесплатно, без привязки карт и серверов. Установите «Google Диск для компьютера» (или Яндекс.Диск) и укажите одну общую папку <span className="font-mono">KIBERone_Sync</span> на ноутбуках и вашем ПК.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onConnectFolder}
              disabled={!canPickFolder || syncingAgent}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg disabled:opacity-50 whitespace-nowrap ${
                connectedFolderName
                  ? 'bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F8FAFC]'
                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {connectedFolderName ? 'Сменить папку' : 'Подключить папку синхронизации'}
            </button>
            {connectedFolderName && (
              <>
                <button
                  type="button"
                  onClick={onSyncAgent}
                  disabled={syncingAgent}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg disabled:opacity-60 whitespace-nowrap ${
                    folderPermissionNeeded
                      ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                      : 'bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingAgent ? 'animate-spin' : ''}`} />
                  {folderPermissionNeeded ? 'Подтвердить доступ и обновить' : 'Синхронизировать сейчас'}
                </button>
                <button
                  type="button"
                  onClick={onSaveDbToFolder}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
                >
                  Сохранить базу в папку
                </button>
                <button
                  type="button"
                  onClick={onDisconnectFolder}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#64748B] hover:text-red-600 rounded-lg whitespace-nowrap"
                >
                  Отключить
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-end pt-3 border-t border-[#F1F5F9]">
          <label className="text-xs text-[#64748B] space-y-1.5">
            <span>Путь к папке на ноутбуках (запишется в скачиваемый PowerShell-агент):</span>
            <input
              value={syncFolderPath}
              onChange={(e) => onChangeSyncFolderPath(e.target.value)}
              placeholder="G:\Мой диск\KIBERone_Sync"
              className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeSyncFolderPath('G:\\Мой диск\\KIBERone_Sync')}
              className="px-3 py-2 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg whitespace-nowrap"
            >
              Google Диск
            </button>
            <button
              type="button"
              onClick={() => onChangeSyncFolderPath('%USERPROFILE%\\YandexDisk\\KIBERone_Sync'.replace('%USERPROFILE%', '$env:USERPROFILE'))}
              className="px-3 py-2 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg whitespace-nowrap"
            >
              Яндекс.Диск
            </button>
          </div>
        </div>

        <div className="text-xs text-[#475569] flex flex-wrap items-center justify-between gap-2">
          <span>
            {connectedFolderName
              ? folderPermissionNeeded
                ? `Папка запомнена: ${connectedFolderName}. После обновления страницы браузер просит 1 клик по кнопке «Подтвердить доступ и обновить».`
                : `Подключена папка: ${connectedFolderName}${lastSyncAtIso ? ` · Обновлено ${new Date(lastSyncAtIso).toLocaleTimeString('ru-RU')}` : ''}`
              : 'Папка пока не подключена — данные хранятся локально в этом браузере.'}
          </span>
          {!canPickFolder && (
            <span className="text-[#D97706]">
              Для выбора папки нужен Chrome или Edge. В других браузерах просто перетаскивайте файлы ниже.
            </span>
          )}
        </div>
      </div>

      {/* Google Remote Desktop Quick Access & Multi-Laptop Setup */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#111827] flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[#2563EB]" />
              Удалённый рабочий стол Google (экраны всех ноутбуков)
            </h3>
            <p className="text-xs text-[#64748B]">
              Подключайте сколько угодно школьных ноутбуков под один Google-аккаунт с общим ПИН-кодом. Все они будут в одном списке и открываются прямо в браузере.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="https://remotedesktop.google.com/access"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Открыть все экраны / настроить на этом ПК
            </a>
            <a
              href="https://remotedesktop.google.com/headless"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
              title="Выдаёт одноразовую команду для привязки ноутбука без входа в ваш Google-аккаунт на детском ПК"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Привязать ноутбук без входа в Google
            </a>
          </div>
        </div>
      </div>

      {/* Manual Creation Form */}
      {manualOpen && (
        <form onSubmit={handleManualSubmit} className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#111827]">Новая карточка ноутбука вручную</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Номер в школе</span>
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                placeholder="NB-06"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Локация</span>
              <select
                value={manualLoc}
                onChange={(e) => setManualLoc(e.target.value as LocationKey)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB] bg-white"
              >
                <option value="pobeda">Победа</option>
                <option value="mongora">Монгора</option>
              </select>
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Статус использования</span>
              <select
                value={manualUsage}
                onChange={(e) => setManualUsage(e.target.value as UsageStatus)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB] bg-white"
              >
                <option value="active">В работе</option>
                <option value="reserve">В резерве</option>
                <option value="repair">В ремонте</option>
              </select>
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Внешний вид (мини-фото)</span>
              <select
                value={manualChassis}
                onChange={(e) => setManualChassis(e.target.value as ChassisType)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB] bg-white"
              >
                {Object.entries(CHASSIS_IMAGES).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Модель</span>
              <input
                value={manualModel}
                onChange={(e) => setManualModel(e.target.value)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                placeholder="Например, Lenovo IdeaPad 3"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Особые приметы (чтобы найти в классе)</span>
              <input
                value={manualMarks}
                onChange={(e) => setManualMarks(e.target.value)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                placeholder="Белая изолента на зарядке, наклейка кота"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>RustDesk ID (необязательно)</span>
              <input
                value={manualRustdesk}
                onChange={(e) => setManualRustdesk(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                placeholder="Например, 418203914"
              />
            </label>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              Создать карточку
            </button>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="px-4 py-2 text-sm text-[#64748B] hover:text-[#111827]"
            >
              Отмена
            </button>
          </div>
        </form>
      )}

      {/* Pending Remote Agent Reports */}
      {pendingReports.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-blue-900">
              Новые отчёты от удалённого агента ({pendingReports.length})
            </h3>
            <span className="text-xs text-blue-700">Нажмите «Принять», чтобы сохранить в базу</span>
          </div>
          <div className="divide-y divide-blue-200/70">
            {pendingReports.map((item) => {
              const dup = laptops.find((l) => l.hostname.toUpperCase() === item.hostname.toUpperCase());
              return (
                <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <span className="font-mono font-semibold text-[#111827]">{item.hostname}</span>
                    <span className="text-xs text-[#475569] ml-2">
                      {dup ? `Обновит ${dup.code} (${LOCATION_LABELS[dup.locationKey]})` : 'Новый ноутбук'}
                      {' · '}
                      {new Date(item.receivedAtIso).toLocaleString('ru-RU')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAcceptPending(item)}
                      className="px-3.5 py-1.5 bg-[#2563EB] text-white text-xs font-medium rounded-lg hover:bg-[#1D4ED8] disabled:opacity-60"
                    >
                      Принять в базу
                    </button>
                    <button
                      type="button"
                      onClick={() => onIgnorePending(item.id)}
                      className="px-2.5 py-1.5 text-xs text-[#64748B] hover:text-[#111827]"
                    >
                      Скрыть
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Upload Drop Zone */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 flex flex-col">
          <h3 className="text-base font-semibold text-[#111827] mb-1 flex items-center gap-2">
            <UploadCloud className="w-4 h-4 text-[#2563EB]" />
            Загрузка файлов диагностики
          </h3>
          <p className="text-xs text-[#64748B] mb-4">
            Перетащите <span className="font-mono">report_*.txt</span>,{' '}
            <span className="font-mono">battery_report.html</span> или JSON-отчёт из папки <span className="font-mono">reports/</span>. Поддерживаются UTF-8, UTF-16 и Windows-1251.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) processFiles(e.dataTransfer.files);
            }}
            onClick={() => fileRef.current?.click()}
            role="button"
            tabIndex={0}
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
              dragActive ? 'border-[#2563EB] bg-blue-50/50' : 'border-[#CBD5E1] hover:border-[#2563EB] hover:bg-[#F8FAFC]'
            }`}
          >
            <FileUp className="w-8 h-8 mx-auto text-[#64748B] mb-2" />
            <div className="text-sm font-medium text-[#111827]">Перетащите файлы сюда или нажмите для выбора</div>
            <div className="text-xs text-[#64748B] mt-1">
              {reportFileName || batteryFileName
                ? `Выбрано: ${[reportFileName, batteryFileName].filter(Boolean).join(', ')}`
                : 'Можно выбрать оба отчёта сразу'}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.html,.htm,.json"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) processFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {parsedPreview && (
            <div className="mt-5 pt-5 border-t border-[#E5E7EB] space-y-4">
              <div className="text-sm">
                <div className="font-semibold text-[#111827]">
                  Распознан ПК: <span className="font-mono">{parsedPreview.hostname}</span>
                </div>
                <div className="text-xs text-[#64748B] mt-0.5">
                  {parsedPreview.model} · ОЗУ {parsedPreview.ramGb} ГБ · Свободно {parsedPreview.ssdFreeGb} ГБ · Износ АКБ{' '}
                  {parsedPreview.batteryWearPct}%
                </div>
                {matchingExisting && (
                  <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Найдено совпадение по имени ПК: <strong>{matchingExisting.code}</strong> ({LOCATION_LABELS[matchingExisting.locationKey]}). Вы можете обновить его запись без создания дубликата.
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs text-[#64748B] space-y-1">
                  <span>Номер</span>
                  <input
                    value={targetCode}
                    onChange={(e) => setTargetCode(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-[#E5E7EB] rounded-lg"
                  />
                </label>
                <label className="text-xs text-[#64748B] space-y-1">
                  <span>Локация</span>
                  <select
                    value={targetLoc}
                    onChange={(e) => setTargetLoc(e.target.value as LocationKey)}
                    className="w-full px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                  >
                    <option value="pobeda">Победа</option>
                    <option value="mongora">Монгора</option>
                  </select>
                </label>
                <label className="text-xs text-[#64748B] space-y-1">
                  <span>Статус</span>
                  <select
                    value={targetUsage}
                    onChange={(e) => setTargetUsage(e.target.value as UsageStatus)}
                    className="w-full px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                  >
                    <option value="active">В работе</option>
                    <option value="reserve">В резерве</option>
                    <option value="repair">В ремонте</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {matchingExisting && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleConfirmImport(true)}
                    className="px-4 py-2 bg-[#2563EB] text-white text-xs font-medium rounded-lg hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    Обновить {matchingExisting.code}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleConfirmImport(false)}
                  className={`px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-60 ${
                    matchingExisting
                      ? 'bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F8FAFC]'
                      : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  }`}
                >
                  {matchingExisting ? 'Создать новую запись' : `Добавить как ${targetCode}`}
                </button>
                <button
                  type="button"
                  onClick={() => setParsedPreview(null)}
                  className="px-3 py-2 text-xs text-[#64748B] hover:text-[#111827]"
                >
                  Сбросить
                </button>
              </div>
            </div>
          )}
        </div>

        {/* PowerShell scripts & Agent Setup */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <h3 className="text-base font-semibold text-[#111827] mb-1 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#2563EB]" />
              PowerShell-скрипты и удалённый агент
            </h3>
            <p className="text-xs text-[#64748B] mb-4">
              Полностью бесплатно и работает без сервера: скрипт сам кладёт отчёты в папку <span className="font-mono">KIBERone_Sync/reports</span> и забирает команды из <span className="font-mono">commands/</span>.
            </p>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#111827]">1. Разовая диагностика</div>
                  <div className="text-xs text-[#64748B]">
                    Создаст <span className="font-mono">report_*.txt</span> и <span className="font-mono">battery_report.html</span> на Рабочем столе
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile('KIBERone-Diagnostic.ps1', buildDiagnosticPs1());
                    onNotify('Скрипт разовой диагностики скачан', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F3F4F6] whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Скачать .ps1
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#111827]">2. Фоновый агент для общей папки</div>
                    <div className="text-xs text-[#64748B]">
                      {includeScreenMonitor
                        ? 'Каждую 1 минуту: статус, открытая программа, команды и скриншоты; полный отчёт — раз в 5 мин'
                        : 'Каждую 1 минуту: онлайн-статус, открытая программа и быстрые команды; полный отчёт — раз в 5 мин (без срабатываний антивируса)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        'KIBERone-Agent.ps1',
                        buildFolderAgentPs1(
                          syncFolderPath,
                          includeRustdesk,
                          includeGoogleRemote,
                          includeScreenMonitor,
                        ),
                      );
                      onNotify('Агент для общей папки скачан', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Скачать агент
                  </button>
                </div>
                <label className="flex items-start gap-2.5 pt-2.5 border-t border-[#E5E7EB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeScreenMonitor}
                    onChange={(e) => setIncludeScreenMonitor(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                  />
                  <span className="text-xs text-[#475569] leading-snug">
                    <span className="font-medium text-[#111827]">Включить скриншоты экрана (необязательно)</span> — стандартный антивирус Windows иногда ложно блокирует скрипты со снятием экрана. Если нужно смотреть картинку — используйте только при добавленной папке <span className="font-mono">C:\ProgramData\KIBERoneAgent</span> в исключения Windows Security.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 pt-2 border-t border-[#F1F5F9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeGoogleRemote}
                    onChange={(e) => setIncludeGoogleRemote(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                  />
                  <span className="text-xs text-[#475569] leading-snug">
                    <span className="font-medium text-[#111827]">Установить службу Удалённого рабочего стола Google</span> автоматически при первом запуске (официальный установщик Google). После этого на новом ноутбуке останется только нажать «Включить» на{' '}
                    <a
                      href="https://remotedesktop.google.com/access"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#2563EB] hover:underline"
                    >
                      remotedesktop.google.com/access
                    </a>
                    .
                  </span>
                </label>
                <label className="flex items-start gap-2.5 pt-2 border-t border-[#F1F5F9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeRustdesk}
                    onChange={(e) => setIncludeRustdesk(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                  />
                  <span className="text-xs text-[#64748B] leading-snug">
                    Дополнительно установить RustDesk (если нужен как запасной вариант).
                  </span>
                </label>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#64748B] pt-1">
                <span>Команда первого запуска на ноутбуке (от администратора):</span>
                <button
                  type="button"
                  onClick={() => copyCmd(agentQuickCmd)}
                  className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                >
                  {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedCmd ? 'Скопировано' : 'Копировать'}
                </button>
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#111827] text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
                {agentQuickCmd}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#64748B]">
            Важно: на ноутбуках должен быть установлен и запущен Google Диск или Яндекс.Диск с доступом к той же папке <span className="font-mono">KIBERone_Sync</span>. Команды ждут в папке и выполняются после включения ноутбука.
          </p>
        </div>
      </div>

      {/* Auto-remediation & Whitelist Settings */}
      {settings && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#111827] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#2563EB]" />
              Правила авто-устранения (безопасные)
            </h3>
            <p className="text-xs text-[#64748B]">
              При включении агент автоматически ставит безопасную команду, когда находит соответствующую проблему.
            </p>
            <div className="space-y-3 pt-1">
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-[#111827]">Автоочистка TEMP и корзины</div>
                  <div className="text-xs text-[#64748B]">Если свободно на SSD меньше {settings.diskWarnGb} ГБ</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoCleanTemp}
                  onChange={(e) => onUpdateSettings({ autoCleanTemp: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-[#2563EB]"
                />
              </label>
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-[#111827]">Автопроверка Windows Defender</div>
                  <div className="text-xs text-[#64748B]">Если обнаружены подозрительные файлы или выключена защита</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoDefenderScan}
                  onChange={(e) => onUpdateSettings({ autoDefenderScan: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-[#2563EB]"
                />
              </label>
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-[#111827]">Запрашивать отчёт при выходе на связь</div>
                  <div className="text-xs text-[#64748B]">Обновляет состояние ноутбука, когда его включают перед уроком</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoRefreshOnConnect}
                  onChange={(e) => onUpdateSettings({ autoRefreshOnConnect: e.target.checked })}
                  className="mt-1 h-4 w-4 accent-[#2563EB]"
                />
              </label>
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Белый список рабочих программ</h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Эти программы отмечаются как «Рабочий VPN для ИИ / учебный инструмент», а не как угроза.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {settings.whitelistApps.map((appName) => (
                <span
                  key={appName}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#F3F4F6] text-[#111827] rounded-lg"
                >
                  {appName}
                  <button
                    type="button"
                    onClick={() => removeWhitelist(appName)}
                    className="text-[#64748B] hover:text-red-600"
                    title="Убрать из белого списка"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                value={whitelistInput}
                onChange={(e) => setWhitelistInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addWhitelist()}
                placeholder="Добавить программу (например, AmneziaVPN)"
                className="flex-1 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
              <button
                type="button"
                onClick={addWhitelist}
                className="px-3.5 py-2 text-sm font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg transition-colors"
              >
                Добавить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Backup / Export / Demo */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[#111827] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#2563EB]" />
              Экспорт, бэкапы и демо-данные
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Выгрузка таблицы для Excel (UTF-8 BOM), полный JSON-бэкап базы или загрузка тестового парка (включая KIBER-BDM7RCE как NB-01).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExportCsv}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC]"
            >
              Экспорт CSV (Excel)
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC]"
            >
              Бэкап JSON
            </button>
            <button
              type="button"
              onClick={() => jsonRef.current?.click()}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC]"
            >
              Импорт JSON
            </button>
            <input
              ref={jsonRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportJson(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={onLoadDemo}
              className="px-3.5 py-2 text-xs font-medium bg-[#111827] text-white rounded-lg hover:bg-[#1E293B]"
            >
              Загрузить демо-парк
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
