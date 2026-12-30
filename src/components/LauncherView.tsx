import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  Laptop,
  Lock,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  DEFAULT_LAUNCHER_CONFIG,
  LOCATION_LABELS,
  type LaptopRecord,
  type LauncherConfig,
  type SchoolSettings,
} from '../types';
import { extractInstalledSoftwareList } from '../lib/diagnostics';
import {
  buildLauncherConfigPayload,
  buildLauncherPs1,
  buildLauncherResetPs1,
  computePinHashHex,
  downloadTextFile,
} from '../lib/psScripts';
import { HoverTooltip } from './HoverTooltip';

interface LauncherViewProps {
  laptops: LaptopRecord[];
  settings: SchoolSettings;
  syncFolderPath: string;
  connectedFolderName: string;
  onUpdateSettings: (patch: Partial<SchoolSettings>) => Promise<void>;
  onSaveLaptopLauncher: (laptopId: string, config?: LauncherConfig) => Promise<void>;
  onSaveLauncherConfigToFolder: (payload: Record<string, unknown>, hostname?: string) => Promise<void>;
  onUnlockBrowsers: (laptop?: LaptopRecord) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
    .replace(/[^a-z0-9.\-]/g, '');
}

const PRESETS: Array<{
  id: string;
  label: string;
  lessonTitle: string;
  allowApps: string[];
  allowSites: string[];
}> = [
  {
    id: 'scratch',
    label: 'Scratch / младшие',
    lessonTitle: 'Scratch и логика',
    allowApps: ['app_scratch', 'app_chrome'],
    allowSites: ['site_scratch', 'site_kiberone'],
  },
  {
    id: 'python',
    label: 'Python и веб',
    lessonTitle: 'Python / HTML / Figma',
    allowApps: ['app_vscode', 'app_figma', 'app_chrome'],
    allowSites: ['site_figma', 'site_replit', 'site_stepik', 'site_github', 'site_kiberone'],
  },
  {
    id: '3d',
    label: '3D / Roblox / Unity',
    lessonTitle: '3D и разработка игр',
    allowApps: ['app_roblox_studio', 'app_blender', 'app_unity', 'app_chrome'],
    allowSites: ['site_tinkercad', 'site_roblox', 'site_kiberone'],
  },
];

export function LauncherView({
  laptops,
  settings,
  syncFolderPath,
  connectedFolderName,
  onUpdateSettings,
  onSaveLaptopLauncher,
  onSaveLauncherConfigToFolder,
  onUnlockBrowsers,
  onNotify,
}: LauncherViewProps) {
  const globalCfg: LauncherConfig = settings.launcher || DEFAULT_LAUNCHER_CONFIG;
  const [selectedLaptopId, setSelectedLaptopId] = useState<string>('global');
  const selectedLaptop =
    selectedLaptopId === 'global' ? undefined : laptops.find((l) => l.id === selectedLaptopId);
  const cfg: LauncherConfig = selectedLaptop?.launcherConfig || globalCfg;

  const [showPin, setShowPin] = useState(false);
  const [copiedId, setCopiedId] = useState<'run' | 'reset' | null>(null);
  const [savingFolder, setSavingFolder] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [softwareSearch, setSoftwareSearch] = useState('');

  const [newAppName, setNewAppName] = useState('');
  const [newAppTarget, setNewAppTarget] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderPath, setNewFolderPath] = useState('');
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteUrl, setNewSiteUrl] = useState('');

  const updateCfg = async (next: LauncherConfig) => {
    if (selectedLaptop) {
      await onSaveLaptopLauncher(selectedLaptop.id, next);
    } else {
      await onUpdateSettings({ launcher: next });
    }
  };

  const installedSoftware = selectedLaptop
    ? extractInstalledSoftwareList(selectedLaptop.rawReportSnippet, selectedLaptop.installedGames)
    : [];
  const filteredSoftware = installedSoftware.filter((name) =>
    softwareSearch.trim() ? name.toLowerCase().includes(softwareSearch.trim().toLowerCase()) : true,
  );

  const quickAddInstalledApp = (programName: string, allowed: boolean) => {
    const clean = programName.trim().slice(0, 50);
    const existing = cfg.apps.find((a) => a.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      updateCfg({
        ...cfg,
        apps: cfg.apps.map((a) => (a.id === existing.id ? { ...a, allowed } : a)),
      });
      onNotify(`${clean}: ${allowed ? 'разрешено' : 'под PIN-кодом'}`, 'success');
      return;
    }
    updateCfg({
      ...cfg,
      apps: [
        ...cfg.apps,
        { id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: clean, target: clean, allowed },
      ],
    });
    onNotify(`${clean} добавлено (${allowed ? 'разрешено' : 'под PIN-кодом'})`, 'success');
  };

  const applyPreset = async (presetId: string) => {
    const p = PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    await updateCfg({
      ...cfg,
      lessonTitle: p.lessonTitle,
      apps: cfg.apps.map((a) => ({ ...a, allowed: p.allowApps.includes(a.id) })),
      sites: cfg.sites.map((s) => ({ ...s, allowed: p.allowSites.includes(s.id) })),
    });
    onNotify(`Применён набор «${p.label}»`, 'success');
  };

  const toggleApp = (id: string) => {
    updateCfg({
      ...cfg,
      apps: cfg.apps.map((a) => (a.id === id ? { ...a, allowed: !a.allowed } : a)),
    });
  };

  const removeApp = (id: string) => {
    updateCfg({
      ...cfg,
      apps: cfg.apps.filter((a) => a.id !== id),
    });
  };

  const addApp = () => {
    const name = newAppName.trim();
    const target = newAppTarget.trim();
    if (!name || !target) return;
    updateCfg({
      ...cfg,
      apps: [
        ...cfg.apps,
        { id: `app_${Date.now()}`, name: name.slice(0, 50), target: target.slice(0, 260), allowed: true },
      ],
    });
    setNewAppName('');
    setNewAppTarget('');
  };

  const toggleFolder = (id: string) => {
    updateCfg({
      ...cfg,
      folders: cfg.folders.map((f) => (f.id === id ? { ...f, allowed: !f.allowed } : f)),
    });
  };

  const removeFolder = (id: string) => {
    updateCfg({
      ...cfg,
      folders: cfg.folders.filter((f) => f.id !== id),
    });
  };

  const addFolder = () => {
    const name = newFolderName.trim();
    const path = newFolderPath.trim();
    if (!name || !path) return;
    updateCfg({
      ...cfg,
      folders: [
        ...cfg.folders,
        { id: `fld_${Date.now()}`, name: name.slice(0, 50), path: path.slice(0, 260), allowed: true },
      ],
    });
    setNewFolderName('');
    setNewFolderPath('');
  };

  const toggleSite = (id: string) => {
    updateCfg({
      ...cfg,
      sites: cfg.sites.map((s) => (s.id === id ? { ...s, allowed: !s.allowed } : s)),
    });
  };

  const removeSite = (id: string) => {
    updateCfg({
      ...cfg,
      sites: cfg.sites.filter((s) => s.id !== id),
    });
  };

  const addSite = () => {
    const rawUrl = newSiteUrl.trim();
    const domain = normalizeDomain(rawUrl);
    if (!domain) {
      onNotify('Введите адрес сайта, например scratch.mit.edu', 'info');
      return;
    }
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${domain}`;
    const name = newSiteName.trim() || domain;
    updateCfg({
      ...cfg,
      sites: [
        ...cfg.sites,
        { id: `site_${Date.now()}`, name: name.slice(0, 50), url: url.slice(0, 300), domain, allowed: true },
      ],
    });
    setNewSiteName('');
    setNewSiteUrl('');
  };

  const handleSaveToFolder = async () => {
    setSavingFolder(true);
    try {
      const pinHash = await computePinHashHex(cfg.mentorPin || '1234');
      await onSaveLauncherConfigToFolder(
        buildLauncherConfigPayload(cfg, pinHash),
        selectedLaptop?.hostname || undefined,
      );
    } finally {
      setSavingFolder(false);
    }
  };

  const handleUnlockLesson = async () => {
    setUnlocking(true);
    try {
      const unlockedCfg: LauncherConfig = { ...cfg, browserMode: 'none' };
      await updateCfg(unlockedCfg);
      if (connectedFolderName) {
        const pinHash = await computePinHashHex(unlockedCfg.mentorPin || '1234');
        await onSaveLauncherConfigToFolder(
          buildLauncherConfigPayload(unlockedCfg, pinHash),
          selectedLaptop?.hostname || undefined,
        );
      }
      await onUnlockBrowsers(selectedLaptop);
    } finally {
      setUnlocking(false);
    }
  };

  const handleDownloadLauncher = async () => {
    const pinHash = await computePinHashHex(cfg.mentorPin || '1234');
    const suffix = selectedLaptop ? `-${selectedLaptop.code}` : '';
    downloadTextFile(`KIBERone-Launcher${suffix}.ps1`, buildLauncherPs1(cfg, syncFolderPath, pinHash));
    onNotify(`Лаунчер KIBERone-Launcher${suffix}.ps1 скачан`, 'success');
  };

  const handleDownloadReset = () => {
    downloadTextFile('KIBERone-Reset-Browsers.ps1', buildLauncherResetPs1());
    onNotify('Скрипт сброса браузеров скачан', 'success');
  };

  const runCmd = `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\KIBERone-Launcher.ps1"`;
  const resetCmd = `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\KIBERone-Reset-Browsers.ps1"`;

  const copyText = (id: 'run' | 'reset', txt: string) => {
    navigator.clipboard?.writeText(txt);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
    onNotify('Команда скопирована', 'success');
  };

  const allowedAppsCount = cfg.apps.filter((a) => a.allowed).length;
  const allowedSitesCount = cfg.sites.filter((s) => s.allowed).length;
  const allowedFoldersCount = cfg.folders.filter((f) => f.allowed).length;

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Intro & Presets */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#111827] flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#2563EB]" />
              Лёгкий лаунчер урока
            </h2>
            <p className="text-xs text-[#64748B] max-w-2xl leading-relaxed">
              Настройте общий шаблон для всех ПК или выберите конкретный ноутбук — подтянем список программ, которые реально на нём установлены. После занятия всё снимается одной кнопкой.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <HoverTooltip
              title="Одним нажатием завершить урок"
              description={
                selectedLaptop
                  ? `Отключит ограничения сайтов и отправит команду разблокировки на ${selectedLaptop.code}.`
                  : 'Отключит ограничения сайтов и отправит команду разблокировки на все ноутбуки с агентом.'
              }
            >
              <button
                type="button"
                onClick={handleUnlockLesson}
                disabled={unlocking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-[#15803D] border border-emerald-200 rounded-xl disabled:opacity-60 whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                {unlocking
                  ? 'Снимаю...'
                  : selectedLaptop
                    ? `Снять ограничения (${selectedLaptop.code})`
                    : 'Снять ограничения везде'}
              </button>
            </HoverTooltip>
          </div>
        </div>

        {/* Laptop Selector + Quick Presets */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-4 border-t border-[#F1F5F9]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#374151]">Для какого ПК:</span>
            <select
              aria-label="Выбор ноутбука для настройки лаунчера"
              value={selectedLaptopId}
              onChange={(e) => {
                setSelectedLaptopId(e.target.value);
                setSoftwareSearch('');
              }}
              className="px-3 py-1.5 text-xs font-medium bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg text-[#111827]"
            >
              <option value="global">Общий шаблон (все ноутбуки)</option>
              {laptops.map((lap) => (
                <option key={lap.id} value={lap.id}>
                  {lap.code} · {LOCATION_LABELS[lap.locationKey]}
                  {lap.launcherConfig ? ' (свои правила)' : ''}
                </option>
              ))}
            </select>
            {selectedLaptop && selectedLaptop.launcherConfig && (
              <button
                type="button"
                onClick={() => onSaveLaptopLauncher(selectedLaptop.id, undefined)}
                className="text-xs text-[#64748B] hover:text-[#DC2626] hover:underline whitespace-nowrap"
              >
                Вернуть общий шаблон
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="text-xs text-[#64748B] mr-0.5">Набор:</span>
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-2.5 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg transition-colors whitespace-nowrap"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Core Mode Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-4 border-t border-[#F1F5F9]">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#374151]">Как показывать закрытое</div>
            <div className="flex flex-col gap-1.5">
              <label className="flex items-start gap-2 text-xs text-[#475569] cursor-pointer">
                <input
                  type="radio"
                  name="displayMode"
                  checked={cfg.displayMode === 'lock'}
                  onChange={() => updateCfg({ ...cfg, displayMode: 'lock' })}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <span>
                  <strong>С замочком (PIN)</strong> — всё видно, но закрытое открывается только по паролю наставника.
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-[#475569] cursor-pointer">
                <input
                  type="radio"
                  name="displayMode"
                  checked={cfg.displayMode === 'clean'}
                  onChange={() => updateCfg({ ...cfg, displayMode: 'clean' })}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <span>
                  <strong>Чистый стол</strong> — видны только разрешённые программы, папки и сайты на этот урок.
                </span>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#374151]">Контроль всех браузеров</div>
            <div className="flex flex-col gap-1.5">
              <label className="flex items-start gap-2 text-xs text-[#475569] cursor-pointer">
                <input
                  type="radio"
                  name="browserMode"
                  checked={cfg.browserMode === 'whitelist'}
                  onChange={() => updateCfg({ ...cfg, browserMode: 'whitelist' })}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <span>
                  <strong>Белый список везде</strong> — Chrome, Edge, Яндекс, Brave и Firefox откроют только разрешённые сайты.
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-[#475569] cursor-pointer">
                <input
                  type="radio"
                  name="browserMode"
                  checked={cfg.browserMode === 'none'}
                  onChange={() => updateCfg({ ...cfg, browserMode: 'none' })}
                  className="mt-0.5 accent-[#2563EB]"
                />
                <span>
                  <strong>Не ограничивать сайты</strong> — использовать только экран лаунчера.
                </span>
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs text-[#374151] space-y-1">
              <span className="font-semibold">Название занятия</span>
              <input
                value={cfg.lessonTitle}
                onChange={(e) => updateCfg({ ...cfg, lessonTitle: e.target.value.slice(0, 60) })}
                placeholder="Например: Scratch и логика"
                className="w-full px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </label>
            <div className="flex items-end gap-2">
              <label className="flex-1 text-xs text-[#374151] space-y-1">
                <span className="font-semibold">PIN-код наставника</span>
                <div className="relative">
                  <input
                    type={showPin ? 'text' : 'password'}
                    value={cfg.mentorPin}
                    onChange={(e) => updateCfg({ ...cfg, mentorPin: e.target.value.slice(0, 12) })}
                    placeholder="1234"
                    className="w-full px-3 pr-8 py-1.5 text-xs font-mono bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#111827]"
                    aria-label="Показать или скрыть PIN"
                  >
                    {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.restartBrowsersOnApply}
                onChange={(e) => updateCfg({ ...cfg, restartBrowsersOnApply: e.target.checked })}
                className="accent-[#2563EB]"
              />
              Перезапускать открытые браузеры при применении правил
            </label>
          </div>
        </div>
      </div>

      {/* Installed software picker for selected laptop */}
      {selectedLaptop && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Программы, уже найденные на {selectedLaptop.code} ({installedSoftware.length})
              </h3>
              <p className="text-xs text-[#64748B]">
                Нажмите «Разрешить» или «Под PIN», чтобы сразу добавить программу с этого ноутбука в правила урока.
              </p>
            </div>
            {installedSoftware.length > 0 && (
              <input
                value={softwareSearch}
                onChange={(e) => setSoftwareSearch(e.target.value)}
                placeholder="Поиск программы..."
                className="px-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg sm:w-56"
              />
            )}
          </div>

          {installedSoftware.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              Список программ с этого ноутбука ещё не поступил — обновите отчёт агента, чтобы увидеть всё установленное ПО.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
              {filteredSoftware.slice(0, 60).map((prog) => {
                const matched = cfg.apps.find((a) => a.name.toLowerCase() === prog.toLowerCase());
                return (
                  <div
                    key={prog}
                    className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] flex items-center justify-between gap-2"
                  >
                    <span className="text-xs text-[#111827] truncate" title={prog}>
                      {prog}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => quickAddInstalledApp(prog, true)}
                        className={`px-2 py-1 text-[10px] font-medium rounded-md transition-colors ${
                          matched?.allowed === true
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-white border border-[#E5E7EB] text-[#15803D] hover:bg-emerald-50'
                        }`}
                      >
                        Ок
                      </button>
                      <button
                        type="button"
                        onClick={() => quickAddInstalledApp(prog, false)}
                        className={`px-2 py-1 text-[10px] font-medium rounded-md transition-colors ${
                          matched?.allowed === false
                            ? 'bg-[#111827] text-white'
                            : 'bg-white border border-[#E5E7EB] text-[#475569] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        PIN
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3 Lists: Apps, Folders, Sites */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Apps */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                <Laptop className="w-4 h-4 text-[#2563EB]" />
                Программы
              </h3>
              <span className="text-xs font-mono text-[#64748B] tabular-nums">
                открыто {allowedAppsCount}/{cfg.apps.length}
              </span>
            </div>
            <div className="divide-y divide-[#F1F5F9] max-h-72 overflow-y-auto pr-1">
              {cfg.apps.map((app) => (
                <div key={app.id} className="py-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleApp(app.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        app.allowed
                          ? 'bg-[#16A34A] border-[#16A34A] text-white'
                          : 'bg-white border-[#CBD5E1] text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-xs font-medium truncate ${app.allowed ? 'text-[#111827]' : 'text-[#64748B]'}`}>
                        {app.name}
                      </span>
                      <span className="block text-[10px] font-mono text-[#94A3B8] truncate">
                        {app.allowed ? app.target : `🔒 По PIN · ${app.target}`}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeApp(app.id)}
                    className="p-1 text-[#94A3B8] hover:text-[#DC2626] rounded"
                    aria-label={`Удалить ${app.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#F1F5F9] space-y-2">
            <div className="grid grid-cols-1 gap-1.5">
              <input
                value={newAppName}
                onChange={(e) => setNewAppName(e.target.value)}
                placeholder="Название (напр. PyCharm)"
                className="px-2.5 py-1.5 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg"
              />
              <div className="flex gap-1.5">
                <input
                  value={newAppTarget}
                  onChange={(e) => setNewAppTarget(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addApp()}
                  placeholder="Файл или путь (pycharm64.exe)"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg"
                />
                <button
                  type="button"
                  onClick={addApp}
                  className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#1E293B] text-white rounded-lg text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Folders */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#2563EB]" />
                Папки урока
              </h3>
              <span className="text-xs font-mono text-[#64748B] tabular-nums">
                открыто {allowedFoldersCount}/{cfg.folders.length}
              </span>
            </div>
            <div className="divide-y divide-[#F1F5F9] max-h-72 overflow-y-auto pr-1">
              {cfg.folders.map((fld) => (
                <div key={fld.id} className="py-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleFolder(fld.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        fld.allowed
                          ? 'bg-[#16A34A] border-[#16A34A] text-white'
                          : 'bg-white border-[#CBD5E1] text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-xs font-medium truncate ${fld.allowed ? 'text-[#111827]' : 'text-[#64748B]'}`}>
                        {fld.name}
                      </span>
                      <span className="block text-[10px] font-mono text-[#94A3B8] truncate">
                        {fld.allowed ? fld.path : `🔒 По PIN · ${fld.path}`}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFolder(fld.id)}
                    className="p-1 text-[#94A3B8] hover:text-[#DC2626] rounded"
                    aria-label={`Удалить ${fld.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#F1F5F9] space-y-2">
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Название (напр. Урок 5)"
              className="w-full px-2.5 py-1.5 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg"
            />
            <div className="flex gap-1.5">
              <input
                value={newFolderPath}
                onChange={(e) => setNewFolderPath(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addFolder()}
                placeholder="%USERPROFILE%\Desktop\Урок5"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="button"
                onClick={addFolder}
                className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#1E293B] text-white rounded-lg text-xs inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Websites */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#2563EB]" />
                Сайты (все браузеры)
              </h3>
              <span className="text-xs font-mono text-[#64748B] tabular-nums">
                открыто {allowedSitesCount}/{cfg.sites.length}
              </span>
            </div>
            <div className="divide-y divide-[#F1F5F9] max-h-72 overflow-y-auto pr-1">
              {cfg.sites.map((site) => (
                <div key={site.id} className="py-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSite(site.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        site.allowed
                          ? 'bg-[#16A34A] border-[#16A34A] text-white'
                          : 'bg-white border-[#CBD5E1] text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-xs font-medium truncate ${site.allowed ? 'text-[#111827]' : 'text-[#64748B]'}`}>
                        {site.name}
                      </span>
                      <span className="block text-[10px] font-mono text-[#94A3B8] truncate">
                        {site.allowed ? site.domain : `🔒 Заблокирован · ${site.domain}`}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSite(site.id)}
                    className="p-1 text-[#94A3B8] hover:text-[#DC2626] rounded"
                    aria-label={`Удалить ${site.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#F1F5F9] space-y-2">
            <input
              value={newSiteName}
              onChange={(e) => setNewSiteName(e.target.value)}
              placeholder="Название (напр. Poki или Code.org)"
              className="w-full px-2.5 py-1.5 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg"
            />
            <div className="flex gap-1.5">
              <input
                value={newSiteUrl}
                onChange={(e) => setNewSiteUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addSite()}
                placeholder="https://code.org"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="button"
                onClick={addSite}
                className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#1E293B] text-white rounded-lg text-xs inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Download / Sync / Launch */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
              Запуск и обновление правил на ноутбуках
            </h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Политики сайтов применяются официально через Windows сразу для Chrome, Edge, Яндекс.Браузера, Brave и Firefox — без конфликтов с антивирусом.
              {connectedFolderName
                ? ` Папка «${connectedFolderName}» подключена: можно отправлять новые правила прямо туда без перекачивания скрипта.`
                : ' Если подключить общую папку KIBERone_Sync, правила будут обновляться на всех ноутбуках по нажатию одной кнопки.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {connectedFolderName && (
              <HoverTooltip
                title="Обновить правила на всех ноутбуках"
                description="Сохраняет файл launcher_config.json в общую папку KIBERone_Sync. В запущенном лаунчере достаточно нажать «Обновить правила»."
              >
                <button
                  type="button"
                  onClick={handleSaveToFolder}
                  disabled={savingFolder}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#16A34A] hover:bg-[#15803D] text-white rounded-xl disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingFolder ? 'Сохраняю...' : 'Сохранить в папку'}
                </button>
              </HoverTooltip>
            )}
            <HoverTooltip
              title="Скачать скрипт лаунчера"
              description="Содержит окно лаунчера, текущие настройки, список сайтов и зашифрованный (SHA-256) PIN-код наставника."
            >
              <button
                type="button"
                onClick={handleDownloadLauncher}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать лаунчер (.ps1)
              </button>
            </HoverTooltip>
            <HoverTooltip
              title="Экстренный сброс браузеров"
              description="Если нужно быстро вернуть обычный доступ ко всем сайтам во всех браузерах — скачайте и запустите этот файл от администратора."
            >
              <button
                type="button"
                onClick={handleDownloadReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#111827] rounded-xl whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />
                Сброс браузеров
              </button>
            </HoverTooltip>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-3 border-t border-[#F1F5F9]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#64748B]">
              <span>Команда запуска лаунчера (PowerShell от администратора):</span>
              <button
                type="button"
                onClick={() => copyText('run', runCmd)}
                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
              >
                {copiedId === 'run' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === 'run' ? 'Скопировано' : 'Копировать'}
              </button>
            </div>
            <div className="px-3 py-2 rounded-lg bg-[#111827] text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
              {runCmd}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#64748B]">
              <span>Команда снятия ограничений со всех браузеров:</span>
              <button
                type="button"
                onClick={() => copyText('reset', resetCmd)}
                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
              >
                {copiedId === 'reset' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === 'reset' ? 'Скопировано' : 'Копировать'}
              </button>
            </div>
            <div className="px-3 py-2 rounded-lg bg-[#111827] text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
              {resetCmd}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
