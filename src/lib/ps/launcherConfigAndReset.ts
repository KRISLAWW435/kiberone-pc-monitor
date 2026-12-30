import type { LauncherConfig } from '../../types';

export async function computePinHashHex(pin: string): Promise<string> {
  const clean = (pin || '1234').trim();
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const data = new TextEncoder().encode(`kiberone:${clean}`);
    const hash = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export function buildLauncherConfigPayload(
  config: LauncherConfig,
  pinHashHex: string,
): Record<string, unknown> {
  return {
    lessonTitle: config.lessonTitle.trim() || 'Урок KIBERone',
    displayMode: config.displayMode,
    browserMode: config.browserMode,
    restartBrowsersOnApply: Boolean(config.restartBrowsersOnApply),
    allowStudentCustomization: config.allowStudentCustomization ?? true,
    syncRealDesktop: config.syncRealDesktop ?? true,
    theme: config.theme || {
      wallpaper: 'light',
      accent: 'blue',
      buttonStyle: 'rounded',
      iconStyle: 'soft',
      cursorStyle: 'default',
      cardLayout: 'cards',
      avatar: 'rocket',
      showGreeting: true,
      showEffects: false,
      soundFx: false,
      ambientEffect: 'none',
      windowStyle: 'glass',
      playfulDesktop: true,
      easterEggs: false,
    },
    pinHashHex: pinHashHex || '',
    updatedAtIso: new Date().toISOString(),
    apps: config.apps.map((a) => ({
      id: a.id,
      name: a.name,
      target: a.target,
      allowed: Boolean(a.allowed),
    })),
    folders: config.folders.map((f) => ({
      id: f.id,
      name: f.name,
      path: f.path,
      allowed: Boolean(f.allowed),
    })),
    sites: config.sites.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url,
      domain: s.domain,
      allowed: Boolean(s.allowed),
    })),
  };
}

export function buildLauncherResetPs1(): string {
  const lines = [
    '# KIBERone - Сброс ограничений всех браузеров (возврат в обычный режим)',
    '# Запустите от имени администратора',
    '$ErrorActionPreference = "SilentlyContinue"',
    '$regRoots = @(',
    '  "HKLM:\\SOFTWARE\\Policies\\Google\\Chrome",',
    '  "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge",',
    '  "HKLM:\\SOFTWARE\\Policies\\YandexBrowser",',
    '  "HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave"',
    ')',
    'foreach ($root in $regRoots) {',
    '  Remove-Item -Path "$root\\URLBlocklist" -Recurse -Force -ErrorAction SilentlyContinue',
    '  Remove-Item -Path "$root\\URLAllowlist" -Recurse -Force -ErrorAction SilentlyContinue',
    '}',
    '$ffPaths = @(',
    '  "C:\\Program Files\\Mozilla Firefox\\distribution\\policies.json",',
    '  "C:\\Program Files (x86)\\Mozilla Firefox\\distribution\\policies.json"',
    ')',
    'foreach ($ff in $ffPaths) {',
    '  if (Test-Path $ff) { Remove-Item -Path $ff -Force -ErrorAction SilentlyContinue }',
    '}',
    'Write-Host "Готово! Ограничения сайтов сняты для Chrome, Edge, Яндекс.Браузера, Brave и Firefox." -ForegroundColor Green',
    'Write-Host "Перезапустите открытые браузеры, чтобы изменения вступили в силу." -ForegroundColor Cyan',
  ];
  return '\uFEFF' + lines.join('\r\n');
}
