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
  RefreshCw,
  Shield,
  Terminal,
  UploadCloud,
} from 'lucide-react';
import {
  LOCATION_LABELS,
  type LaptopRecord,
  type LocationKey,
  type SchoolSettings,
  type UsageStatus,
} from '../types';
import {
  decodeFileBuffer,
  formatBatteryRuntime,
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
import { HoverTooltip } from './HoverTooltip';

interface UploadAgentViewProps {
  laptops: LaptopRecord[];
  settings: SchoolSettings | null;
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
  onImportParsed: (params: {
    parsed: ParsedReportResult;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    code: string;
    existingLaptopId?: string;
    identifyingMarks: string;
    source: 'upload' | 'agent';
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
  onImportParsed,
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
  const [saving, setSaving] = useState(false);

  const [scriptMode, setScriptMode] = useState<'agent' | 'once'>('agent');
  const [copiedId, setCopiedId] = useState<'agent' | 'once' | null>(null);
  const [includeGoogleRemote, setIncludeGoogleRemote] = useState(false);
  const [includeScreenMonitor, setIncludeScreenMonitor] = useState(false);
  const canPickFolder = supportsDirectoryPicker();

  const [whitelistInput, setWhitelistInput] = useState('');

  const matchingExisting = parsedPreview
    ? laptops.find(
        (l) =>
          l.hostname &&
          parsedPreview.hostname &&
          l.hostname.toUpperCase() === parsedPreview.hostname.toUpperCase(),
      )
    : undefined;

  const resetUploadState = () => {
    setParsedPreview(null);
    setReportText('');
    setBatteryHtml('');
    setReportFileName('');
    setBatteryFileName('');
    setTargetMarks('');
    setTargetCode(getNextLaptopCode(laptops.map((l) => l.code)));
  };

  const processFiles = async (files: FileList | File[]) => {
    let nextReport = reportText;
    let nextBattery = batteryHtml;
    let nextReportName = reportFileName;
    let nextBatteryName = batteryFileName;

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
            continue;
          }
        } catch {
          // Fall through to plain text check
        }
      }

      if (
        lowerName.endsWith('.html') ||
        lowerName.endsWith('.htm') ||
        /BATTERY USAGE|DESIGN CAPACITY/i.test(content)
      ) {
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
    const dup = laptops.find(
      (l) => l.hostname && l.hostname.toUpperCase() === parsed.hostname.toUpperCase(),
    );
    setTargetCode(dup ? dup.code : getNextLaptopCode(laptops.map((l) => l.code)));
    if (dup) {
      setTargetLoc(dup.locationKey);
      setTargetUsage(dup.usageStatus);
      setTargetMarks(dup.identifyingMarks);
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
      onNotify(
        `Номер ${code} уже занят. Выберите другой номер или обновите существующую запись.`,
        'error',
      );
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
        source: 'upload',
      });
      setParsedPreview(null);
      setReportText('');
      setBatteryHtml('');
      setReportFileName('');
      setBatteryFileName('');
      setTargetMarks('');
      setTargetCode(getNextLaptopCode([...laptops.map((l) => l.code), code]));
    } finally {
      setSaving(false);
    }
  };

  const agentQuickCmd = includeScreenMonitor
    ? `Add-MpPreference -ExclusionPath "C:\\ProgramData\\KIBERoneAgent"; New-Item -ItemType Directory -Path "C:\\ProgramData\\KIBERoneAgent" -Force | Out-Null; Copy-Item "$env:USERPROFILE\\Downloads\\KIBERone-Agent.ps1" "C:\\ProgramData\\KIBERoneAgent\\setup.ps1" -Force; powershell -ExecutionPolicy Bypass -File "C:\\ProgramData\\KIBERoneAgent\\setup.ps1"`
    : `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\KIBERone-Agent.ps1"`;
  const diagQuickCmd = `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\KIBERone-Diagnostic.ps1"`;

  const copyCmd = (id: 'agent' | 'once', txt: string) => {
    navigator.clipboard?.writeText(txt);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
    onNotify('Команда скопирована', 'success');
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
    <div className="space-y-4 animate-fade-up">
      {/* Row 1: Compact Shared Folder Sync */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#2563EB] shrink-0" />
              Общая папка синхронизации (KIBERone_Sync)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              {connectedFolderName
                ? folderPermissionNeeded
                  ? `Папка запомнена: ${connectedFolderName}. Нажмите «Подтвердить доступ», чтобы возобновить автообновление.`
                  : `Подключена: ${connectedFolderName}${lastSyncAtIso ? ` · автообновление каждые 45 сек (посл. ${new Date(lastSyncAtIso).toLocaleTimeString('ru-RU')})` : ' · автообновление каждые 45 сек'}`
                : 'Подключите папку Google Диска или Яндекс.Диска — отчёты будут приходить сами.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {connectedFolderName ? (
              <>
                <HoverTooltip
                  title={folderPermissionNeeded ? 'Доступ к папке' : 'Ручная проверка папки'}
                  description="Сразу читает свежие отчёты, журнал активности и ответы команд. В обычной работе сайт делает это сам каждые 45 секунд."
                >
                  <button
                    type="button"
                    onClick={onSyncAgent}
                    disabled={syncingAgent}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-60 whitespace-nowrap ${
                      folderPermissionNeeded
                        ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                        : 'bg-[#F3F4F6] text-[#111827] hover:bg-[#E5E7EB]'
                    }`}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingAgent ? 'animate-spin' : ''}`} />
                    {folderPermissionNeeded ? 'Подтвердить доступ' : 'Обновить сейчас'}
                  </button>
                </HoverTooltip>
                <HoverTooltip
                  title="Записать базу в общую папку"
                  description="Сохраняет файл kiberone_db.json прямо в KIBERone_Sync, чтобы база подхватилась на другом рабочем компьютере."
                >
                  <button
                    type="button"
                    onClick={onSaveDbToFolder}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
                  >
                    Сохранить базу
                  </button>
                </HoverTooltip>
                <HoverTooltip
                  title="Выбрать другую папку"
                  description="Открывает выбор папки на компьютере, если перенесли KIBERone_Sync в другое место."
                >
                  <button
                    type="button"
                    onClick={onConnectFolder}
                    disabled={!canPickFolder || syncingAgent}
                    className="px-3 py-1.5 text-xs text-[#475569] hover:text-[#111827] rounded-lg whitespace-nowrap"
                  >
                    Сменить
                  </button>
                </HoverTooltip>
                <HoverTooltip
                  title="Отвязать папку от браузера"
                  description="Прекращает чтение папки на этом ПК. Сами файлы на диске и локальные карточки останутся целы."
                >
                  <button
                    type="button"
                    onClick={onDisconnectFolder}
                    className="px-2.5 py-1.5 text-xs text-[#64748B] hover:text-red-600 rounded-lg whitespace-nowrap"
                  >
                    Отключить
                  </button>
                </HoverTooltip>
              </>
            ) : (
              <HoverTooltip
                title="Подключить общую папку"
                description="Выберите на компьютере папку KIBERone_Sync из Google Диска или Яндекс.Диска для автоматического приёма отчётов."
              >
                <button
                  type="button"
                  onClick={onConnectFolder}
                  disabled={!canPickFolder || syncingAgent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Подключить папку
                </button>
              </HoverTooltip>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2.5 border-t border-[#F1F5F9]">
          <span className="text-xs text-[#64748B] whitespace-nowrap shrink-0">Путь для агента:</span>
          <input
            value={syncFolderPath}
            onChange={(e) => onChangeSyncFolderPath(e.target.value)}
            placeholder="G:\Мой диск\KIBERone_Sync"
            className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <HoverTooltip
              title="Путь Google Диска"
              description="Подставляет стандартный путь «G:\\Мой диск\\KIBERone_Sync», который запишется в скачиваемый агент."
            >
              <button
                type="button"
                onClick={() => onChangeSyncFolderPath('G:\\Мой диск\\KIBERone_Sync')}
                className="px-2.5 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg whitespace-nowrap"
              >
                Google Диск
              </button>
            </HoverTooltip>
            <HoverTooltip
              title="Путь Яндекс.Диска"
              description="Подставляет стандартный путь к папке KIBERone_Sync внутри папки Яндекс.Диска на детских ноутбуках."
            >
              <button
                type="button"
                onClick={() => onChangeSyncFolderPath('$env:USERPROFILE\\YandexDisk\\KIBERone_Sync')}
                className="px-2.5 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg whitespace-nowrap"
              >
                Яндекс.Диск
              </button>
            </HoverTooltip>
          </div>
        </div>
        {!canPickFolder && (
          <p className="text-xs text-[#D97706]">
            Для автосинхронизации папки нужен Chrome или Edge. В других браузерах используйте загрузку файлов ниже.
          </p>
        )}
      </div>

      {/* Row 2: Scripts (Agent vs One-time check) + Manual File Upload */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
        {/* Left: Notebook Setup */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#2563EB]" />
                Скрипты для ноутбуков
              </h3>
              <div className="inline-flex items-center p-0.5 bg-[#F3F4F6] rounded-lg">
                <HoverTooltip
                  title="Постоянный фоновый агент"
                  description="Ставится на школьный ноутбук один раз. Сам шлёт отчёты при старте Windows, следит за программами и выполняет команды с сайта."
                >
                  <button
                    type="button"
                    onClick={() => setScriptMode('agent')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      scriptMode === 'agent' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'
                    }`}
                  >
                    Фоновый агент
                  </button>
                </HoverTooltip>
                <HoverTooltip
                  title="Разовая проверка (без установки)"
                  description="Для ноутбука без Google Диска и агента. Создаёт файлы на Рабочем столе, чтобы перетащить их на сайт вручную."
                >
                  <button
                    type="button"
                    onClick={() => setScriptMode('once')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      scriptMode === 'once' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'
                    }`}
                  >
                    Разовая проверка
                  </button>
                </HoverTooltip>
              </div>
            </div>

            {scriptMode === 'agent' ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Основной вариант для школьных ноутбуков. Ставится один раз: тихо работает в фоне без мигающих окон, отправляет полный отчёт при запуске Windows и по кнопке с сайта.
                  </p>
                  <HoverTooltip
                    title="Скачать KIBERone-Agent.ps1"
                    description="Готовый скрипт с вашим путём папки синхронизации. Запустите его 1 раз на детском ноутбуке командой ниже."
                  >
                    <button
                      type="button"
                      onClick={() => {
                        downloadTextFile(
                          'KIBERone-Agent.ps1',
                          buildFolderAgentPs1(
                            syncFolderPath,
                            includeGoogleRemote,
                            includeScreenMonitor,
                          ),
                        );
                        onNotify('Агент скачан', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Скачать агент
                    </button>
                  </HoverTooltip>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#F1F5F9]">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeGoogleRemote}
                      onChange={(e) => setIncludeGoogleRemote(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[#2563EB]"
                    />
                    <span className="text-xs text-[#475569]">
                      Установить службу Удалённого рабочего стола Google при первом запуске
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeScreenMonitor}
                      onChange={(e) => setIncludeScreenMonitor(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[#2563EB]"
                    />
                    <span className="text-xs text-[#475569]">
                      Скриншоты экрана (необязательно; антивирус может ругаться без исключения папки)
                    </span>
                  </label>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span>Запустите один раз на ноутбуке от администратора:</span>
                    <button
                      type="button"
                      onClick={() => copyCmd('agent', agentQuickCmd)}
                      className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                    >
                      {copiedId === 'agent' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'agent' ? 'Скопировано' : 'Копировать'}
                    </button>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#111827] text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
                    {agentQuickCmd}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Нужна, <strong>только если агент НЕ установлен</strong> — например, быстро проверить чужой или новый ноутбук с флешки без Google Диска.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile('KIBERone-Diagnostic.ps1', buildDiagnosticPs1());
                      onNotify('Скрипт разовой проверки скачан', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F3F4F6] whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Скачать .ps1
                  </button>
                </div>

                <ol className="text-xs text-[#475569] space-y-1.5 list-decimal list-inside pt-2 border-t border-[#F1F5F9]">
                  <li>Скачайте скрипт и запустите его на ноутбуке командой ниже:</li>
                  <li>
                    На Рабочем столе появятся <span className="font-mono">report_*.txt</span> и{' '}
                    <span className="font-mono">battery_report.html</span>.
                  </li>
                  <li>Перетащите оба файла в окно справа («Загрузка отчёта вручную»).</li>
                </ol>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span>Команда запуска разовой проверки:</span>
                    <button
                      type="button"
                      onClick={() => copyCmd('once', diagQuickCmd)}
                      className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                    >
                      {copiedId === 'once' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'once' ? 'Скопировано' : 'Копировать'}
                    </button>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#111827] text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
                    {diagQuickCmd}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Compact Google Remote Desktop Links */}
          <div className="pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#64748B] inline-flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-[#2563EB]" />
              Google Remote Desktop:
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="https://remotedesktop.google.com/access"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium"
              >
                Все экраны
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://remotedesktop.google.com/headless"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#475569] hover:text-[#111827]"
                title="Одноразовая команда для привязки ноутбука без входа в ваш Google-аккаунт"
              >
                Привязать без входа
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Right: Manual Report Upload */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col">
          <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
            <UploadCloud className="w-4 h-4 text-[#2563EB]" />
            Загрузка отчёта вручную
          </h3>
          <p className="text-xs text-[#64748B] mt-1 mb-3">
            Только для файлов от разовой проверки (или резервного <span className="font-mono">.json</span>). Если на ноутбуке стоит фоновый агент — сюда ничего грузить не нужно.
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
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileRef.current?.click();
              }
            }}
            className={`flex-1 min-h-[140px] flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer ${
              dragActive
                ? 'border-[#2563EB] bg-blue-50/50'
                : 'border-[#CBD5E1] hover:border-[#2563EB] hover:bg-[#F8FAFC]'
            }`}
          >
            <FileUp className="w-7 h-7 text-[#64748B] mb-2" />
            <div className="text-sm font-medium text-[#111827]">
              Перетащите файлы сюда или нажмите для выбора
            </div>
            <div className="text-xs text-[#64748B] mt-1">
              {reportFileName || batteryFileName
                ? `Выбрано: ${[reportFileName, batteryFileName].filter(Boolean).join(', ')}`
                : 'report_*.txt + battery_report.html (или .json)'}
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
            <div className="mt-4 pt-4 border-t border-[#E5E7EB] space-y-3">
              <div className="text-xs space-y-1">
                <div className="font-semibold text-[#111827] text-sm">
                  Распознан ПК: <span className="font-mono">{parsedPreview.hostname}</span>
                </div>
                <div className="text-[#64748B]">
                  {parsedPreview.model} · ОЗУ {parsedPreview.ramGb} ГБ · SSD свободно{' '}
                  {parsedPreview.ssdFreeGb} ГБ · Износ АКБ {parsedPreview.batteryWearPct}%
                  {parsedPreview.batteryChargePct !== undefined ? ` · Заряд ${parsedPreview.batteryChargePct}%` : ''}
                  {parsedPreview.batteryRuntimeMin ? ` · Держит ${formatBatteryRuntime(parsedPreview.batteryRuntimeMin)}` : ''}
                  {parsedPreview.batteryDead ? ' · АКБ НЕ ДЕРЖИТ' : ''}
                </div>
                {!reportText && batteryHtml && (
                  <div className="text-[#D97706]">
                    Загружен только файл батареи — добавьте <span className="font-mono">report_*.txt</span> для полных данных.
                  </div>
                )}
                {matchingExisting && (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                    Совпадение с <strong>{matchingExisting.code}</strong> ({LOCATION_LABELS[matchingExisting.locationKey]}).
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="text-[11px] text-[#64748B] space-y-1">
                  <span>Номер</span>
                  <input
                    value={targetCode}
                    onChange={(e) => setTargetCode(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
                  />
                </label>
                <label className="text-[11px] text-[#64748B] space-y-1">
                  <span>Локация</span>
                  <select
                    value={targetLoc}
                    onChange={(e) => setTargetLoc(e.target.value as LocationKey)}
                    className="w-full px-2.5 py-1.5 text-xs text-[#111827] border border-[#E5E7EB] rounded-lg bg-white"
                  >
                    <option value="pobeda">Победа</option>
                    <option value="mongora">Монгора</option>
                  </select>
                </label>
                <label className="text-[11px] text-[#64748B] space-y-1">
                  <span>Статус</span>
                  <select
                    value={targetUsage}
                    onChange={(e) => setTargetUsage(e.target.value as UsageStatus)}
                    className="w-full px-2.5 py-1.5 text-xs text-[#111827] border border-[#E5E7EB] rounded-lg bg-white"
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
                    className="px-3.5 py-1.5 bg-[#2563EB] text-white text-xs font-medium rounded-lg hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    Обновить {matchingExisting.code}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleConfirmImport(false)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg disabled:opacity-60 ${
                    matchingExisting
                      ? 'bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F8FAFC]'
                      : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  }`}
                >
                  {matchingExisting ? 'Создать новый' : `Добавить как ${targetCode}`}
                </button>
                <button
                  type="button"
                  onClick={resetUploadState}
                  className="px-2.5 py-1.5 text-xs text-[#64748B] hover:text-[#111827]"
                >
                  Сбросить
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Compact Settings & Backups */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.3fr_1fr] gap-4">
        {settings && (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#2563EB]" />
                  Авто-правила
                </h3>
                <HoverTooltip
                  title="Автоочистка временных файлов"
                  description="Если в новом отчёте на диске меньше 25 ГБ, сайт сам отправит агенту команду очистить TEMP и корзину — ничего нажимать не нужно."
                  className="block w-full"
                >
                  <label className="flex items-start justify-between gap-3 cursor-pointer w-full">
                    <span className="text-xs text-[#334155]">
                      Очистка TEMP, если на SSD меньше {settings.diskWarnGb} ГБ
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.autoCleanTemp}
                      onChange={(e) => onUpdateSettings({ autoCleanTemp: e.target.checked })}
                      className="mt-0.5 h-4 w-4 accent-[#2563EB] shrink-0"
                    />
                  </label>
                </HoverTooltip>
                <HoverTooltip
                  title="Автопроверка антивирусом"
                  description="Если в отчёте видно, что Windows Defender отключён, сайт автоматически поставит ноутбуку быструю антивирусную проверку."
                  className="block w-full"
                >
                  <label className="flex items-start justify-between gap-3 cursor-pointer w-full">
                    <span className="text-xs text-[#334155]">
                      Проверка Defender, если защита отключена
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.autoDefenderScan}
                      onChange={(e) => onUpdateSettings({ autoDefenderScan: e.target.checked })}
                      className="mt-0.5 h-4 w-4 accent-[#2563EB] shrink-0"
                    />
                  </label>
                </HoverTooltip>
              </div>

              <div className="space-y-2.5 sm:border-l sm:border-[#F1F5F9] sm:pl-4">
                <HoverTooltip
                  title="Разрешённые программы"
                  description="Программы из этого списка (например, рабочий VPN для ИИ) не считаются угрозой или игрой при анализе отчёта."
                  className="inline-flex"
                >
                  <h3 className="text-sm font-semibold text-[#111827] cursor-help">Белый список программ</h3>
                </HoverTooltip>
                <div className="flex flex-wrap gap-1.5">
                  {settings.whitelistApps.map((appName) => (
                    <span
                      key={appName}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#F3F4F6] text-[#111827] rounded-md"
                    >
                      {appName}
                      <button
                        type="button"
                        onClick={() => removeWhitelist(appName)}
                        className="text-[#64748B] hover:text-red-600"
                        title="Убрать"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={whitelistInput}
                    onChange={(e) => setWhitelistInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addWhitelist()}
                    placeholder="Добавить (напр. AmneziaVPN)"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                  <HoverTooltip
                    title="Добавить в белый список"
                    description="Добавит введённую программу в список разрешённых учебных инструментов."
                  >
                    <button
                      type="button"
                      onClick={addWhitelist}
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg whitespace-nowrap"
                    >
                      +
                    </button>
                  </HoverTooltip>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#2563EB]" />
              Экспорт и резервные копии
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Наведите на кнопку, чтобы посмотреть, для чего она и как работает.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <HoverTooltip
              title="Excel (CSV) — таблица для отчётности"
              description="Скачивает таблицу со всеми ноутбуками, локациями, состоянием и характеристиками. Открывается в Excel и Google Таблицах; обратно на сайт не загружается."
            >
              <button
                type="button"
                onClick={onExportCsv}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC]"
              >
                Excel (CSV)
              </button>
            </HoverTooltip>
            <HoverTooltip
              title="Бэкап JSON — полная копия базы"
              description="Сохраняет в файл все карточки, фото, заметки, настройки и историю. Делайте раз в неделю или перед переездом сайта на другой ПК."
            >
              <button
                type="button"
                onClick={onExportJson}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC]"
              >
                Бэкап JSON
              </button>
            </HoverTooltip>
            <HoverTooltip
              title="Импорт JSON — восстановление базы"
              description="Загружает обратно файл, ранее скачанный кнопкой «Бэкап JSON», и восстанавливает карточки. Отчёты разовой проверки сюда загружать не нужно."
            >
              <button
                type="button"
                onClick={() => jsonRef.current?.click()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-lg hover:bg-[#F8FAFC]"
              >
                Импорт JSON
              </button>
            </HoverTooltip>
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
            <HoverTooltip
              title="Демо-парк — тестовые ноутбуки"
              description="Добавляет вымышленные ноутбуки для примера, если база ещё пустая. Когда вы уже ведёте реальные ноутбуки школы, нажимать её не нужно."
            >
              <button
                type="button"
                onClick={onLoadDemo}
                className="px-3 py-1.5 text-xs font-medium bg-[#111827] text-white rounded-lg hover:bg-[#1E293B]"
              >
                Демо-парк
              </button>
            </HoverTooltip>
          </div>
        </div>
      </div>
    </div>
  );
}
