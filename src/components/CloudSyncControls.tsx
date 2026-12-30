import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LocalDataSummary } from '../lib/firestoreSync';

function GoogleMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

interface AccountHeaderMenuProps {
  authReady: boolean;
  user: User | null;
  cloudStatus: 'offline' | 'connecting' | 'synced' | 'error';
  localSummary: LocalDataSummary;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenMigrate: () => void;
}

export function AccountHeaderMenu({
  authReady,
  user,
  cloudStatus,
  localSummary,
  onSignIn,
  onSignOut,
  onOpenMigrate,
}: AccountHeaderMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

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
    setMenuOpen(false);
    try {
      await onSignOut();
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <button
        type="button"
        onClick={handleSignIn}
        disabled={!authReady || busy}
        className="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[#111827] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
      >
        <GoogleMark className="w-4 h-4 shrink-0" />
        <span>{busy ? 'Вход…' : 'Войти'}</span>
      </button>
    );
  }

  const displayName = user.displayName?.trim() || user.email?.split('@')[0] || 'Аккаунт';
  const initial = displayName.charAt(0).toUpperCase();
  const statusDotClass =
    cloudStatus === 'error'
      ? 'bg-[#DC2626]'
      : cloudStatus === 'connecting'
        ? 'bg-[#D97706]'
        : 'bg-[#16A34A]';
  const statusLabel =
    cloudStatus === 'error'
      ? 'Нет связи'
      : cloudStatus === 'connecting'
        ? 'Подключение…'
        : 'Синхронизировано';

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[#111827] transition-colors whitespace-nowrap"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title={user.email || displayName}
      >
        <span className="relative w-7 h-7 rounded-full bg-blue-50 text-[#2563EB] flex items-center justify-center text-xs font-semibold shrink-0 overflow-hidden">
          {user.photoURL && !avatarFailed ? (
            <img
              src={user.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            initial
          )}
          <span
            className={`absolute bottom-0 right-0 w-2 h-2 rounded-full ring-2 ring-white ${statusDotClass}`}
            aria-hidden="true"
          />
        </span>
        <span className="hidden sm:inline text-xs font-medium max-w-[130px] truncate">{displayName}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-[#64748B] transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-64 bg-white border border-[#E5E7EB] rounded-2xl shadow-lg p-2 z-50 space-y-1"
        >
          <div className="px-3 py-2 border-b border-[#F1F5F9]">
            <div className="text-xs font-semibold text-[#111827] truncate">{displayName}</div>
            {user.email && <div className="text-[11px] text-[#64748B] truncate mt-0.5">{user.email}</div>}
            <div className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] mt-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
              {statusLabel}
            </div>
          </div>

          {localSummary.total > 0 && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenMigrate();
              }}
              className="w-full px-3 py-2 text-xs font-medium rounded-xl text-[#1D4ED8] hover:bg-blue-50 flex items-center gap-2 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Перенести данные ({localSummary.total})</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={handleSignOut}
            disabled={busy}
            className="w-full px-3 py-2 text-xs font-medium rounded-xl text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827] flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            Выйти из аккаунта
          </button>
        </div>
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
              <h2 className="text-base font-semibold text-[#111827]">Перенос данных в аккаунт</h2>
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
          В этом браузере найдены сохранённые записи. Перед переносом проверяется, что уже есть в аккаунте, чтобы ничего не перезаписать случайно. Фотографии ноутбуков и оформление лаунчера остаются в браузере и папке <span className="font-mono">KIBERone_Sync</span>.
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
                Записи, которые уже сохранены в аккаунте, не изменятся.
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
              <strong className="text-[#111827] block">Обновить совпадающие записи</strong>
              <span className="text-[#64748B]">
                Локальные значения заменят совпадающие записи в аккаунте.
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
            {migrating ? 'Перенос…' : 'Перенести'}
          </button>
        </div>
      </div>
    </div>
  );
}
