import { MonitorCheck, ShieldCheck, Wrench } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => void;
  loading: boolean;
  error: string;
}

export function AuthGate({ onSignIn, loading, error }: AuthGateProps) {
  return (
    <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white border border-[#E5E7EB] rounded-2xl p-8 md:p-10">
        <div className="mb-8">
          <div className="inline-flex items-center gap-2.5 text-[#111827] font-semibold text-lg mb-5">
            <span className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center">
              <MonitorCheck className="w-5 h-5" />
            </span>
            <span>KIBERone</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#111827] mb-3">
            Учёт и диагностика ноутбуков
          </h1>
          <p className="text-[15px] leading-relaxed text-[#64748B]">
            Единая панель для локаций <span className="text-[#111827] font-medium">Победа</span> и{' '}
            <span className="text-[#111827] font-medium">Монгора</span>: разбор PowerShell-отчётов,
            светофор готовности к урокам, проверка программ, удалённый агент и безопасные команды обслуживания.
          </p>
        </div>

        <div className="space-y-3 py-5 border-y border-[#E5E7EB] mb-7 text-sm text-[#475569]">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
            <span>Бесплатное облачное хранение базы — доступно из дома и с любого класса</span>
          </div>
          <div className="flex items-start gap-3">
            <Wrench className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <span>Понятный вывод для координатора и подробная тех-сводка для мастера</span>
          </div>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={onSignIn}
          disabled={loading}
          className="w-full py-3 px-5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-medium text-sm rounded-xl transition-colors flex items-center justify-center gap-2.5"
        >
          {loading ? 'Выполняем вход...' : 'Войти через Google'}
        </button>

        <p className="mt-4 text-xs text-center text-[#64748B]">
          Вход нужен для защиты базы ноутбуков школы и синхронизации между устройствами.
        </p>
      </div>
    </div>
  );
}
