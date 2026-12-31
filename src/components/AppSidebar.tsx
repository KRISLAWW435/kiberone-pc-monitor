import { FolderOpen, Laptop, RefreshCw, Upload, X } from 'lucide-react';
import { HoverTooltip } from './HoverTooltip';
import type { NavSection } from '../lib/syncHelpers';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: typeof Laptop;
  badge?: number;
  hint: string;
}

interface AppSidebarProps {
  navItems: NavItemConfig[];
  section: NavSection;
  mobileMenuOpen: boolean;
  onCloseMobileMenu: () => void;
  onSelectSection: (id: NavSection) => void;
  showMigrationButton: boolean;
  migrationTotal: number;
  onOpenMigrate: () => void;
  connectedFolderName: string;
  folderPermissionNeeded: boolean;
  lastSyncAtIso: string;
  syncingAgent: boolean;
  isSignedIn: boolean;
  canConnectFolder?: boolean;
  onSyncFolder: () => void;
  onConnectFolder: () => void;
}

export function AppSidebar({
  navItems,
  section,
  mobileMenuOpen,
  onCloseMobileMenu,
  onSelectSection,
  showMigrationButton,
  migrationTotal,
  onOpenMigrate,
  connectedFolderName,
  folderPermissionNeeded,
  lastSyncAtIso,
  syncingAgent,
  isSignedIn,
  canConnectFolder = true,
  onSyncFolder,
  onConnectFolder,
}: AppSidebarProps) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen w-60 bg-white border-r border-[#E5E7EB] flex-col shrink-0 no-print">
        <div className="h-16 px-5 border-b border-[#E5E7EB] flex items-center gap-2.5 shrink-0">
          <img
            src="./favicon.svg?v=2"
            alt="KIBERone"
            className="w-8 h-8 rounded-lg shrink-0 select-none"
            draggable={false}
          />
          <span className="font-semibold text-[15px] text-[#111827] tracking-tight whitespace-nowrap shrink-0">
            KIBERone
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <HoverTooltip
                key={item.id}
                title={item.label}
                description={item.hint}
                placement="right"
                className="block w-full"
              >
                <button
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                    active ? 'bg-blue-50 text-[#2563EB]' : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="font-mono text-xs text-[#2563EB] font-semibold tabular-nums">{item.badge}</span>
                  ) : null}
                </button>
              </HoverTooltip>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5E7EB] space-y-2.5 shrink-0">
          {showMigrationButton && migrationTotal > 0 && (
            <button
              type="button"
              onClick={onOpenMigrate}
              className="w-full px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Перенести данные ({migrationTotal})</span>
            </button>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#111827] truncate">
              {connectedFolderName ? `Папка: ${connectedFolderName}` : 'Локальная база'}
            </div>
            <div className="text-[11px] text-[#64748B] truncate">
              {connectedFolderName && folderPermissionNeeded
                ? 'Нажмите ниже для доступа'
                : connectedFolderName && lastSyncAtIso
                  ? `Обновлено ${new Date(lastSyncAtIso).toLocaleTimeString('ru-RU')}`
                  : connectedFolderName
                    ? 'Папка подключена'
                    : canConnectFolder
                      ? 'Google Диск не подключён'
                      : isSignedIn
                        ? 'Облачный режим (Chrome/Edge для папки)'
                        : 'Папка доступна в Chrome/Edge'}
            </div>
          </div>
          {(connectedFolderName || canConnectFolder) && (
            <HoverTooltip
              title={connectedFolderName ? 'Синхронизация с общей папкой' : 'Подключение папки'}
              description={
                connectedFolderName
                  ? 'Проверяет папку KIBERone_Sync прямо сейчас. Обычно сайт сам обновляет её каждые 45 секунд.'
                  : 'Укажите папку Google Диска или Яндекс.Диска, чтобы отчёты и активность приходили автоматически.'
              }
              placement="right"
              className="block w-full"
            >
              <button
                type="button"
                onClick={connectedFolderName ? onSyncFolder : onConnectFolder}
                disabled={syncingAgent}
                className={`w-full px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-2 transition-colors disabled:opacity-60 ${
                  connectedFolderName && folderPermissionNeeded
                    ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                    : 'text-[#111827] bg-[#F3F4F6] hover:bg-[#E5E7EB]'
                }`}
              >
                {connectedFolderName ? (
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingAgent ? 'animate-spin' : ''}`} />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {connectedFolderName
                    ? folderPermissionNeeded
                      ? 'Подтвердить доступ'
                      : 'Синхронизировать'
                    : 'Подключить папку'}
                </span>
              </button>
            </HoverTooltip>
          )}
        </div>
      </aside>

      {/* Mobile Hamburger Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 no-print">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobileMenu}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-2xl border-r border-[#E5E7EB] flex flex-col">
            <div className="h-16 px-5 border-b border-[#E5E7EB] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <img
                  src="./favicon.svg?v=2"
                  alt="KIBERone"
                  className="w-8 h-8 rounded-lg shrink-0 select-none"
                  draggable={false}
                />
                <span className="font-semibold text-[15px] text-[#111827] tracking-tight">
                  KIBERone
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobileMenu}
                aria-label="Закрыть меню"
                className="p-2 -mr-2 rounded-xl text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      onCloseMobileMenu();
                    }}
                    className={`w-full px-3 py-3 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                      active ? 'bg-blue-50 text-[#2563EB]' : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
                    }`}
                  >
                    <span className="flex items-center gap-3 whitespace-nowrap">
                      <Icon className="w-4 h-4 shrink-0" />
                      {item.label}
                    </span>
                    {item.badge ? (
                      <span className="font-mono text-xs text-[#2563EB] font-semibold tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-[#E5E7EB] space-y-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))] shrink-0">
              {showMigrationButton && migrationTotal > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobileMenu();
                    onOpenMigrate();
                  }}
                  className="w-full px-3 py-2 text-xs font-medium rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Перенести данные ({migrationTotal})</span>
                </button>
              )}
              <div className="text-[11px] text-[#64748B] truncate">
                {connectedFolderName
                  ? `Папка: ${connectedFolderName}`
                  : isSignedIn
                    ? 'Синхронизация через аккаунт'
                    : 'Войдите для доступа к данным'}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
