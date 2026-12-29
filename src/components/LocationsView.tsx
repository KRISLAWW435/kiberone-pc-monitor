import { useState } from 'react';
import { ArrowLeftRight, Check, Edit3, MapPin } from 'lucide-react';
import {
  HEALTH_LABELS,
  LOCATION_LABELS,
  USAGE_STATUS_LABELS,
  type LaptopRecord,
  type LocationKey,
  type SchoolLocation,
} from '../types';

interface LocationsViewProps {
  locations: SchoolLocation[];
  laptops: LaptopRecord[];
  onUpdateLocation: (loc: SchoolLocation, updates: { name: string; address: string; description: string }) => Promise<void>;
  onSelectLaptop: (laptopId: string) => void;
  onMoveLaptop: (laptopId: string, toLocation: LocationKey) => Promise<void>;
}

export function LocationsView({
  locations,
  laptops,
  onUpdateLocation,
  onSelectLaptop,
  onMoveLaptop,
}: LocationsViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', address: '', description: '' });

  const startEdit = (loc: SchoolLocation) => {
    setEditingId(loc.id);
    setForm({ name: loc.name, address: loc.address, description: loc.description });
  };

  const saveEdit = async (loc: SchoolLocation) => {
    if (!form.name.trim()) return;
    await onUpdateLocation(loc, {
      name: form.name.trim(),
      address: form.address.trim(),
      description: form.description.trim(),
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h2 className="text-xl font-semibold text-[#111827]">Локации школы</h2>
        <p className="text-sm text-[#64748B] mt-1">
          В системе строго две локации — Победа и Монгора. Статусы «В работе», «В резерве» и «В ремонте» указываются внутри карточки каждого ноутбука.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        {locations.map((loc) => {
          const list = laptops.filter((l) => l.locationKey === loc.locationKey);
          const active = list.filter((l) => l.usageStatus === 'active');
          const reserve = list.filter((l) => l.usageStatus === 'reserve');
          const repair = list.filter((l) => l.usageStatus === 'repair');
          const greenCount = active.filter((l) => l.healthStatus === 'green').length;
          const yellowCount = list.filter((l) => l.healthStatus === 'yellow').length;
          const redCount = list.filter((l) => l.healthStatus === 'red').length;
          const strongCount = list.filter((l) => l.powerTier === 'strong').length;
          const mediumCount = list.filter((l) => l.powerTier === 'medium').length;
          const weakCount = list.filter((l) => l.powerTier === 'weak').length;
          const problemList = list.filter((l) => l.healthStatus !== 'green' || l.usageStatus === 'repair');
          const otherLoc: LocationKey = loc.locationKey === 'pobeda' ? 'mongora' : 'pobeda';
          const isEditing = editingId === loc.id;

          return (
            <div key={loc.id} className="bg-white border border-[#E5E7EB] rounded-2xl p-6 flex flex-col">
              <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E5E7EB]">
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <input
                        value={form.name}
                        onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                        placeholder="Название локации"
                      />
                      <input
                        value={form.address}
                        onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                        placeholder="Адрес или кабинет"
                      />
                      <input
                        value={form.description}
                        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                        placeholder="Короткая заметка для координаторов"
                      />
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => saveEdit(loc)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#2563EB] text-white text-xs font-medium rounded-lg hover:bg-[#1D4ED8]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Сохранить
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3.5 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#111827]"
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-[#111827]">
                        <MapPin className="w-4 h-4 text-[#2563EB] shrink-0" />
                        <h3 className="text-lg font-semibold">{loc.name}</h3>
                      </div>
                      <p className="text-sm text-[#64748B] mt-1">{loc.address || 'Адрес не указан'}</p>
                      {loc.description && <p className="text-xs text-[#64748B] mt-1">{loc.description}</p>}
                    </>
                  )}
                </div>
                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => startEdit(loc)}
                    className="p-2 text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg transition-colors shrink-0"
                    title="Редактировать описание локации"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Clean numeric breakdown */}
              <div className="grid grid-cols-3 gap-4 py-5 border-b border-[#E5E7EB]">
                <div>
                  <div className="text-xs text-[#64748B]">Всего числится</div>
                  <div className="text-2xl font-semibold text-[#111827] tabular-nums font-mono mt-0.5">{list.length}</div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Готовы к уроку</div>
                  <div className="text-2xl font-semibold text-[#16A34A] tabular-nums font-mono mt-0.5">{greenCount}</div>
                </div>
                <div>
                  <div className="text-xs text-[#64748B]">Внимание / Сбой</div>
                  <div className="text-2xl font-semibold text-[#111827] tabular-nums font-mono mt-0.5">
                    <span className="text-[#D97706]">{yellowCount}</span>
                    <span className="text-[#CBD5E1] mx-1">/</span>
                    <span className="text-[#DC2626]">{redCount}</span>
                  </div>
                </div>
              </div>

              <div className="py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                <span>
                  В работе <strong className="text-[#111827] font-mono tabular-nums">{active.length}</strong>
                  <span className="mx-2">·</span>
                  В резерве <strong className="text-[#111827] font-mono tabular-nums">{reserve.length}</strong>
                  <span className="mx-2">·</span>
                  В ремонте <strong className="text-[#111827] font-mono tabular-nums">{repair.length}</strong>
                </span>
                <span>
                  Сильные <strong className="text-[#111827] font-mono tabular-nums">{strongCount}</strong>
                  <span className="mx-1.5">·</span>
                  Средние <strong className="text-[#111827] font-mono tabular-nums">{mediumCount}</strong>
                  <span className="mx-1.5">·</span>
                  Слабые <strong className="text-[#111827] font-mono tabular-nums">{weakCount}</strong>
                </span>
              </div>

              {/* Problem / Quick transfer list */}
              <div className="pt-4 flex-1">
                <div className="text-xs font-medium text-[#64748B] mb-3">
                  {problemList.length > 0 ? 'Требуют внимания' : 'Все ноутбуки в хорошем состоянии'}
                </div>
                {problemList.length === 0 ? (
                  <div className="text-sm text-[#64748B] py-4">
                    {list.length === 0
                      ? 'В этой локации пока нет ноутбуков.'
                      : 'Поломок и критических предупреждений нет.'}
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1F5F9]">
                    {problemList.map((lap) => (
                      <div key={lap.id} className="py-2.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onSelectLaptop(lap.id)}
                          className="text-left min-w-0 flex-1 group"
                        >
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-mono font-semibold text-[#111827] group-hover:text-[#2563EB] transition-colors">
                              {lap.code}
                            </span>
                            <span
                              className={
                                lap.healthStatus === 'red'
                                  ? 'text-xs font-medium text-[#DC2626]'
                                  : 'text-xs font-medium text-[#D97706]'
                              }
                            >
                              {HEALTH_LABELS[lap.healthStatus]}
                            </span>
                            <span className="text-xs text-[#64748B]">· {USAGE_STATUS_LABELS[lap.usageStatus]}</span>
                          </div>
                          <p className="text-xs text-[#64748B] truncate mt-0.5">{lap.summaryShort}</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveLaptop(lap.id, otherLoc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg transition-colors whitespace-nowrap shrink-0"
                          title={`Перенести на ${LOCATION_LABELS[otherLoc]}`}
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          На {LOCATION_LABELS[otherLoc]}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
