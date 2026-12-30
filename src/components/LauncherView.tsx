import { useRef, useState } from 'react';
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
  Maximize2,
  Palette,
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
  type LauncherTheme,
  type SchoolSettings,
} from '../types';
import { extractInstalledSoftwareList } from '../lib/diagnostics';
import {
  LAUNCHER_AMBIENT_EFFECTS,
  LAUNCHER_CURSORS,
  LAUNCHER_WALLPAPERS,
  LAUNCHER_WINDOW_STYLES,
  collectEmbeddedWallpapers,
  getCursorDef,
  getWallpaperCssStyle,
  getWallpaperDef,
  resolveLauncherTheme,
  triggerImageDownload,
} from '../lib/launcherThemes';
import {
  buildLauncherConfigPayload,
  buildLauncherPs1,
  buildLauncherResetPs1,
  computePinHashHex,
  downloadTextFile,
} from '../lib/psScripts';
import { HoverTooltip } from './HoverTooltip';
import { LauncherFullscreenPreview } from './LauncherFullscreenPreview';
import { AnimatedDesktopCursor, CursorGlyph } from './AnimatedCursorOverlay';
import { DesktopAmbientOverlay } from './DesktopAmbientOverlay';
import {
  OfficialDesktopIcon,
  WindowsFolderIcon,
  WindowsStartIcon,
} from './OfficialDesktopIcon';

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
    allowSites: ['site_scratch'],
  },
  {
    id: 'python',
    label: 'Python и веб',
    lessonTitle: 'Python / HTML / Figma',
    allowApps: ['app_vscode', 'app_figma', 'app_chrome'],
    allowSites: ['site_figma', 'site_replit', 'site_stepik', 'site_github'],
  },
  {
    id: '3d',
    label: '3D / Roblox / Unity',
    lessonTitle: '3D и разработка игр',
    allowApps: ['app_roblox_studio', 'app_blender', 'app_unity', 'app_chrome'],
    allowSites: ['site_tinkercad', 'site_roblox'],
  },
];

function stripRemovedSites(raw: LauncherConfig): LauncherConfig {
  return {
    ...raw,
    sites: raw.sites.filter(
      (s) => s.id !== 'site_kiberone' && !s.domain.toLowerCase().includes('kiber-one.com'),
    ),
  };
}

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
  const globalCfg: LauncherConfig = stripRemovedSites(settings.launcher || DEFAULT_LAUNCHER_CONFIG);
  const [selectedLaptopId, setSelectedLaptopId] = useState<string>('global');
  const selectedLaptop =
    selectedLaptopId === 'global' ? undefined : laptops.find((l) => l.id === selectedLaptopId);
  const cfg: LauncherConfig = selectedLaptop?.launcherConfig
    ? stripRemovedSites(selectedLaptop.launcherConfig)
    : globalCfg;

  const [showPin, setShowPin] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<'run' | 'reset' | null>(null);
  const [savingFolder, setSavingFolder] = useState(false);
  const [downloadingApp, setDownloadingApp] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [softwareSearch, setSoftwareSearch] = useState('');

  const theme = resolveLauncherTheme(cfg.theme);
  const wp = getWallpaperDef(theme.wallpaper);
  const cursorDef = getCursorDef(theme.cursorStyle);
  const inlineSurfaceRef = useRef<HTMLDivElement | null>(null);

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

  const updateTheme = (nextTheme: LauncherTheme) => {
    updateCfg({ ...cfg, theme: nextTheme });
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
    setDownloadingApp(true);
    try {
      const pinHash = await computePinHashHex(cfg.mentorPin || '1234');
      const embeddedWallpapers = await collectEmbeddedWallpapers();
      const suffix = selectedLaptop ? `-${selectedLaptop.code}` : '';
      downloadTextFile(
        `KIBERone-Launcher${suffix}.ps1`,
        buildLauncherPs1(cfg, syncFolderPath, pinHash, embeddedWallpapers),
      );
      onNotify(`Приложение лаунчера KIBERone-Launcher${suffix}.ps1 скачано (с заставками KIBERone)`, 'success');
    } finally {
      setDownloadingApp(false);
    }
  };

  const handleDownloadWallpaper = () => {
    if (!wp.imageUrl) return;
    triggerImageDownload(wp.imageUrl, wp.imageFileName || `kiberone-wallpaper-${wp.id}.jpg`);
    onNotify(`Заставка «${wp.label}» скачана`, 'success');
  };

  const handleDownloadReset = () => {
    downloadTextFile('KIBERone-Reset-Browsers.ps1', buildLauncherResetPs1());
    onNotify('Скрипт сброса браузеров скачан', 'success');
  };

  const launcherFileName = selectedLaptop ? `KIBERone-Launcher-${selectedLaptop.code}.ps1` : 'KIBERone-Launcher.ps1';
  const runCmd = `powershell -STA -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\${launcherFileName}"`;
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
                    <div className="flex items-center gap-2 min-w-0">
                      <OfficialDesktopIcon kind="app" name={prog} size={22} />
                      <span className="text-xs text-[#111827] truncate" title={prog}>
                        {prog}
                      </span>
                    </div>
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
                    <OfficialDesktopIcon
                      kind="app"
                      name={app.name}
                      target={app.target}
                      size={24}
                      locked={!app.allowed}
                    />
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
                    <OfficialDesktopIcon
                      kind="folder"
                      name={fld.name}
                      target={fld.path}
                      size={24}
                      locked={!fld.allowed}
                    />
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
                    <OfficialDesktopIcon
                      kind="site"
                      name={site.name}
                      target={site.url}
                      size={24}
                      locked={!site.allowed}
                    />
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

      {/* Style Customization & Authentic Windows Desktop Preview */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Palette className="w-4 h-4 text-[#2563EB]" />
            <span className="text-xs font-semibold text-[#111827]">
              Вид рабочего стола (как обычный Windows)
            </span>
            <span className="text-[11px] text-[#64748B]">
              · Выход наставника: <strong>Ctrl+Shift+M</strong> или ПКМ → «Параметры наставника»
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label
              className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] cursor-pointer"
              title="На ноутбуках автоматически читает все ярлыки рабочего стола Windows: разрешённые открыты, лишние скрыты или под замком"
            >
              <input
                type="checkbox"
                checked={cfg.syncRealDesktop ?? true}
                onChange={(e) => updateCfg({ ...cfg, syncRealDesktop: e.target.checked })}
                className="accent-[#2563EB]"
              />
              Реальные ярлыки Windows
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] cursor-pointer mr-1">
              <input
                type="checkbox"
                checked={cfg.allowStudentCustomization ?? true}
                onChange={(e) => updateCfg({ ...cfg, allowStudentCustomization: e.target.checked })}
                className="accent-[#2563EB]"
              />
              «Персонализация» по ПКМ
            </label>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#111827] hover:bg-[#1E293B] text-white rounded-xl whitespace-nowrap transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              На весь экран
            </button>
          </div>
        </div>

        {/* Quick KIBERone wallpaper & cursor bar */}
        <div className="px-5 py-3 border-b border-[#F1F5F9] bg-[#FAFAFB] flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#64748B] font-medium">Заставка:</span>
            {LAUNCHER_WALLPAPERS.filter((w) => w.imageUrl).map((w) => {
              const active = theme.wallpaper === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  title={w.label}
                  onClick={() => updateTheme({ ...theme, wallpaper: w.id })}
                  className={`flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-lg border transition-colors ${
                    active
                      ? 'border-[#111827] bg-white text-[#111827] font-semibold'
                      : 'border-[#E2E8F0] bg-white/70 text-[#475569] hover:border-[#94A3B8]'
                  }`}
                >
                  <span
                    className="w-8 h-5 rounded overflow-hidden shrink-0 inline-block"
                    style={getWallpaperCssStyle(w)}
                  >
                    {w.imageUrl && (
                      <img
                        src={w.imageUrl}
                        alt={w.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </span>
                  <span className="whitespace-nowrap">{w.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {wp.imageUrl && (
              <button
                type="button"
                onClick={handleDownloadWallpaper}
                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                Скачать обои
              </button>
            )}
            <div className="flex items-center gap-1.5">
              <span className="text-[#64748B] font-medium">Курсор:</span>
              <span className="w-7 h-7 rounded-md bg-white border border-[#E2E8F0] inline-flex items-center justify-center shrink-0">
                <CursorGlyph styleId={theme.cursorStyle} size={22} animate={theme.cursorStyle !== 'default'} />
              </span>
              <select
                aria-label="Курсор внутри рабочего стола"
                value={theme.cursorStyle}
                onChange={(e) => updateTheme({ ...theme, cursorStyle: e.target.value as LauncherTheme['cursorStyle'] })}
                className="px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-[#111827]"
              >
                {LAUNCHER_CURSORS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[#64748B] font-medium">Эффект:</span>
              <select
                aria-label="Эффект поверх рабочего стола"
                value={theme.ambientEffect}
                onChange={(e) =>
                  updateTheme({ ...theme, ambientEffect: e.target.value as LauncherTheme['ambientEffect'] })
                }
                className="px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-[#111827]"
              >
                {LAUNCHER_AMBIENT_EFFECTS.map((ef) => (
                  <option key={ef.id} value={ef.id}>
                    {ef.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[#64748B] font-medium">Окна:</span>
              <select
                aria-label="Стиль окон и виджетов"
                value={theme.windowStyle}
                onChange={(e) =>
                  updateTheme({ ...theme, windowStyle: e.target.value as LauncherTheme['windowStyle'] })
                }
                className="px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-[#111827]"
              >
                {LAUNCHER_WINDOW_STYLES.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Authentic Windows 11 Desktop Inline Preview — KIBERone wallpaper + official icons */}
        <div
          ref={inlineSurfaceRef}
          data-custom-cursor={theme.cursorStyle !== 'default' ? 'on' : 'off'}
          className="relative h-72 p-3 overflow-hidden transition-colors"
          style={{ ...getWallpaperCssStyle(wp), cursor: cursorDef.css }}
          onClick={() => setPreviewOpen(true)}
          title="Нажмите, чтобы открыть предпросмотр на весь экран"
        >
          <DesktopAmbientOverlay
            surfaceRef={inlineSurfaceRef}
            effect={theme.ambientEffect}
            soundFx={theme.soundFx}
            compact
          />
          <AnimatedDesktopCursor
            surfaceRef={inlineSurfaceRef}
            cursorStyle={theme.cursorStyle}
            showTrail={theme.showEffects}
          />
          <div
            className="relative z-10 h-full gap-x-2 gap-y-1.5"
            style={{
              display: 'grid',
              gridAutoFlow: 'column',
              gridTemplateRows: 'repeat(3, minmax(0, 1fr))',
              width: 'max-content',
            }}
          >
            {[
              ...cfg.apps.map((a) => ({ kind: 'app' as const, id: a.id, name: a.name, target: a.target, allowed: a.allowed })),
              ...cfg.folders.map((f) => ({ kind: 'folder' as const, id: f.id, name: f.name, target: f.path, allowed: f.allowed })),
              ...cfg.sites.map((s) => ({ kind: 'site' as const, id: s.id, name: s.name, target: s.url, allowed: s.allowed })),
            ]
              .filter((it) => cfg.displayMode !== 'clean' || it.allowed)
              .slice(0, 12)
              .map((it) => (
                <div
                  key={it.id}
                  data-desktop-tile="1"
                  className="desktop-tile-interactive w-[78px] flex flex-col items-center justify-start gap-1"
                >
                  <div className="desktop-tile-icon relative">
                    <OfficialDesktopIcon
                      kind={it.kind}
                      name={it.name}
                      target={it.target}
                      size={40}
                      locked={!it.allowed}
                    />
                    {!it.allowed && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#0F172A]/90 border border-white/45 flex items-center justify-center">
                        <Lock className="w-2 h-2 text-white" />
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-medium leading-tight text-center line-clamp-2 w-full ${
                      wp.dark ? 'text-white' : 'text-[#0F172A]'
                    }`}
                    style={{
                      textShadow: wp.dark
                        ? '0 1px 3px rgba(0,0,0,0.9)'
                        : '0 1px 2px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.85)',
                    }}
                  >
                    {it.name}
                  </span>
                </div>
              ))}
          </div>
          <span className="z-20 absolute bottom-2.5 right-3 text-[10px] text-white/95 bg-black/55 px-2.5 py-1 rounded-md backdrop-blur-sm">
            Нажмите для полноэкранного просмотра
          </span>
        </div>

        {/* Authentic mini Windows 11 taskbar strip */}
        <div className="h-9 px-3 flex items-center justify-between border-t border-white/10 bg-[#141A26] text-[#F1F5F9] text-[10px]">
          <span className="opacity-65 hidden sm:inline">🌤 21°C</span>
          <div className="flex items-center gap-2.5 mx-auto">
            <WindowsStartIcon size={15} />
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[9.5px] opacity-80">Поиск</span>
            <WindowsFolderIcon size={16} />
            <OfficialDesktopIcon kind="app" name="Google Chrome" size={16} />
          </div>
          <span className="opacity-75 tabular-nums">РУС · 12:00</span>
        </div>
      </div>

      <LauncherFullscreenPreview
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        config={cfg}
        laptopName={selectedLaptop ? selectedLaptop.code : 'Все ноутбуки'}
        onChangeTheme={updateTheme}
      />

      {/* Download / Sync / Launch */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
              Приложение лаунчера и быстрая настройка на ноутбуке
            </h3>
            <p className="text-xs text-[#64748B] leading-relaxed">
              При первом запуске создаётся полноценное приложение Windows без чёрного окна консоли и ярлык <strong>«KIBERone Настройка»</strong> — через него (или по <strong>Ctrl+Shift+M</strong>) можно за секунды включать и выключать программы, папки, сайты и заставки прямо на ноутбуке. Все официальные иконки берутся прямо из Windows.
              {connectedFolderName
                ? ` Папка «${connectedFolderName}» подключена.`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {connectedFolderName && (
              <HoverTooltip
                title="Обновить правила на всех ноутбуках"
                description="Сохраняет файл launcher_config.json в общую папку KIBERone_Sync. В запущенном лаунчере достаточно нажать «Обновить» по правому клику."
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
              title="Скачать приложение лаунчера (всё внутри)"
              description="Включает заставки KIBERone (офлайн), извлечение реальных иконок Windows, окно быстрой настройки для наставника и автосоздание ярлыков приложения (.exe)."
            >
              <button
                type="button"
                onClick={handleDownloadLauncher}
                disabled={downloadingApp}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingApp ? 'Собираю...' : 'Скачать приложение (.ps1)'}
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
