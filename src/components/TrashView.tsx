import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import {
  HEALTH_LABELS,
  LOCATION_LABELS,
  POWER_TIER_LABELS,
  type LaptopRecord,
} from '../types';
import { LaptopImage } from './LaptopImage';

interface TrashViewProps {
  trashedLaptops: LaptopRecord[];
  onRestore: (laptopId: string) => Promise<void>;
  onPermanentDelete: (laptopId: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onBackToLaptops: () => void;
}

export function TrashView({
  trashedLaptops,
  onRestore,
  onPermanentDelete,
  onEmptyTrash,
  onBackToLaptops,
}: TrashViewProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#111827]">Корзина</h2>
          <p className="text-sm text-[#64748B] mt-1">
            Удалённые карточки попадают сюда. Отсюда ноутбук можно вернуть в работу или удалить навсегда.
          </p>
        </div>

        {trashedLaptops.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            {confirmEmpty ? (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await onEmptyTrash();
                    setConfirmEmpty(false);
                  }}
                  className="px-3.5 py-2 text-xs font-medium bg-[#DC2626] text-white rounded-xl hover:bg-red-700 whitespace-nowrap"
                >
                  Точно очистить всё ({trashedLaptops.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="px-3 py-2 text-xs text-[#64748B] hover:text-[#111827]"
                >
                  Отмена
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEmpty(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-red-200 text-[#DC2626] rounded-xl hover:bg-red-50 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Очистить корзину
              </button>
            )}
          </div>
        )}
      </div>

      {trashedLaptops.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#F3F4F6] text-[#64748B] flex items-center justify-center mx-auto mb-3">
            <Trash2 className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-[#111827]">Корзина пуста</h3>
          <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5 mb-5">
            Если вы удалите карточку ноутбука, она сначала окажется здесь — вы всегда сможете её восстановить.
          </p>
          <button
            type="button"
            onClick={onBackToLaptops}
            className="px-4 py-2 text-sm font-medium bg-white border border-[#E5E7EB] text-[#111827] rounded-xl hover:bg-[#F8FAFC]"
          >
            Вернуться к ноутбукам
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#F1F5F9]">
          {trashedLaptops.map((lap) => {
            const isConfirming = confirmId === lap.id;
            return (
              <div key={lap.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <LaptopImage
                    chassisType={lap.chassisType}
                    customSrc={lap.customPhotos?.[0]}
                    code={lap.code}
                    className="w-20 h-15 rounded-xl border border-[#E5E7EB] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-[#111827]">{lap.code}</span>
                      <span className="text-sm font-medium text-[#111827] truncate">
                        {lap.model || 'Модель не указана'}
                      </span>
                    </div>
                    <div className="text-xs text-[#64748B] mt-0.5">
                      {LOCATION_LABELS[lap.locationKey]} · {POWER_TIER_LABELS[lap.powerTier]} ·{' '}
                      {HEALTH_LABELS[lap.healthStatus]}
                    </div>
                    {lap.deletedAtIso && (
                      <div className="text-[11px] text-[#94A3B8] mt-1 font-mono">
                        Удалён {new Date(lap.deletedAtIso).toLocaleString('ru-RU')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestore(lap.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] text-white rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Восстановить
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await onPermanentDelete(lap.id);
                          setConfirmId(null);
                        }}
                        className="px-3 py-2 text-xs font-medium bg-[#DC2626] text-white rounded-lg hover:bg-red-700 whitespace-nowrap"
                      >
                        Удалить навсегда
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="px-2.5 py-2 text-xs text-[#64748B] hover:text-[#111827]"
                      >
                        Отмена
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(lap.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E5E7EB] text-[#DC2626] rounded-lg hover:bg-red-50 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Удалить навсегда
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
