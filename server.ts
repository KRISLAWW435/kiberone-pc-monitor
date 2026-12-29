import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_COMMANDS = new Set([
  'clean_temp',
  'reset_network',
  'defender_quick_scan',
  'check_system_files',
  'trim_startup',
  'identify_screen',
  'reboot_graceful',
  'collect_report_now',
]);

interface PendingAgentReport {
  id: string;
  token: string;
  hostname: string;
  rustdeskId: string;
  powerOnline: boolean;
  reportText: string;
  batteryHtml: string;
  activity: Array<{ appName: string; category: string; minutes: number; date: string }>;
  receivedAtIso: string;
}

interface PendingHeartbeat {
  token: string;
  hostname: string;
  rustdeskId: string;
  powerOnline: boolean;
  ssdFreeGb: number | null;
  lastSeenAtIso: string;
}

interface QueuedCommandItem {
  commandId: string;
  token: string;
  hostname: string;
  laptopCode: string;
  commandType: string;
  status: 'queued' | 'sent';
  createdAtIso: string;
}

interface CommandResultItem {
  commandId: string;
  token: string;
  hostname: string;
  status: 'done' | 'error';
  resultMessage: string;
  finishedAtIso: string;
}

// Bounded in-memory dispatch queues keyed per school agent token.
// Long-term durable history is synced straight into Firebase Firestore by the dashboard.
const pendingReports = new Map<string, PendingAgentReport[]>();
const heartbeats = new Map<string, Map<string, PendingHeartbeat>>();
const commandQueues = new Map<string, QueuedCommandItem[]>();
const commandResults = new Map<string, CommandResultItem[]>();

function isValidToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_\-]{8,128}$/.test(value);
}

function sanitizeStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getOrCreateArray<T>(map: Map<string, T[]>, key: string): T[] {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  return arr;
}

function buildDiagnosticPs1(): string {
  const lines = [
    '# KIBERone - Разовая диагностика ноутбука (PowerShell)',
    '# Создаёт report_<COMPUTERNAME>.txt и battery_report.html на Рабочем столе',
    '$ErrorActionPreference = "SilentlyContinue"',
    '$desktop = [Environment]::GetFolderPath("Desktop")',
    '$hostName = $env:COMPUTERNAME',
    '$reportPath = Join-Path $desktop "report_$hostName.txt"',
    '$batteryPath = Join-Path $desktop "battery_report.html"',
    '',
    '$os = Get-CimInstance Win32_OperatingSystem',
    '$cs = Get-CimInstance Win32_ComputerSystem',
    '$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1',
    '$gpu = (Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join "; "',
    `$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"`,
    '$phys = Get-PhysicalDisk | Select-Object FriendlyName, MediaType, HealthStatus',
    '$battery = Get-CimInstance Win32_Battery | Select-Object -First 1',
    '$mp = Get-MpComputerStatus',
    '$startup = Get-CimInstance Win32_StartupCommand | Select-Object -First 25 | ForEach-Object { "$($_.Name) | $($_.Command)" }',
    '$uninst = @(',
    '  "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",',
    '  "HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",',
    '  "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"',
    ') | ForEach-Object { Get-ItemProperty $_ -ErrorAction SilentlyContinue } | Where-Object { $_.DisplayName } | Select-Object -ExpandProperty DisplayName -Unique | Sort-Object | Select-Object -First 120',
    `$errors = Get-WinEvent -FilterHashtable @{LogName="System"; Level=1,2; StartTime=(Get-Date).AddDays(-14)} -MaxEvents 15 | ForEach-Object { "$($_.TimeCreated.ToString('yyyy-MM-dd HH:mm')) [$($_.ProviderName)] $(($_.Message -split [char]10)[0])" }`,
    '$netUser = net user $env:USERNAME 2>$null | Out-String',
    '$pwdEmpty = ($netUser -match "Password required\\s+No" -or $netUser -match "Требуется пароль\\s+Нет")',
    '$powerOnline = if ($battery) { $battery.BatteryStatus -eq 2 } else { $true }',
    '$diskTotalGb = if ($disk) { [math]::Round($disk.Size / 1GB, 1) } else { 0 }',
    '$diskFreeGb = if ($disk) { [math]::Round($disk.FreeSpace / 1GB, 1) } else { 0 }',
    '$ramGb = if ($cs) { [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) } else { 0 }',
    '$smartWarn = ($phys | Where-Object { $_.HealthStatus -and $_.HealthStatus -ne "Healthy" }).Count -gt 0',
    '',
    'powercfg /batteryreport /output "$batteryPath" | Out-Null',
    '',
    '$out = @(',
    '  "=== KIBERONE DIAGNOSTIC REPORT ===",',
    `  "GENERATED_AT: $((Get-Date).ToString('o'))",`,
    '  "COMPUTERNAME: $hostName",',
    '  "MODEL: $($cs.Manufacturer) $($cs.Model)",',
    '  "OS: $($os.Caption) ($($os.Version))",',
    '  "CPU: $($cpu.Name)",',
    '  "GPU: $gpu",',
    '  "RAM_GB: $ramGb",',
    '  "DISK_TOTAL_GB: $diskTotalGb",',
    '  "DISK_FREE_GB: $diskFreeGb",',
    '  "SMART_WARNING: $smartWarn",',
    '  "POWER_ONLINE: $powerOnline",',
    `  "DEFENDER_ENABLED: $(if ($mp) { $mp.RealTimeProtectionEnabled } else { 'Unknown' })",`,
    `  "DEFENDER_SIGNATURES_AGE_DAYS: $(if ($mp) { $mp.AntivirusSignatureAge } else { 'Unknown' })",`,
    '  "PASSWORD_EMPTY: $pwdEmpty",',
    '  "CRITICAL_ERRORS_COUNT: $(($errors | Measure-Object).Count)",',
    '  "",',
    '  "=== DISKS ==="',
    ')',
    '$out += ($phys | ForEach-Object { "$($_.FriendlyName) | $($_.MediaType) | $($_.HealthStatus)" })',
    '$out += ""',
    '$out += "=== STARTUP ==="',
    '$out += $startup',
    '$out += ""',
    '$out += "=== INSTALLED SOFTWARE ==="',
    '$out += $uninst',
    '$out += ""',
    '$out += "=== RECENT CRITICAL ERRORS (14D) ==="',
    '$out += $errors',
    '',
    '[System.IO.File]::WriteAllLines($reportPath, $out, (New-Object System.Text.UTF8Encoding $true))',
    'Write-Host ""',
    'Write-Host "Готово! Файлы сохранены на Рабочем столе:" -ForegroundColor Green',
    'Write-Host "  1) $reportPath"',
    'Write-Host "  2) $batteryPath"',
    'Write-Host "Перетащите оба файла в раздел «Агент и отчёты» на сайте KIBERone." -ForegroundColor Cyan',
  ];
  return '\uFEFF' + lines.join('\r\n');
}

function buildAgentPs1(baseUrl: string, token: string, installRustdesk: boolean): string {
  const safeBase = baseUrl.replace(/'/g, '');
  const safeToken = token.replace(/[^a-zA-Z0-9_\-]/g, '');
  const rustdeskInstallBlock = installRustdesk
    ? [
        '  # Автоматическая установка бесплатного клиента RustDesk (если ещё не установлен)',
        '  $rdExe = "$env:ProgramFiles\\RustDesk\\rustdesk.exe"',
        '  if (-not (Test-Path $rdExe)) {',
        '    Write-Host "Проверяю и устанавливаю RustDesk через winget..." -ForegroundColor Cyan',
        '    if (Get-Command winget -ErrorAction SilentlyContinue) {',
        '      winget install --id RustDesk.RustDesk -e --silent --accept-package-agreements --accept-source-agreements',
        '      Start-Sleep -Seconds 3',
        '      if (Test-Path $rdExe) {',
        '        Write-Host "RustDesk установлен! Откройте его один раз и задайте постоянный пароль в разделе Безопасность." -ForegroundColor Green',
        '      } else {',
        '        Write-Host "Не удалось завершить автоустановку RustDesk. Скачайте его вручную с https://rustdesk.com" -ForegroundColor Yellow',
        '      }',
        '    } else {',
        '      Write-Host "На этом ПК не найден winget. Установите RustDesk вручную с официального сайта: https://rustdesk.com" -ForegroundColor Yellow',
        '    }',
        '  } else {',
        '    Write-Host "RustDesk уже установлен." -ForegroundColor Green',
        '  }',
      ]
    : [];
  const lines = [
    '# KIBERone - Фоновый агент мониторинга и безопасных команд',
    '# Запустите от имени администратора для установки автозапуска в Планировщике Windows.',
    `$ServerUrl = '${safeBase}'`,
    `$AgentToken = '${safeToken}'`,
    '$InstallDir = "$env:ProgramData\\KIBERoneAgent"',
    '$ScriptPath = "$InstallDir\\kiberone_agent.ps1"',
    '',
    'if ($PSCommandPath -and ($PSCommandPath -ne $ScriptPath)) {',
    '  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null',
    '  Copy-Item -Path $PSCommandPath -Destination $ScriptPath -Force',
    '  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$ScriptPath`""',
    '  $trigger1 = New-ScheduledTaskTrigger -AtLogOn',
    '  $trigger2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)',
    '  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable',
    '  Register-ScheduledTask -TaskName "KIBERoneLaptopAgent" -Action $action -Trigger @($trigger1, $trigger2) -Settings $settings -Force | Out-Null',
    '  Write-Host "Агент KIBERone установлен! Он будет автоматически отправлять сводки и принимать безопасные команды." -ForegroundColor Green',
    ...rustdeskInstallBlock,
    '}',
    '',
    '$ErrorActionPreference = "SilentlyContinue"',
    '$hostName = $env:COMPUTERNAME',
    '',
    '# Поиск ID бесплатного клиента RustDesk (если установлен)',
    '$rustdeskId = ""',
    '$rdPaths = @("$env:APPDATA\\RustDesk\\config\\RustDesk.toml", "C:\\Windows\\ServiceProfiles\\LocalService\\AppData\\Roaming\\RustDesk\\config\\RustDesk.toml")',
    'foreach ($p in $rdPaths) {',
    '  if (Test-Path $p) {',
    `    $m = Select-String -Path $p -Pattern "^id\\s*=\\s*'?([0-9]+)'?" | Select-Object -First 1`,
    '    if ($m) { $rustdeskId = $m.Matches[0].Groups[1].Value; break }',
    '  }',
    '}',
    'if (-not $rustdeskId -and (Test-Path "$env:ProgramFiles\\RustDesk\\rustdesk.exe")) {',
    '  $cliId = (& "$env:ProgramFiles\\RustDesk\\rustdesk.exe" --get-id 2>$null | Out-String).Trim()',
    '  if ($cliId -match "^[0-9]{6,15}$") { $rustdeskId = $cliId }',
    '}',
    '',
    'function Invoke-SafeCommand([string]$cmdType, [string]$cmdId) {',
    '  $status = "done"',
    '  $msg = ""',
    '  switch ($cmdType) {',
    '    "clean_temp" {',
    '      Remove-Item "$env:TEMP\\*" -Recurse -Force -ErrorAction SilentlyContinue',
    '      Remove-Item "C:\\Windows\\Temp\\*" -Recurse -Force -ErrorAction SilentlyContinue',
    '      Clear-RecycleBin -Force -ErrorAction SilentlyContinue',
    `      $free = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 1)`,
    '      $msg = "TEMP и корзина очищены. Свободно на диске C: $free ГБ."',
    '    }',
    '    "reset_network" {',
    '      ipconfig /flushdns | Out-Null',
    '      $msg = "Кэш DNS сброшен. Сеть обновлена."',
    '    }',
    '    "defender_quick_scan" {',
    '      Update-MpSignature -ErrorAction SilentlyContinue',
    '      Start-MpScan -ScanType QuickScan',
    '      $msg = "Быстрая проверка Windows Defender завершена."',
    '    }',
    '    "check_system_files" {',
    '      $res = sfc /scannow | Select-Object -Last 3 | Out-String',
    '      $joined = "Проверка файлов Windows: " + $res.Trim()',
    '      $msg = $joined.Substring(0, [Math]::Min(500, $joined.Length))',
    '    }',
    '    "trim_startup" {',
    '      $targets = @("Steam","EpicGamesLauncher","Roblox","Discord","uTorrent","BitTorrent","Zona")',
    '      $removed = 0',
    '      $hkcu = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"',
    '      $props = (Get-ItemProperty $hkcu -ErrorAction SilentlyContinue).PSObject.Properties',
    '      foreach ($pr in $props) {',
    '        foreach ($t in $targets) {',
    '          if ($pr.Name -like "*$t*" -or "$($pr.Value)" -like "*$t*") {',
    '            Remove-ItemProperty -Path $hkcu -Name $pr.Name -ErrorAction SilentlyContinue',
    '            $removed++',
    '          }',
    '        }',
    '      }',
    '      $msg = "Из автозагрузки убрано лишних игровых/торрент записей: $removed."',
    '    }',
    '    "identify_screen" {',
    '      Add-Type -AssemblyName System.Windows.Forms',
    '      [console]::Beep(880, 350)',
    '      $f = New-Object System.Windows.Forms.Form',
    '      $f.Text = "KIBERone"; $f.WindowState = "Maximized"; $f.TopMost = $true; $f.BackColor = [System.Drawing.Color]::FromArgb(37, 99, 235)',
    '      $l = New-Object System.Windows.Forms.Label',
    '      $l.Text = "ЭТОТ НОУТБУК:`n$hostName"; $l.Dock = "Fill"; $l.TextAlign = "MiddleCenter"; $l.ForeColor = "White"',
    '      $l.Font = New-Object System.Drawing.Font("Segoe UI", 48, [System.Drawing.FontStyle]::Bold)',
    '      $f.Controls.Add($l)',
    '      $timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 8000',
    '      $timer.Add_Tick({ $f.Close() }); $timer.Start()',
    '      $f.ShowDialog() | Out-Null',
    '      $msg = "Показан номер $hostName на экране (8 сек)."',
    '    }',
    '    "reboot_graceful" {',
    '      shutdown /r /t 20 /c "KIBERone: плановая перезагрузка для обслуживания"',
    '      $msg = "Запланирована перезагрузка через 20 секунд."',
    '    }',
    '    "collect_report_now" {',
    '      $msg = "Свежий отчёт собран и отправлен на сервер."',
    '    }',
    '    default {',
    '      $status = "error"; $msg = "Команда не входит в белый список: $cmdType"',
    '    }',
    '  }',
    '  $body = @{ token = $AgentToken; commandId = $cmdId; hostname = $hostName; status = $status; resultMessage = $msg } | ConvertTo-Json -Compress',
    '  Invoke-RestMethod -Uri "$ServerUrl/api/agent/command-result" -Method Post -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) | Out-Null',
    '}',
    '',
    '# Сбор краткого отчёта',
    '$os = Get-CimInstance Win32_OperatingSystem',
    '$cs = Get-CimInstance Win32_ComputerSystem',
    '$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1',
    '$gpu = (Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join "; "',
    `$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"`,
    '$phys = Get-PhysicalDisk | Select-Object FriendlyName, MediaType, HealthStatus',
    '$battery = Get-CimInstance Win32_Battery | Select-Object -First 1',
    '$mp = Get-MpComputerStatus',
    '$startup = Get-CimInstance Win32_StartupCommand | Select-Object -First 25 | ForEach-Object { "$($_.Name) | $($_.Command)" }',
    '$uninst = Get-ItemProperty "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*" -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object -ExpandProperty DisplayName -Unique | Sort-Object | Select-Object -First 100',
    `$errors = Get-WinEvent -FilterHashtable @{LogName="System"; Level=1,2; StartTime=(Get-Date).AddDays(-7)} -MaxEvents 10 | ForEach-Object { "$($_.TimeCreated.ToString('yyyy-MM-dd HH:mm')) [$($_.ProviderName)] $(($_.Message -split [char]10)[0])" }`,
    '$powerOnline = if ($battery) { $battery.BatteryStatus -eq 2 } else { $true }',
    '$diskTotalGb = if ($disk) { [math]::Round($disk.Size / 1GB, 1) } else { 0 }',
    '$diskFreeGb = if ($disk) { [math]::Round($disk.FreeSpace / 1GB, 1) } else { 0 }',
    '$ramGb = if ($cs) { [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) } else { 0 }',
    '$smartWarn = ($phys | Where-Object { $_.HealthStatus -and $_.HealthStatus -ne "Healthy" }).Count -gt 0',
    '',
    '$batHtml = ""',
    '$tmpBat = "$env:TEMP\\kiberone_bat.html"',
    'powercfg /batteryreport /output "$tmpBat" | Out-Null',
    'if (Test-Path $tmpBat) { $batHtml = [System.IO.File]::ReadAllText($tmpBat); Remove-Item $tmpBat -Force }',
    '',
    '$reportLines = @(',
    '  "=== KIBERONE DIAGNOSTIC REPORT ===",',
    `  "GENERATED_AT: $((Get-Date).ToString('o'))",`,
    '  "COMPUTERNAME: $hostName",',
    '  "MODEL: $($cs.Manufacturer) $($cs.Model)",',
    '  "OS: $($os.Caption) ($($os.Version))",',
    '  "CPU: $($cpu.Name)",',
    '  "GPU: $gpu",',
    '  "RAM_GB: $ramGb",',
    '  "DISK_TOTAL_GB: $diskTotalGb",',
    '  "DISK_FREE_GB: $diskFreeGb",',
    '  "SMART_WARNING: $smartWarn",',
    '  "POWER_ONLINE: $powerOnline",',
    `  "DEFENDER_ENABLED: $(if ($mp) { $mp.RealTimeProtectionEnabled } else { 'Unknown' })",`,
    '  "CRITICAL_ERRORS_COUNT: $(($errors | Measure-Object).Count)",',
    '  "=== STARTUP ==="',
    ') + $startup + @("=== INSTALLED SOFTWARE ===") + $uninst + @("=== RECENT CRITICAL ERRORS (7D) ===") + $errors',
    '$reportText = $reportLines -join "`n"',
    '',
    '# Простая фиксация активных программ (5 мин слот за запуск, без скриншотов и клавиатуры)',
    '$today = (Get-Date).ToString("yyyy-MM-dd")',
    '$activity = @()',
    '$procs = Get-Process | Where-Object { $_.MainWindowTitle -and $_.ProcessName -notmatch "^(explorer|ApplicationFrameHost|SystemSettings)$" } | Select-Object -First 3 -ExpandProperty ProcessName -Unique',
    'foreach ($pn in $procs) {',
    '  $cat = if ($pn -match "Code|Scratch|RobloxStudio|Blender|Unity|Figma|pycharm|Minecraft") { "study" } elseif ($pn -match "chrome|msedge|firefox|opera|yandex") { "browser" } elseif ($pn -match "Steam|Epic|CS2|Dota|Fortnite|Valorant|tlauncher") { "game" } else { "system" }',
    '  $activity += @{ appName = $pn; category = $cat; minutes = 5; date = $today }',
    '}',
    '',
    '$payload = @{',
    '  token = $AgentToken',
    '  hostname = $hostName',
    '  rustdeskId = $rustdeskId',
    '  powerOnline = [bool]$powerOnline',
    '  ssdFreeGb = $diskFreeGb',
    '  reportText = $reportText',
    '  batteryHtml = $batHtml',
    '  activity = $activity',
    '} | ConvertTo-Json -Depth 5 -Compress',
    '',
    '$resp = Invoke-RestMethod -Uri "$ServerUrl/api/agent/report" -Method Post -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($payload))',
    'if ($resp -and $resp.commands) {',
    '  foreach ($c in $resp.commands) {',
    '    Invoke-SafeCommand -cmdType $c.commandType -cmdId $c.commandId',
    '  }',
    '}',
  ];
  return '\uFEFF' + lines.join('\r\n');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Server-side AI report analysis using @google/genai Interactions API (gemini-helium)
  app.post('/api/ai/analyze-report', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: 'Ключ Gemini API не настроен в окружении сервера (Settings > Secrets). Точные правила диагностики продолжают работать.',
        });
      }

      const { laptop, rawSnippet, whitelistApps } = req.body ?? {};
      if (!laptop || typeof laptop !== 'object') {
        return res.status(400).json({ error: 'Не переданы данные диагностики ноутбука.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const systemInstruction = [
        'Ты — опытный системный администратор и заботливый тех-помощник детской школы программирования KIBERone.',
        'Отвечай строго на русском языке.',
        'Нужно подготовить две сводки по ноутбуку:',
        '1) summaryShort — 1-2 предельно понятных предложения для человека БЕЗ технических знаний (можно ли вести урок, нужна ли розетка, что мешает).',
        '2) summaryMaster — профессиональная техническая сводка для мастера по ремонту (железо, SMART, износ АКБ, ошибки, автозагрузка, риски).',
        'ВАЖНО: Программы из списка рабочих инструментов (например FlClashX, Koala-Clash) НЕ являются угрозой — это рабочий VPN для учебных ИИ-сервисов.',
        'Укажи практичные шаги для координатора, для мастера, совет по апгрейду (ОЗУ/SSD/батарея — реально ли улучшить) и заметки по безопасности/играм.',
      ].join('\n');

      const prompt = JSON.stringify({
        metrics: {
          code: laptop.code,
          hostname: laptop.hostname,
          model: laptop.model,
          os: laptop.os,
          cpu: laptop.cpu,
          gpu: laptop.gpu,
          ramGb: laptop.ramGb,
          diskTotalGb: laptop.diskTotalGb,
          ssdFreeGb: laptop.ssdFreeGb,
          batteryWearPct: laptop.batteryWearPct,
          batteryCycles: laptop.batteryCycles,
          powerOnline: laptop.powerOnline,
          defenderStatus: laptop.defenderStatus,
          unsecuredAccount: laptop.unsecuredAccount,
          smartWarning: laptop.smartWarning,
          criticalErrorsCount: laptop.criticalErrorsCount,
          installedGames: Array.isArray(laptop.installedGames) ? laptop.installedGames.slice(0, 20) : [],
          startupItems: Array.isArray(laptop.startupItems) ? laptop.startupItems.slice(0, 25) : [],
          flags: Array.isArray(laptop.flags) ? laptop.flags.slice(0, 15) : [],
          whitelistApps: Array.isArray(whitelistApps) ? whitelistApps.slice(0, 15) : ['FlClashX', 'Koala-Clash'],
        },
        rawExcerpt: sanitizeStr(rawSnippet, 5000),
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summaryShort: { type: 'string' },
              summaryMaster: { type: 'string' },
              actionsForCoord: { type: 'array', items: { type: 'string' } },
              actionsForMaster: { type: 'array', items: { type: 'string' } },
              upgradeAdvice: { type: 'string' },
              riskNotes: { type: 'array', items: { type: 'string' } },
            },
            required: ['summaryShort', 'summaryMaster', 'actionsForCoord', 'actionsForMaster', 'upgradeAdvice'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'ИИ вернул пустой ответ. Попробуйте повторить анализ чуть позже.' });
      }
      const parsed = JSON.parse(rawText);
      res.json({ analysis: parsed });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error('AI analysis error:', msg);
      res.status(500).json({ error: `Ошибка ИИ-анализа: ${msg.slice(0, 260)}` });
    }
  });

  // Download configured PowerShell scripts (UTF-8 BOM for Russian Windows)
  app.get('/api/agent/script', (req, res) => {
    const type = req.query.type === 'diag' ? 'diag' : 'agent';
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
    const proto = req.headers['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
    const baseUrl = process.env.APP_URL || `${proto}://${host}`;

    if (type === 'diag') {
      const content = buildDiagnosticPs1();
      res.setHeader('Content-Type', 'application/octet-stream; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="KIBERone-Diagnostic.ps1"');
      return res.send(content);
    }

    if (!isValidToken(token)) {
      return res.status(400).json({ error: 'Некорректный токен агента.' });
    }

    const installRustdesk = req.query.rustdesk === '1';
    const content = buildAgentPs1(baseUrl, token, installRustdesk);
    res.setHeader('Content-Type', 'application/octet-stream; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="KIBERone-Agent.ps1"');
    res.send(content);
  });

  // Agent uploads a snapshot report and receives pending safe commands
  app.post('/api/agent/report', (req, res) => {
    const { token, hostname, rustdeskId, powerOnline, ssdFreeGb, reportText, batteryHtml, activity } = req.body ?? {};
    if (!isValidToken(token)) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    const cleanHost = sanitizeStr(hostname, 80);
    if (!cleanHost) {
      return res.status(400).json({ error: 'hostname required' });
    }

    const nowIso = new Date().toISOString();
    const list = getOrCreateArray(pendingReports, token);
    list.unshift({
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      token,
      hostname: cleanHost,
      rustdeskId: sanitizeStr(rustdeskId, 40),
      powerOnline: Boolean(powerOnline),
      reportText: sanitizeStr(reportText, 25000),
      batteryHtml: sanitizeStr(batteryHtml, 80000),
      activity: Array.isArray(activity)
        ? activity.slice(0, 20).map((a) => ({
            appName: sanitizeStr(a?.appName, 100),
            category: ['study', 'browser', 'game', 'system'].includes(a?.category) ? a.category : 'system',
            minutes: Math.max(0, Math.min(1440, Number(a?.minutes) || 0)),
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(a?.date || '')) ? String(a.date) : nowIso.slice(0, 10),
          }))
        : [],
      receivedAtIso: nowIso,
    });
    if (list.length > 50) list.length = 50;

    let hbMap = heartbeats.get(token);
    if (!hbMap) {
      hbMap = new Map();
      heartbeats.set(token, hbMap);
    }
    hbMap.set(cleanHost.toUpperCase(), {
      token,
      hostname: cleanHost,
      rustdeskId: sanitizeStr(rustdeskId, 40),
      powerOnline: Boolean(powerOnline),
      ssdFreeGb: typeof ssdFreeGb === 'number' && Number.isFinite(ssdFreeGb) ? ssdFreeGb : null,
      lastSeenAtIso: nowIso,
    });

    const q = commandQueues.get(token) || [];
    const due = q.filter((c) => c.status === 'queued' && c.hostname.toUpperCase() === cleanHost.toUpperCase());
    due.forEach((c) => {
      c.status = 'sent';
    });

    res.json({ ok: true, commands: due.map((c) => ({ commandId: c.commandId, commandType: c.commandType })) });
  });

  app.post('/api/agent/heartbeat', (req, res) => {
    const { token, hostname, rustdeskId, powerOnline, ssdFreeGb } = req.body ?? {};
    if (!isValidToken(token)) return res.status(401).json({ error: 'Invalid token' });
    const cleanHost = sanitizeStr(hostname, 80);
    if (!cleanHost) return res.status(400).json({ error: 'hostname required' });

    const nowIso = new Date().toISOString();
    let hbMap = heartbeats.get(token);
    if (!hbMap) {
      hbMap = new Map();
      heartbeats.set(token, hbMap);
    }
    hbMap.set(cleanHost.toUpperCase(), {
      token,
      hostname: cleanHost,
      rustdeskId: sanitizeStr(rustdeskId, 40),
      powerOnline: Boolean(powerOnline),
      ssdFreeGb: typeof ssdFreeGb === 'number' && Number.isFinite(ssdFreeGb) ? ssdFreeGb : null,
      lastSeenAtIso: nowIso,
    });

    const q = commandQueues.get(token) || [];
    const due = q.filter((c) => c.status === 'queued' && c.hostname.toUpperCase() === cleanHost.toUpperCase());
    due.forEach((c) => {
      c.status = 'sent';
    });
    res.json({ ok: true, commands: due.map((c) => ({ commandId: c.commandId, commandType: c.commandType })) });
  });

  app.post('/api/agent/command-result', (req, res) => {
    const { token, commandId, hostname, status, resultMessage } = req.body ?? {};
    if (!isValidToken(token)) return res.status(401).json({ error: 'Invalid token' });
    const cleanId = sanitizeStr(commandId, 128);
    if (!cleanId) return res.status(400).json({ error: 'commandId required' });

    const q = commandQueues.get(token);
    if (q) {
      const idx = q.findIndex((item) => item.commandId === cleanId);
      if (idx >= 0) q.splice(idx, 1);
    }

    const resArr = getOrCreateArray(commandResults, token);
    resArr.unshift({
      commandId: cleanId,
      token,
      hostname: sanitizeStr(hostname, 80),
      status: status === 'error' ? 'error' : 'done',
      resultMessage: sanitizeStr(resultMessage, 950),
      finishedAtIso: new Date().toISOString(),
    });
    if (resArr.length > 60) resArr.length = 60;

    res.json({ ok: true });
  });

  // Coordinator browser queues a whitelisted safe command
  app.post('/api/agent/queue-command', (req, res) => {
    const { token, commandId, hostname, laptopCode, commandType } = req.body ?? {};
    if (!isValidToken(token)) return res.status(400).json({ error: 'Некорректный токен агента.' });
    if (typeof commandType !== 'string' || !ALLOWED_COMMANDS.has(commandType)) {
      return res.status(400).json({ error: 'Команда не входит в белый список безопасных действий.' });
    }
    const cleanHost = sanitizeStr(hostname, 80);
    const cleanId = sanitizeStr(commandId, 128);
    if (!cleanHost || !cleanId) {
      return res.status(400).json({ error: 'Укажите hostname и ID команды.' });
    }

    const q = getOrCreateArray(commandQueues, token);
    q.push({
      commandId: cleanId,
      token,
      hostname: cleanHost,
      laptopCode: sanitizeStr(laptopCode, 24),
      commandType,
      status: 'queued',
      createdAtIso: new Date().toISOString(),
    });
    if (q.length > 100) q.shift();
    res.json({ ok: true });
  });

  // Coordinator browser pulls pending incoming reports, heartbeats, and command results
  app.get('/api/agent/pending', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    if (!isValidToken(token)) return res.status(400).json({ error: 'Некорректный токен.' });

    const reports = pendingReports.get(token) || [];
    const results = commandResults.get(token) || [];
    const hbMap = heartbeats.get(token);
    const hbList = hbMap ? Array.from(hbMap.values()) : [];

    res.json({
      reports: reports.slice(0, 20),
      heartbeats: hbList,
      commandResults: results.slice(0, 30),
      queuedCommands: (commandQueues.get(token) || []).slice(0, 30),
    });
  });

  app.post('/api/agent/ack-report', (req, res) => {
    const { token, reportId } = req.body ?? {};
    if (!isValidToken(token)) return res.status(400).json({ error: 'Invalid token' });
    const list = pendingReports.get(token);
    if (list && typeof reportId === 'string') {
      const idx = list.findIndex((r) => r.id === reportId);
      if (idx >= 0) list.splice(idx, 1);
    }
    res.json({ ok: true });
  });

  app.post('/api/agent/ack-result', (req, res) => {
    const { token, commandId } = req.body ?? {};
    if (!isValidToken(token)) return res.status(400).json({ error: 'Invalid token' });
    const list = commandResults.get(token);
    if (list && typeof commandId === 'string') {
      const idx = list.findIndex((r) => r.commandId === commandId);
      if (idx >= 0) list.splice(idx, 1);
    }
    res.json({ ok: true });
  });

  // Frontend middleware / static serving
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KIBERone diagnostics server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
