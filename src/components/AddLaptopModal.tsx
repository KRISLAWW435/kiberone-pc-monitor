import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import {
  CHASSIS_IMAGES,
  type ChassisType,
  type HealthStatus,
  type LaptopRecord,
  type LocationKey,
  type UsageStatus,
} from '../types';
import { getNextLaptopCode } from '../lib/diagnostics';
import { compressImageFileToDataUrl } from '../lib/storage';
import { LaptopImage } from './LaptopImage';

interface AddLaptopModalProps {
  existingLaptops: LaptopRecord[];
  onClose: () => void;
  onCreate: (params: {
    code: string;
    locationKey: LocationKey;
    usageStatus: UsageStatus;
    healthStatus: HealthStatus;
    model: string;
    cpu: string;
    gpu: string;
    ramGb: number;
    diskTotalGb: number;
    ssdFreeGb: number;
    batteryWearPct: number;
    chassisType: ChassisType;
    customPhotos: string[];
    identifyingMarks: string;
  }) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AddLaptopModal({
  existingLaptops,
  onClose,
  onCreate,
  onNotify,
}: AddLaptopModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(() => getNextLaptopCode(existingLaptops.map((l) => l.code)));
  const [locationKey, setLocationKey] = useState<LocationKey>('pobeda');
  const [usageStatus, setUsageStatus] = useState<UsageStatus>('active');
  const [healthStatus, setHealthStatus] = useState<HealthStatus>('green');
  const [model, setModel] = useState('');
  const [cpu, setCpu] = useState('');
  const [gpu, setGpu] = useState('');
  const [ramGb, setRamGb] = useState('8');
  const [diskTotalGb, setDiskTotalGb] = useState('256');
  const [ssdFreeGb, setSsdFreeGb] = useState('100');
  const [batteryWearPct, setBatteryWearPct] = useState('10');
  const [chassisType, setChassisType] = useState<ChassisType>('dark_office');
  const [customPhotos, setCustomPhotos] = useState<string[]>([]);
  const [identifyingMarks, setIdentifyingMarks] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    const next: string[] = [...customPhotos];
    for (const file of Array.from(files)) {
      if (next.length >= 4) break;
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        next.push(dataUrl);
      } catch {
        onNotify(`Не удалось загрузить ${file.name}`, 'error');
      }
    }
    setCustomPhotos(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      onNotify('Укажите номер ноутбука (например, NB-06).', 'error');
      return;
    }
    if (existingLaptops.some((l) => l.code.toUpperCase() === cleanCode)) {
      onNotify(`Номер ${cleanCode} уже используется.`, 'error');
      return;
    }

    setSaving(true);
    try {
      await onCreate({
        code: cleanCode,
        locationKey,
        usageStatus,
        healthStatus,
        model: model.trim() || 'Модель не указана',
        cpu: cpu.trim(),
        gpu: gpu.trim(),
        ramGb: Math.max(0, Number(ramGb) || 0),
        diskTotalGb: Math.max(0, Number(diskTotalGb) || 0),
        ssdFreeGb: Math.max(0, Number(ssdFreeGb) || 0),
        batteryWearPct: Math.max(0, Math.min(100, Number(batteryWearPct) || 0)),
        chassisType,
        customPhotos,
        identifyingMarks: identifyingMarks.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-[#111827]">Новый ноутбук</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Photo upload */}
          <div className="flex flex-col sm:flex-row items-start gap-4 pb-5 border-b border-[#F1F5F9]">
            <LaptopImage
              chassisType={chassisType}
              customSrc={customPhotos[0]}
              code={code || 'NB'}
              className="w-32 h-24 rounded-xl border border-[#E5E7EB] shrink-0"
            />
            <div className="space-y-2 flex-1">
              <div className="text-xs font-medium text-[#111827]">Фотография ноутбука</div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Загрузить своё фото
                </button>
                {customPhotos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCustomPhotos([])}
                    className="text-xs text-[#64748B] hover:text-[#DC2626]"
                  >
                    Сбросить фото ({customPhotos.length})
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handlePhotoUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
              <label className="block text-xs text-[#64748B]">
                <span>Или шаблон корпуса: </span>
                <select
                  value={chassisType}
                  onChange={(e) => setChassisType(e.target.value as ChassisType)}
                  className="mt-1 px-2.5 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white text-[#111827]"
                >
                  {Object.entries(CHASSIS_IMAGES).map(([k, m]) => (
                    <option key={k} value={k}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Core info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="text-xs text-[#64748B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span>Номер в школе *</span>
                <span className="inline-flex items-center gap-1">
                  {(['NB', 'P', 'M'] as const).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => {
                        setCode(getNextLaptopCode(existingLaptops.map((l) => l.code), pref));
                        if (pref === 'P') setLocationKey('pobeda');
                        else if (pref === 'M') setLocationKey('mongora');
                      }}
                      title={
                        pref === 'P'
                          ? 'Номер для Победы (P-01, P-02…)'
                          : pref === 'M'
                            ? 'Номер для Монгоры (M-01, M-02…)'
                            : 'Общий номер (NB-01, NB-02…)'
                      }
                      className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#F3F4F6] hover:bg-blue-50 hover:text-[#2563EB] text-[#475569] transition-colors"
                    >
                      {pref}-
                    </button>
                  ))}
                </span>
              </div>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="NB-06 или P-01"
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Модель</span>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Например, Lenovo IdeaPad 3"
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Локация</span>
              <select
                value={locationKey}
                onChange={(e) => setLocationKey(e.target.value as LocationKey)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="pobeda">Победа</option>
                <option value="mongora">Монгора</option>
              </select>
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Статус использования</span>
              <select
                value={usageStatus}
                onChange={(e) => setUsageStatus(e.target.value as UsageStatus)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="active">В работе</option>
                <option value="reserve">В резерве</option>
                <option value="repair">В ремонте</option>
              </select>
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Состояние (светофор)</span>
              <select
                value={healthStatus}
                onChange={(e) => setHealthStatus(e.target.value as HealthStatus)}
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="green">Готов к уроку</option>
                <option value="yellow">Внимание</option>
                <option value="red">Нужен ремонт</option>
              </select>
            </label>
          </div>

          {/* Hardware specs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="text-xs text-[#64748B] space-y-1">
              <span>ОЗУ (ГБ)</span>
              <input
                type="number"
                min={0}
                value={ramGb}
                onChange={(e) => setRamGb(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>SSD всего (ГБ)</span>
              <input
                type="number"
                min={0}
                value={diskTotalGb}
                onChange={(e) => setDiskTotalGb(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>SSD свободно (ГБ)</span>
              <input
                type="number"
                min={0}
                value={ssdFreeGb}
                onChange={(e) => setSsdFreeGb(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Износ АКБ (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={batteryWearPct}
                onChange={(e) => setBatteryWearPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono text-[#111827] border border-[#E5E7EB] rounded-lg"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Процессор</span>
              <input
                value={cpu}
                onChange={(e) => setCpu(e.target.value)}
                placeholder="Например, Intel Core i5-1235U"
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
              />
            </label>
            <label className="text-xs text-[#64748B] space-y-1">
              <span>Видеокарта</span>
              <input
                value={gpu}
                onChange={(e) => setGpu(e.target.value)}
                placeholder="Например, RTX 3050 или Intel Iris Xe"
                className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
              />
            </label>
          </div>

          <label className="block text-xs text-[#64748B] space-y-1">
            <span>Особые приметы (чтобы найти в классе)</span>
            <input
              value={identifyingMarks}
              onChange={(e) => setIdentifyingMarks(e.target.value)}
              placeholder="Белая наклейка на крышке"
              className="w-full px-3 py-2 text-sm text-[#111827] border border-[#E5E7EB] rounded-lg"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#64748B] hover:text-[#111827]"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium bg-[#2563EB] text-white rounded-xl hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              Создать карточку
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
