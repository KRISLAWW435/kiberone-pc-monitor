import { useState } from 'react';
import { Cloud, CloudOff, LogIn, LogOut, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LocalDataSummary } from '../lib/firestoreSync';

interface CloudAuthSidebarProps {
  authReady: boolean;
  user: User | null;
  cloudStatus: 'offline' | 'connecting' | 'synced' | 'error';
  cloudError: string;
  localSummary: LocalDataSummary;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenMigrate: () => void;
}

export function CloudAuthSidebar({
  authReady,
  user,
  cloudStatus,
  cloudError,
  localSummary,
  onSignIn,
  onSignOut,
  onOpenMigrate,
}: CloudAuthSidebarProps) {
  const [busy, setBusy] = useState(false);

  const handleSignIn = async () => {
    setBusy(true);
    try {
      await onSignIn();
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await onSignOut();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 pb-2.5 border-b border-[#F1F5F9]">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
            user
              ? cloudStatus === 'error'
                ? 'bg-red-50 text-red-600'
                : 'bg-blue-50 text-[#2563EB]'
              : 'bg-[#F3F4F6] text-[#64748B]'
          }`}
        >
          {user ? (
            cloudStatus === 'connecting' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : cloudStatus === 'error' ? (
              <CloudOff className="w-3.5 h-3.5" />
            ) : (
              <Cloud className="w-3.5 h-3.5" />
            )
          ) : (
            <CloudOff className="w-3.5 h-3.5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-[#111827] truncate">
            {!authReady ? 'Проверка входа...' : user ? user.displayName || user.email || 'Google' : 'Облако Firestore'}
          </div>
          <div className="text-[11px] text-[#64748B] truncate">
            {!authReady
              ? 'Ожидание Auth'
              : user
                ? cloudStatus === 'error'
                  ? cloudError || 'Ошибка синхронизации'
                  : cloudStatus === 'connecting'
                    ? 'Подключение...'
                    : user.email || 'Синхронизация активна'
                : 'Локальный режим'}
          </div>
        </div>
      </div>

      {user ? (
        <div className="space-y-1.5">
          {localSummary.total > 0 && (
            <button
              type="button"
              onClick={onOpenMigrate}
              className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Перенести в облако ({localSummary.total})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            disabled={busy}
            className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#475569] bg-[#F3F4F6] hover:bg-[#E5E7EB] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            Выйти
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleSignIn}
          disabled={!authReady || busy}
          className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#111827] hover:bg-[#1E293B] text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
        >
          <LogIn className="w-3.5 h-3.5 shrink-0" />
          {busy ? 'Вход...' : 'Войти через Google'}
        </button>
      )}
    </div>
  );
}

interface CloudMigrationModalProps {
  localSummary: LocalDataSummary;
  userEmail: string;
  migrating: boolean;
  onConfirm: (overwriteExisting: boolean) => Promise<void>;
  onClose: () => void;
}

export function CloudMigrationModal({
  localSummary,
  userEmail,
  migrating,
  onConfirm,
  onClose,
}: CloudMigrationModalProps) {
  const [overwriteExisting, setOverwriteExisting] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 no-print">
      <div className="bg-white border border-[#E5E7EB] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#111827]">Перенос данных в Firestore</h2>
              <p className="text-xs text-[#64748B] truncate max-w-[260px]">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={migrating}
            className="p-1 text-[#64748B] hover:text-[#111827] rounded-lg"
            aria-label="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#475569] leading-relaxed">
          В браузере (localStorage) найдены данные. Перед записью проверяются уже существующие документы в облаке, чтобы ничего не перезаписать случайно. Фотографии ноутбуков и локальный шаблон лаунчера остаются в браузере и папке <span className="font-mono">KIBERone_Sync</span>.
        </p>

        <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl p-3">
          <div className="text-[#64748B]">Локации</div>
          <div className="text-right font-mono font-semibold text-[#111827] tabular-nums">
            {localSummary.locations}
          </div>
          <div className="text-[#64748B]">Ноутбуки</div>
          <div className="text-right font-mono font-semibold text-[#111827] tabular-nums">
            {localSummary.laptops}
          </div>
          <div className="text-[#64748B]">Снимки отчётов</div>
          <div className="text-right font-mono font-semibold text-[#111827] tabular-nums">
            {localSummary.reports}
          </div>
          <div className="text-[#64748B]">Команды агенту</div>
          <div className="text-right font-mono font-semibold text-[#111827] tabular-nums">
            {localSummary.commands}
          </div>
          <div className="text-[#64748B]">Журнал активности</div>
          <div className="text-right font-mono font-semibold text-[#111827] tabular-nums">
            {localSummary.activityLogs}
          </div>
          <div className="text-[#64748B]">Настройки школы</div>
          <div className="text-right font-mono font-semibold text-[#111827]">
            {localSummary.hasSettings ? 'Да' : 'Нет'}
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-[#E5E7EB] cursor-pointer hover:bg-[#F8FAFC]">
            <input
              type="radio"
              name="migrationMode"
              checked={!overwriteExisting}
              onChange={() => setOverwriteExisting(false)}
              className="mt-0.5 accent-[#2563EB]"
            />
            <span>
              <strong className="text-[#111827] block">Добавить только отсутствующие (рекомендуется)</strong>
              <span className="text-[#64748B]">
                Существующие записи в Firestore не будут изменены.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-[#E5E7EB] cursor-pointer hover:bg-[#F8FAFC]">
            <input
              type="radio"
              name="migrationMode"
              checked={overwriteExisting}
              onChange={() => setOverwriteExisting(true)}
              className="mt-0.5 accent-[#2563EB]"
            />
            <span>
              <strong className="text-[#111827] block">Обновить совпадающие по ID</strong>
              <span className="text-[#64748B]">
                Локальные значения обновят записи с тем же ID в облаке.
              </span>
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F1F5F9]">
          <button
            type="button"
            onClick={onClose}
            disabled={migrating}
            className="px-3.5 py-2 text-xs font-medium text-[#475569] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={migrating}
            onClick={() => onConfirm(overwriteExisting)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl transition-colors disabled:opacity-60"
          >
            {migrating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {migrating ? 'Перенос...' : 'Перенести в Firestore'}
          </button>
        </div>
      </div>
    </div>
  );
}
