import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Battery,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  HardDrive,
  Lightbulb,
  Lock,
  Monitor,
  Pencil,
  Plus,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  CHASSIS_IMAGES,
  type LaptopRecord,
  type PersonalDeviceOwnerRole,
  type PersonalDeviceRecord,
  type PersonalDeviceStatus,
  type PersonalDeviceType,
} from '../types';
import desktopGamingImg from '../assets/images/desktop_gaming_pc_1798725762715.jpg';
import desktopOfficeImg from '../assets/images/desktop_office_pc_1798725763512.jpg';
import { downloadTextFile } from '../lib/ps/diagnosticAndAgent';
import { isMobileDevice } from '../lib/storage';
import {
  OWNER_ROLE_LABELS,
  buildAiPromptForDevice,
  buildMasterNoteForService,
  buildPcMasterCmd,
  evaluatePersonalDeviceAdvice,
  extractSafePersonalMetrics,
  getServiceVerdict,
} from '../lib/personalDevices';
import { describeLaptopPlainly, getPowerScoreTone } from '../lib/powerAndSoftware';

function getPersonalDevicePhoto(
  device: PersonalDeviceRecord,
  powerTotal: number,
): { src: string; caption: string } {
  const gpu = device.gpu || '';
  const isGamingGpu = /(rtx|gtx|radeon\s*(rx|r7|r9|xt)|quadro|intel\s*arc\s*a\d|geforce)/i.test(gpu);
  if (device.deviceType === 'desktop') {
    if (isGamingGpu || powerTotal >= 65) {
      return { src: desktopGamingImg, caption: 'Игровой / мощный ПК' };
    }
    return { src: desktopOfficeImg, caption: 'Стационарный ПК' };
  }
  if (isGamingGpu || powerTotal >= 65) {
    return { src: CHASSIS_IMAGES.black_gaming.src, caption: 'Мощный ноутбук' };
  }
  if (powerTotal >= 45) {
    return { src: CHASSIS_IMAGES.silver_ultrabook.src, caption: 'Рабочий ноутбук' };
  }
  return { src: CHASSIS_IMAGES.dark_office.src, caption: 'Базовый ноутбук' };
}

interface MyPcViewProps {
  devices: PersonalDeviceRecord[];
  schoolLaptops: LaptopRecord[];
  onSaveDevice: (device: PersonalDeviceRecord) => void;
  onImportDevices: (devices: PersonalDeviceRecord[]) => number;
  onDeleteDevice: (id: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

function makeDeviceId(): string {
  return `personal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function formatDateRu(iso: string): string {
  if (!iso) return 'не обновлялось';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'не обновлялось';
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
}

interface EditorState {
  mode: 'create' | 'edit';
  draft: PersonalDeviceRecord;
}

export function MyPcView({
  devices,
  schoolLaptops,
  onSaveDevice,
  onImportDevices,
  onDeleteDevice,
  onNotify,
}: MyPcViewProps) {
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [copiedServiceId, setCopiedServiceId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupImportRef = useRef<HTMLInputElement | null>(null);
  const isMobile = isMobileDevice();

  const openCreateModal = () => {
    setEditor({
      mode: 'create',
      draft: {
        id: makeDeviceId(),
        name: devices.length === 0 ? 'Мой рабочий ПК' : 'Новое устройство',
        ownerRole: devices.length === 0 ? 'mine' : 'manager',
        deviceType: devices.length === 0 ? 'desktop' : 'laptop',
        status: 'reserve',
        computerName: '',
        model: '',
        os: 'Windows 10 / 11',
        cpu: '',
        gpu: '',
        ramGb: 8,
        ssdTotalGb: 256,
        ssdFreeGb: 80,
        ssdHealth: 'Healthy',
        startupCount: 6,
        defenderEnabled: true,
        defenderAgeDays: 0,
        criticalErrorsCount: 0,
        batteryPresent: devices.length > 0,
        batteryWearPct: devices.length > 0 ? 10 : undefined,
        notes: '',
        updatedAtIso: new Date().toISOString(),
      },
    });
  };

  const openEditModal = (device: PersonalDeviceRecord) => {
    setEditor({ mode: 'edit', draft: { ...device } });
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const cleanName = editor.draft.name.trim() || 'Своё устройство';
    const next: PersonalDeviceRecord = {
      ...editor.draft,
      name: cleanName,
      batteryPresent: editor.draft.deviceType === 'laptop',
      updatedAtIso: new Date().toISOString(),
    };
    onSaveDevice(next);
    setEditor(null);
    onNotify(`Сохранено: ${cleanName}`, 'success');
  };

  const processReportFiles = async (files: FileList | null, targetId?: string | null) => {
    if (!files || files.length === 0) return;
    let reportText = '';
    let batteryHtml = '';
    for (const file of Array.from(files)) {
      const content = await file.text();
      if (/\.html?$/i.test(file.name)) batteryHtml = content;
      else reportText = content;
    }
    if (!reportText.trim()) {
      onNotify('Нужен файл отчёта report_*.txt (можно вместе с battery_report.html)', 'error');
      return;
    }

    const parsedHostMatch = reportText.match(/^COMPUTERNAME:\s*(.+)$/im);
    const reportHost = (parsedHostMatch?.[1] || '').trim().toUpperCase();

    const target =
      (targetId ? devices.find((d) => d.id === targetId) : undefined) ||
      (reportHost
        ? devices.find((d) => (d.computerName || '').trim().toUpperCase() === reportHost)
        : undefined);

    const metrics = extractSafePersonalMetrics(reportText, batteryHtml, target);

    if (target) {
      const updated: PersonalDeviceRecord = {
        ...target,
        ...metrics,
        name: target.name,
        ownerRole: target.ownerRole,
        status: target.status,
      };
      onSaveDevice(updated);
      onNotify(`Отчёт загружен: обновлена карточка «${updated.name}»`, 'success');
    } else {
      const created: PersonalDeviceRecord = {
        id: makeDeviceId(),
        name: metrics.computerName || 'Мой ПК',
        ownerRole: 'mine',
        status: 'reserve',
        ...metrics,
      };
      onSaveDevice(created);
      onNotify(`Добавлена новая карточка «${created.name}»`, 'success');
    }

    setUploadTargetId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const triggerUploadFor = (targetId: string | null) => {
    setUploadTargetId(targetId);
    fileInputRef.current?.click();
  };

  const handleDownloadMaster = () => {
    downloadTextFile('KIBERone-PC-Master.cmd', buildPcMasterCmd(), 'application/octet-stream');
    onNotify('Скачан Мастер ПК — откройте его двойным кликом', 'success');
  };

  const handleExportBackup = () => {
    if (devices.length === 0) {
      onNotify('Пока нечего сохранять — добавьте хотя бы одно устройство', 'info');
      return;
    }
    const payload = {
      type: 'kiberone_my_pc_backup',
      version: 1,
      exportedAtIso: new Date().toISOString(),
      devices,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kiberone-my-pc-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Файл сохранён (${devices.length} устр.)`, 'success');
  };

  const handleImportBackupFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      let list: unknown[] | null = null;
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.devices)) {
          list = obj.devices;
        } else if (Array.isArray(obj.personalDevices)) {
          list = obj.personalDevices;
        } else if (Array.isArray(obj.laptops) && !obj.devices) {
          onNotify('Это резервная копия школьных ноутбуков. Загрузите её в разделе «Агент и отчёты».', 'error');
          return;
        }
      }
      if (!list || list.length === 0) {
        onNotify('В файле не найдены устройства раздела «Моё ПК».', 'error');
        return;
      }
      const importedCount = onImportDevices(list as PersonalDeviceRecord[]);
      if (importedCount > 0) {
        onNotify(`Загружено устройств: ${importedCount}`, 'success');
      } else {
        onNotify('Не удалось распознать карточки устройств в файле.', 'error');
      }
    } catch {
      onNotify('Не удалось прочитать файл JSON. Выберите файл, сохранённый кнопкой «Сохранить в файл».', 'error');
    }
  };

  const handleCopyAiPrompt = async (device: PersonalDeviceRecord) => {
    try {
      const prompt = buildAiPromptForDevice(device, schoolLaptops);
      await navigator.clipboard.writeText(prompt);
      setCopiedPromptId(device.id);
      onNotify('Промпт скопирован — вставьте его в любой бесплатный ИИ-чат', 'success');
      window.setTimeout(() => setCopiedPromptId((prev) => (prev === device.id ? null : prev)), 2500);
    } catch {
      onNotify('Не удалось скопировать промпт автоматически', 'error');
    }
  };

  const handleCopyServiceNote = async (device: PersonalDeviceRecord) => {
    try {
      const advice = evaluatePersonalDeviceAdvice(device, schoolLaptops);
      const note = buildMasterNoteForService(device, advice);
      await navigator.clipboard.writeText(note);
      setCopiedServiceId(device.id);
      onNotify('Памятка для мастера скопирована', 'success');
      window.setTimeout(() => setCopiedServiceId((prev) => (prev === device.id ? null : prev)), 2500);
    } catch {
      onNotify('Не удалось скопировать памятку автоматически', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.html,.htm"
        multiple
        className="hidden"
        onChange={(e) => processReportFiles(e.target.files, uploadTargetId)}
      />

      <input
        ref={backupImportRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          void handleImportBackupFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top header */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-semibold text-[#111827]">
            Мастер обслуживания: мой ПК и ноутбуки сотрудников
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#6B7280]">
            <span className="inline-flex items-center gap-1.5 text-[#374151] font-medium">
              <Lock className="w-3.5 h-3.5 text-[#2563EB]" />
              Хранится только в этом браузере
            </span>
            <span>·</span>
            <span>Отдельно от школьных ноутбуков Победа / Монгора</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportBackup}
            disabled={devices.length === 0}
            title="Сохранить список своих ПК в файл для переноса в другой браузер или на телефон"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#111827] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#2563EB]" />
            Сохранить в файл
          </button>
          <button
            type="button"
            onClick={() => backupImportRef.current?.click()}
            title="Загрузить ранее сохранённый файл .json со своими ПК"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#111827] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#2563EB]" />
            Загрузить из файла
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-[#111827] hover:bg-[#1F2937] text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Добавить своё устройство
          </button>
        </div>
      </div>

      {/* Compact PC Assistant bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#2563EB] shrink-0" />
            <h3 className="text-base font-semibold text-[#111827]">Мастер порядка и ПК для Windows</h3>
          </div>
          {isMobile ? (
            <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
              Запуск мастера <span className="font-mono">.cmd</span> работает только на компьютере с Windows. С телефона удобно просматривать карточки, переносить список кнопкой <strong>«Загрузить из файла»</strong> выше или загружать готовый <span className="font-mono">report_*.txt</span>.
            </p>
          ) : (
            <>
              <p className="text-xs sm:text-sm text-[#6B7280]">
                Проверка ПК, уборка мусора, сортировщик папок, старые и большие файлы, расширенный поиск и удаление программ с очисткой хвостов.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={handleDownloadMaster}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Скачать Мастер ПК
                </button>
                <span className="text-xs text-[#6B7280]">
                  Запуск двойным кликом · SmartScreen: «Подробнее» → «Выполнить»
                </span>
              </div>
            </>
          )}
        </div>

        {/* Drag & Drop upload box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            processReportFiles(e.dataTransfer.files, null);
          }}
          className={`lg:col-span-5 p-4 rounded-xl border-2 border-dashed flex flex-col sm:flex-row lg:flex-col items-center justify-center text-center gap-2 transition-colors ${
            dragOver ? 'bg-[#EFF6FF] border-[#2563EB]' : 'bg-[#F9FAFB] border-[#D1D5DB]'
          }`}
        >
          <div className="text-xs font-semibold text-[#111827]">
            {isMobile ? (
              <>Выберите готовый отчёт <span className="font-mono">report_*.txt</span></>
            ) : (
              <>Перетащите <span className="font-mono">report_*.txt</span> с Рабочего стола</>
            )}
          </div>
          <button
            type="button"
            onClick={() => triggerUploadFor(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#111827] hover:bg-[#1F2937] text-white transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Выбрать файл
          </button>
        </div>
      </div>

      {/* Empty state */}
      {devices.length === 0 && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
          <Monitor className="w-10 h-10 text-[#9CA3AF] mx-auto" />
          <div className="text-base font-semibold text-[#111827]">Пока нет устройств</div>
          <p className="text-sm text-[#6B7280] max-w-md mx-auto">
            {isMobile
              ? 'Загрузите файл резервной копии .json с компьютера, выберите отчёт report_*.txt выше или добавьте карточку вручную.'
              : <>Запустите «Мастер ПК», перетащите готовый файл <span className="font-mono">report_*.txt</span> выше или загрузите сохранённый <span className="font-mono">.json</span>.</>}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => backupImportRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#111827] text-sm font-medium cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#2563EB]" />
              Загрузить из файла
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111827] text-white text-sm font-medium hover:bg-[#1F2937] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Добавить своё устройство
            </button>
          </div>
        </div>
      )}

      {/* Device cards stacked cleanly without any tab bar */}
      <div className="space-y-5">
        {devices.map((device) => {
          const advice = evaluatePersonalDeviceAdvice(device, schoolLaptops);
          const verdict = getServiceVerdict(device, advice);
          const plain = describeLaptopPlainly({
            ramGb: device.ramGb,
            gpu: device.gpu,
            cpu: device.cpu,
            ssdFreeGb: device.ssdFreeGb,
            batteryDead: device.batteryDead,
            batteryWearPct: device.batteryWearPct || 0,
            batteryRuntimeMin: device.batteryRuntimeMin,
          });
          const tone = getPowerScoreTone(advice.power.total);
          const photo = getPersonalDevicePhoto(device, advice.power.total);

          return (
            <section
              key={device.id}
              className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] space-y-5"
            >
              {/* Card Header */}
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#F3F4F6]">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                  <div className="w-36 sm:w-40 aspect-[4/3] rounded-xl bg-[#EDF0F4] border border-[#E5E7EB] overflow-hidden shrink-0">
                    <img
                      src={photo.src}
                      alt={device.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg sm:text-xl font-bold text-[#111827]">
                        {device.name}
                      </h3>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[#374151]">
                        {OWNER_ROLE_LABELS[device.ownerRole]}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                          device.status === 'reserve'
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {device.status === 'reserve' ? 'В резерве / эталон' : 'В работе'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#6B7280]">
                      {[device.computerName, device.model, device.os].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs font-medium text-[#4B5563]">
                      {photo.caption}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-start md:items-end shrink-0">
                  <div
                    className={`px-3.5 py-1.5 rounded-xl border border-current/15 text-base sm:text-lg font-bold tabular-nums ${tone.bg} ${tone.text}`}
                  >
                    {advice.power.total} / 100
                  </div>
                  <span className="text-[11px] font-medium text-[#6B7280] mt-0.5">
                    {plain.levelTitle}
                  </span>
                </div>
              </div>

              {/* 3-level Verdict Banner */}
              <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${verdict.wrapClass}`}>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${verdict.badgeClass}`}>
                      Итог проверки
                    </span>
                    <span className="text-sm sm:text-base font-bold text-[#111827]">
                      {verdict.label}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">
                    {verdict.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyServiceNote(device)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] shrink-0 cursor-pointer"
                >
                  {copiedServiceId === device.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <ClipboardList className="w-3.5 h-3.5" />
                  )}
                  {copiedServiceId === device.id ? 'Скопировано' : 'Памятка для мастера'}
                </button>
              </div>

              {/* Specs bars + 4 compact tiles */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-7 space-y-3.5">
                  <div>
                    <div className="flex items-baseline justify-between gap-2 text-sm mb-1">
                      <span className="font-medium text-[#111827]">
                        Процессор:{' '}
                        <span className="font-normal text-[#4B5563]">
                          {device.cpu || 'не указан'}
                        </span>
                      </span>
                      <span className="font-semibold text-[#111827] tabular-nums shrink-0">
                        {advice.power.cpuScore} / 40
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2563EB]"
                        style={{ width: `${Math.round((advice.power.cpuScore / 40) * 100)}%` }}
                      />
                    </div>
                    <div className="text-xs text-[#6B7280] mt-1">{plain.cpuPlain}</div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2 text-sm mb-1">
                      <span className="font-medium text-[#111827]">
                        Видеокарта:{' '}
                        <span className="font-normal text-[#4B5563]">
                          {device.gpu || 'не указана'}
                        </span>
                      </span>
                      <span className="font-semibold text-[#111827] tabular-nums shrink-0">
                        {advice.power.gpuScore} / 35
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#10B981]"
                        style={{ width: `${Math.round((advice.power.gpuScore / 35) * 100)}%` }}
                      />
                    </div>
                    <div className="text-xs text-[#6B7280] mt-1">{plain.gpuPlain}</div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2 text-sm mb-1">
                      <span className="font-medium text-[#111827]">
                        Память:{' '}
                        <span className="font-normal text-[#4B5563]">
                          {device.ramGb > 0
                            ? `${device.ramGb >= 15.5 && device.ramGb <= 16.5 ? 16 : device.ramGb} ГБ ОЗУ`
                            : 'не указана'}
                        </span>
                      </span>
                      <span className="font-semibold text-[#111827] tabular-nums shrink-0">
                        {advice.power.ramScore} / 25
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2563EB]"
                        style={{ width: `${Math.round((advice.power.ramScore / 25) * 100)}%` }}
                      />
                    </div>
                    <div className="text-xs text-[#6B7280] mt-1">{plain.ramPlain}</div>
                  </div>
                </div>

                {/* 4 health tiles */}
                <div className="xl:col-span-5 grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                      <HardDrive className="w-3.5 h-3.5" />
                      Диск C: (SSD)
                    </div>
                    <div className="text-sm font-semibold text-[#111827] mt-1 tabular-nums">
                      {device.ssdFreeGb > 0
                        ? `${device.ssdFreeGb} / ${device.ssdTotalGb} ГБ`
                        : 'не указано'}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        device.ssdFreeGb > 0 && device.ssdFreeGb < 50
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {device.ssdHealth === 'Healthy'
                        ? `Исправен · занято ${advice.ssdUsedPct}%`
                        : 'Требует проверки'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                      <Sparkles className="w-3.5 h-3.5" />
                      Автозагрузка
                    </div>
                    <div className="text-sm font-semibold text-[#111827] mt-1 tabular-nums">
                      {device.startupCount} включено
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        device.startupCount >= 12 ? 'text-amber-600' : 'text-[#6B7280]'
                      }`}
                    >
                      {device.startupCount >= 12 ? 'Много при старте' : 'Нормально'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Защита
                    </div>
                    <div className="text-sm font-semibold text-[#111827] mt-1">
                      {device.defenderEnabled === true
                        ? 'Включена'
                        : device.defenderEnabled === false
                          ? 'Выключена'
                          : 'Не проверено'}
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">
                      {device.defenderAgeDays !== null
                        ? `Базы: ${device.defenderAgeDays === 0 ? 'свежие' : `${device.defenderAgeDays} дн.`}`
                        : 'Безопасность Windows'}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                    {device.deviceType === 'laptop' ? (
                      <>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                          <Battery className="w-3.5 h-3.5" />
                          Батарея
                        </div>
                        <div className="text-sm font-semibold text-[#111827] mt-1">
                          {device.batteryDead
                            ? 'Не держит'
                            : typeof device.batteryWearPct === 'number'
                              ? `Износ ${device.batteryWearPct}%`
                              : 'Не указано'}
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">
                          Записей ошибок: {device.criticalErrorsCount}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Журнал сбоев
                        </div>
                        <div className="text-sm font-semibold text-[#111827] mt-1 tabular-nums">
                          {device.criticalErrorsCount} за 14 дн.
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">
                          От сети (без батареи)
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Plain-language summary */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] text-sm text-[#374151]">
                <span className="font-semibold text-[#111827]">Для чего подходит: </span>
                {plain.bestFor}
                {device.notes && (
                  <span className="block text-xs text-[#6B7280] mt-1">{device.notes}</span>
                )}
              </div>

              {/* What is bad / What can be improved */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-red-50/40 border border-red-100 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    <h4 className="text-sm font-semibold text-[#111827]">
                      Что плохо / мешает работе
                    </h4>
                  </div>
                  {advice.badItems.length > 0 ? (
                    <div className="space-y-2">
                      {advice.badItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-lg bg-white border border-red-200/80 space-y-1"
                        >
                          <div className="text-sm font-semibold text-red-900">{item.title}</div>
                          <p className="text-xs text-[#4B5563] leading-relaxed">
                            {item.description}
                          </p>
                          {item.actionHint && (
                            <p className="text-xs font-medium text-[#111827]">
                              Как исправить: {item.actionHint}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-700 bg-white border border-emerald-200/70 rounded-lg p-3">
                      Серьёзных проблем не найдено.
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-amber-50/40 border border-amber-100 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="w-4 h-4 text-amber-600" />
                    <h4 className="text-sm font-semibold text-[#111827]">
                      Что можно улучшить
                    </h4>
                  </div>
                  {advice.improveItems.length > 0 ? (
                    <div className="space-y-2">
                      {advice.improveItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-lg bg-white border border-amber-200/80 space-y-1"
                        >
                          <div className="text-sm font-semibold text-[#111827]">{item.title}</div>
                          <p className="text-xs text-[#4B5563] leading-relaxed">
                            {item.description}
                          </p>
                          {item.actionHint && (
                            <p className="text-xs font-medium text-[#111827]">
                              Совет: {item.actionHint}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-700 bg-white border border-emerald-200/70 rounded-lg p-3">
                      Дополнительных улучшений не требуется.
                    </div>
                  )}
                </div>
              </div>

              {/* Good metrics + School comparison */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <h4 className="text-sm font-semibold text-[#111827]">Что уже хорошо</h4>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {advice.goodItems.map((item) => (
                      <span
                        key={item.id}
                        title={item.description}
                        className="text-xs font-medium px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800"
                      >
                        {item.title}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-[#2563EB]" />
                    <h4 className="text-sm font-semibold text-[#111827]">
                      Сравнение со школьными ноутбуками
                    </h4>
                  </div>
                  {advice.comparison ? (
                    <div className="space-y-1.5">
                      <div className="text-sm font-semibold text-[#1E3A8A]">
                        {advice.comparison.headline}
                      </div>
                      <p className="text-xs text-[#4B5563] leading-relaxed">
                        {advice.comparison.explanation}
                      </p>
                      <div className="text-[11px] text-[#6B7280] pt-1">
                        Средний в школе: {advice.comparison.avgSchoolScore}/100 ({advice.comparison.schoolCount} шт.) · CPU{' '}
                        {advice.comparison.deltaCpu >= 0 ? '+' : ''}
                        {advice.comparison.deltaCpu} · GPU{' '}
                        {advice.comparison.deltaGpu >= 0 ? '+' : ''}
                        {advice.comparison.deltaGpu} · ОЗУ{' '}
                        {advice.comparison.deltaRam >= 0 ? '+' : ''}
                        {advice.comparison.deltaRam}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#6B7280]">
                      Когда в разделе «Ноутбуки» появятся школьные ноутбуки, здесь автоматически покажется разница по CPU, GPU и памяти.
                    </p>
                  )}
                </div>
              </div>

              {/* Optional local-only startup & error breakdown */}
              {((device.startupNames && device.startupNames.length > 0) ||
                (device.errorHighlights && device.errorHighlights.length > 0)) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  {device.startupNames && device.startupNames.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-white border border-[#E5E7EB] space-y-2">
                      <div className="text-xs font-semibold text-[#374151]">
                        Включённая автозагрузка (хранится только локально)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {device.startupNames.map((name) => (
                          <span
                            key={name}
                            className="text-[11px] px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[#374151]"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {device.errorHighlights && device.errorHighlights.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-white border border-[#E5E7EB] space-y-1.5">
                      <div className="text-xs font-semibold text-[#374151]">
                        Разбор системных записей (хранится только локально)
                      </div>
                      <ul className="space-y-1 text-xs text-[#4B5563]">
                        {device.errorHighlights.map((errLine) => (
                          <li key={errLine}>• {errLine}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Footer actions */}
              <div className="pt-4 border-t border-[#F3F4F6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
                <span>Обновлено: {formatDateRu(device.updatedAtIso)}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyAiPrompt(device)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DBEAFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] font-medium cursor-pointer"
                  >
                    {copiedPromptId === device.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {copiedPromptId === device.id ? 'Промпт скопирован' : 'Промпт для ИИ'}
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerUploadFor(device.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] font-medium cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Обновить из отчёта
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(device)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] font-medium cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Изменить
                  </button>
                  {confirmDeleteId === device.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteDevice(device.id);
                          setConfirmDeleteId(null);
                          onNotify(`Удалено: ${device.name}`, 'info');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 cursor-pointer"
                      >
                        Точно удалить
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] cursor-pointer"
                      >
                        Отмена
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(device.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-red-200 hover:text-red-600 text-[#6B7280] font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Удалить
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Add / Edit modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditor}
            className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base sm:text-lg font-semibold text-[#111827]">
                {editor.mode === 'create' ? 'Добавить своё устройство' : 'Редактировать устройство'}
              </h3>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3F4F6] text-[#6B7280] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#374151]">Название</span>
                <input
                  type="text"
                  required
                  value={editor.draft.name}
                  onChange={(e) => setEditor({ ...editor, draft: { ...editor.draft, name: e.target.value } })}
                  placeholder="Например: Мой рабочий ПК или Ноутбук управляющей"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">Чьё устройство</span>
                <select
                  value={editor.draft.ownerRole}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, ownerRole: e.target.value as PersonalDeviceOwnerRole },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="mine">Мой</option>
                  <option value="manager">Управляющая</option>
                  <option value="staff">Коллега</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">Тип</span>
                <select
                  value={editor.draft.deviceType}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, deviceType: e.target.value as PersonalDeviceType },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="desktop">Стационарный ПК</option>
                  <option value="laptop">Ноутбук</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">Статус</span>
                <select
                  value={editor.draft.status}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, status: e.target.value as PersonalDeviceStatus },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="reserve">В резерве / эталон</option>
                  <option value="active">В работе</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">ОЗУ (ГБ)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={editor.draft.ramGb}
                  onChange={(e) =>
                    setEditor({ ...editor, draft: { ...editor.draft, ramGb: Number(e.target.value) || 0 } })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#374151]">Процессор (CPU)</span>
                <input
                  type="text"
                  value={editor.draft.cpu}
                  onChange={(e) => setEditor({ ...editor, draft: { ...editor.draft, cpu: e.target.value } })}
                  placeholder="Intel Core i5-1235U / Ryzen 5 5500U"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#374151]">Видеокарта (GPU)</span>
                <input
                  type="text"
                  value={editor.draft.gpu}
                  onChange={(e) => setEditor({ ...editor, draft: { ...editor.draft, gpu: e.target.value } })}
                  placeholder="Intel Iris Xe / NVIDIA GTX 1650"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">SSD всего (ГБ)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={editor.draft.ssdTotalGb}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, ssdTotalGb: Number(e.target.value) || 0 },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">SSD свободно (ГБ)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={editor.draft.ssdFreeGb}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, ssdFreeGb: Number(e.target.value) || 0 },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">Включено в автозагрузке</span>
                <input
                  type="number"
                  min={0}
                  value={editor.draft.startupCount}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, startupCount: Number(e.target.value) || 0 },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">Записей ошибок (14 дн.)</span>
                <input
                  type="number"
                  min={0}
                  value={editor.draft.criticalErrorsCount}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: { ...editor.draft, criticalErrorsCount: Number(e.target.value) || 0 },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              {editor.draft.deviceType === 'laptop' && (
                <label className="block">
                  <span className="text-xs font-medium text-[#374151]">Износ батареи (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editor.draft.batteryWearPct ?? 0}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        draft: { ...editor.draft, batteryWearPct: Number(e.target.value) || 0 },
                      })
                    }
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-xs font-medium text-[#374151]">Защита от вирусов</span>
                <select
                  value={editor.draft.defenderEnabled === null ? 'unknown' : editor.draft.defenderEnabled ? 'on' : 'off'}
                  onChange={(e) =>
                    setEditor({
                      ...editor,
                      draft: {
                        ...editor.draft,
                        defenderEnabled:
                          e.target.value === 'unknown' ? null : e.target.value === 'on',
                      },
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="on">Включена</option>
                  <option value="off">Выключена</option>
                  <option value="unknown">Не проверено</option>
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-[#374151]">Заметка</span>
                <textarea
                  rows={2}
                  value={editor.draft.notes || ''}
                  onChange={(e) => setEditor({ ...editor, draft: { ...editor.draft, notes: e.target.value } })}
                  placeholder="Например: используется для проверки проектов и презентаций"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F3F4F6]">
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm font-medium text-[#374151] hover:bg-[#F9FAFB] cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#111827] text-white text-sm font-medium hover:bg-[#1F2937] cursor-pointer"
              >
                Сохранить
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
