import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Globe,
  HardDrive,
  Laptop,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  LOCATION_LABELS,
  USAGE_STATUS_LABELS,
  type CpuTierNeeded,
  type LocationKey,
  type LaptopRecord,
  type SoftwareCategory,
  type SoftwareProfile,
} from '../types';
import {
  DEFAULT_SOFTWARE_PROFILES,
  SIMPLE_SOFTWARE_PRESETS,
  buildLessonReadiness,
  evaluateLaptopForSoftware,
  getPowerScoreTone,
  getSoftwareFitMeta,
} from '../lib/powerAndSoftware';

interface SoftwareCheckTabProps {
  laptops: LaptopRecord[];
  customProfiles: SoftwareProfile[];
  onSaveCustomProfile: (profile: SoftwareProfile) => Promise<void>;
  onDeleteCustomProfile: (profileId: string) => Promise<void>;
  onOpenLaptop: (id: string) => void;
}

const CATEGORY_LABELS: Record<'all' | SoftwareCategory, string> = {
  all: 'Все',
  program: 'Программы',
  website: 'Сайты и браузер',
  game_engine: 'Движки игр',
};

function makeEmptyProfileForm() {
  return {
    name: '',
    category: 'program' as SoftwareCategory,
    minRamGb: 8,
    recRamGb: 16,
    minSsdFreeGb: 10,
    cpuTierNeeded: 'mid' as CpuTierNeeded,
    gpuLevel: 'modern_ok' as 'basic' | 'modern_ok' | 'dedicated',
    isBrowserBased: false,
    summary: '',
  };
}

export function SoftwareCheckTab({
  laptops,
  customProfiles,
  onSaveCustomProfile,
  onDeleteCustomProfile,
  onOpenLaptop,
}: SoftwareCheckTabProps) {
  const allProfiles = useMemo(
    () => [...DEFAULT_SOFTWARE_PROFILES, ...customProfiles],
    [customProfiles],
  );

  const [categoryFilter, setCategoryFilter] = useState<'all' | SoftwareCategory>('all');
  const [selectedProfileId, setSelectedProfileId] = useState<string>(DEFAULT_SOFTWARE_PROFILES[6].id); // Photoshop 2025
  const [branch, setBranch] = useState<'all' | LocationKey>('pobeda');
  const [includeReserve, setIncludeReserve] = useState(true);
  const [neededCount, setNeededCount] = useState(8);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(makeEmptyProfileForm);
  const [saving, setSaving] = useState(false);

  const visibleProfiles = useMemo(
    () =>
      categoryFilter === 'all'
        ? allProfiles
        : allProfiles.filter((p) => p.category === categoryFilter),
    [allProfiles, categoryFilter],
  );

  const selectedProfile = useMemo(
    () =>
      allProfiles.find((p) => p.id === selectedProfileId) ||
      visibleProfiles[0] ||
      DEFAULT_SOFTWARE_PROFILES[0],
    [allProfiles, selectedProfileId, visibleProfiles],
  );

  const readiness = useMemo(
    () => buildLessonReadiness(laptops, selectedProfile, branch, includeReserve, Math.max(1, neededCount)),
    [laptops, selectedProfile, branch, includeReserve, neededCount],
  );

  const allEvaluations = useMemo(() => {
    const scope = branch === 'all' ? laptops : laptops.filter((l) => l.locationKey === branch);
    const rank = { great: 3, ok: 2, slow: 1, unavailable: 0 };
    return scope
      .map((lap) => evaluateLaptopForSoftware(lap, selectedProfile))
      .sort((a, b) => rank[b.effectiveFit] - rank[a.effectiveFit] || b.power.total - a.power.total);
  }, [laptops, branch, selectedProfile]);

  const handleSubmitProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    setSaving(true);
    try {
      const minRam = Math.max(1, Math.min(128, Math.round(Number(form.minRamGb) || 4)));
      const recRam = Math.max(minRam, Math.min(256, Math.round(Number(form.recRamGb) || minRam)));
      const minSsd = Math.max(0, Math.min(1000, Math.round(Number(form.minSsdFreeGb) || 0)));
      const id = `sw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const profile: SoftwareProfile = {
        id,
        name: form.name.trim().slice(0, 80),
        category: form.category,
        minRamGb: minRam,
        recRamGb: recRam,
        minSsdFreeGb: minSsd,
        needsDedicatedGpu: form.gpuLevel === 'dedicated',
        recommendsDedicatedGpu: form.gpuLevel !== 'basic',
        cpuTierNeeded: form.cpuTierNeeded,
        isBrowserBased: form.isBrowserBased || form.category === 'website',
        summary:
          form.summary.trim().slice(0, 400) ||
          `ОЗУ от ${minRam} ГБ (рек. ${recRam} ГБ), свободно SSD от ${minSsd} ГБ.`,
        cpuRequirementText:
          form.cpuTierNeeded === 'high'
            ? 'Core i5-11+/i7 / Ryzen 5-7'
            : form.cpuTierNeeded === 'mid'
              ? 'Core i5 / Ryzen 5'
              : 'Core i3 / Ryzen 3 и выше',
        gpuRequirementText:
          form.gpuLevel === 'dedicated'
            ? 'Нужна дискретная видеокарта'
            : form.gpuLevel === 'modern_ok'
              ? 'Iris Xe / Radeon 680M или дискретная'
              : 'Встроенная графика',
        isCustom: true,
      };
      await onSaveCustomProfile(profile);
      setSelectedProfileId(id);
      setForm(makeEmptyProfileForm());
      setAddOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header & Controls */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#111827]">Проверка парка под программу или сайт</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Учитываются 4 параметра: ОЗУ, связка CPU + GPU, свободное место на SSD прямо сейчас (включая scratch disk) и статус ноутбука в школе.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить программу / сайт
          </button>
        </div>

        {/* Category chips */}
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'program', 'website', 'game_engine'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors ${
                categoryFilter === cat
                  ? 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                  : 'bg-white border-[#E5E7EB] text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {/* Software profiles selector grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
          {visibleProfiles.map((profile) => {
            const active = profile.id === selectedProfile.id;
            return (
              <div
                key={profile.id}
                className={`relative group rounded-xl border transition-colors ${
                  active
                    ? 'bg-blue-50 border-[#2563EB] text-[#1D4ED8]'
                    : 'bg-[#F8FAFC] border-[#E5E7EB] text-[#111827] hover:border-[#CBD5E1]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedProfileId(profile.id)}
                  className="w-full text-left p-2.5 pr-7"
                >
                  <div className="text-xs font-semibold truncate">{profile.name}</div>
                  <div className="text-[10px] text-[#64748B] mt-0.5 flex items-center gap-1 font-mono tabular-nums">
                    {profile.isBrowserBased && <Globe className="w-2.5 h-2.5 shrink-0" />}
                    <span>ОЗУ {profile.minRamGb}/{profile.recRamGb}</span>
                    <span>·</span>
                    <span>SSD {profile.minSsdFreeGb}+</span>
                  </div>
                </button>
                {profile.isCustom && (
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteCustomProfile(profile.id);
                    }}
                    title="Удалить свой профиль"
                    aria-label={`Удалить ${profile.name}`}
                    className="absolute top-1.5 right-1.5 p-1 text-[#94A3B8] hover:text-[#DC2626] rounded-md"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Lesson parameters bar */}
        <div className="pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[#64748B]">Филиал:</span>
            <select
              aria-label="Филиал для проверки"
              value={branch}
              onChange={(e) => setBranch(e.target.value as 'all' | LocationKey)}
              className="px-2.5 py-1.5 bg-white border border-[#E5E7EB] rounded-lg font-medium text-[#111827]"
            >
              <option value="all">Оба филиала</option>
              <option value="pobeda">Победа</option>
              <option value="mongora">Монгора</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeReserve}
              onChange={(e) => setIncludeReserve(e.target.checked)}
              className="accent-[#2563EB]"
            />
            <span className="text-[#111827] font-medium">
              {includeReserve ? 'Учитывать резерв' : 'Только в работе'}
            </span>
          </label>

          <div className="inline-flex items-center gap-1.5">
            <span className="text-[#64748B]">Учеников в группе:</span>
            <input
              type="number"
              min={1}
              max={50}
              value={neededCount}
              onChange={(e) => setNeededCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              className="w-16 px-2.5 py-1.5 bg-white border border-[#E5E7EB] rounded-lg font-mono font-semibold text-[#111827] tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* Selected software card + Readiness verdict */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-base font-semibold text-[#111827]">{selectedProfile.name}</h4>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                {CATEGORY_LABELS[selectedProfile.category]}
                {selectedProfile.isBrowserBased ? ' · В браузере' : ''}
                {selectedProfile.isCustom ? ' · Свой профиль' : ' · Базовый профиль'}
              </div>
            </div>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">{selectedProfile.summary}</p>
          <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-[#F1F5F9]">
            <div>
              <span className="text-[#64748B] block">ОЗУ мин / рек</span>
              <span className="font-mono font-semibold text-[#111827]">
                {selectedProfile.minRamGb} / {selectedProfile.recRamGb} ГБ
              </span>
            </div>
            <div>
              <span className="text-[#64748B] block">Свободный SSD</span>
              <span className="font-mono font-semibold text-[#111827]">
                от {selectedProfile.minSsdFreeGb} ГБ
              </span>
            </div>
            {selectedProfile.cpuRequirementText && (
              <div className="col-span-2">
                <span className="text-[#64748B]">CPU: </span>
                <span className="text-[#111827]">{selectedProfile.cpuRequirementText}</span>
              </div>
            )}
            {selectedProfile.gpuRequirementText && (
              <div className="col-span-2">
                <span className="text-[#64748B]">GPU: </span>
                <span className="text-[#111827]">{selectedProfile.gpuRequirementText}</span>
              </div>
            )}
          </div>
          {selectedProfile.lessonTips && selectedProfile.lessonTips.length > 0 && (
            <div className="bg-[#F8FAFC] border border-[#F1F5F9] rounded-xl p-3 space-y-1 text-[11px] text-[#475569]">
              {selectedProfile.lessonTips.map((tip, i) => (
                <p key={i}>• {tip}</p>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {readiness.shortage === 0 ? (
                <CheckCircle2 className="w-6 h-6 text-[#16A34A] shrink-0" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-[#D97706] shrink-0" />
              )}
              <div>
                <div className="text-base font-semibold text-[#111827]">
                  {readiness.shortage === 0
                    ? `Хватает: подходят ${readiness.suitableReady.length} из ${readiness.totalInBranch}`
                    : `Не хватает ${readiness.shortage} шт. (подходят ${readiness.suitableReady.length} из ${neededCount})`}
                </div>
                <div className="text-xs text-[#64748B]">
                  {branch === 'all' ? 'По обоим филиалам' : `Филиал ${LOCATION_LABELS[branch]}`}
                  {' · '}
                  {includeReserve ? 'включая резерв' : 'только в работе'}
                  {' · '}
                  Тормозят: {readiness.suitableWithLag.length} · В ремонте/сбой: {readiness.blockedByStatus.length}
                </div>
              </div>
            </div>
          </div>

          {/* Recommended laptop codes */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#475569]">
              Какие ноутбуки выдать в первую очередь:
            </div>
            {readiness.suitableReady.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {readiness.suitableReady.slice(0, neededCount).map((ev) => {
                  const meta = getSoftwareFitMeta(ev.effectiveFit);
                  return (
                    <button
                      key={ev.laptop.id}
                      type="button"
                      onClick={() => onOpenLaptop(ev.laptop.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border font-medium transition-colors hover:opacity-85 ${meta.bgClass} ${meta.textClass}`}
                    >
                      <span className="font-mono font-bold">{ev.laptop.code}</span>
                      <span className="font-mono text-[10px] opacity-80">{ev.power.total}</span>
                      {ev.laptop.usageStatus === 'reserve' && <span className="text-[10px]">(резерв)</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-[#64748B]">Подходящих готовых ноутбуков в выбранном филиале нет.</div>
            )}
          </div>

          {/* Cross-branch transfer hint */}
          {readiness.crossBranchTransfers.length > 0 && branch !== 'all' && (
            <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3.5 space-y-2">
              <div className="text-xs font-semibold text-[#1E3A8A] flex items-center gap-1.5">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#2563EB]" />
                Подсказка по переносу с филиала {LOCATION_LABELS[branch === 'pobeda' ? 'mongora' : 'pobeda']}:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {readiness.crossBranchTransfers.map((ev) => (
                  <button
                    key={ev.laptop.id}
                    type="button"
                    onClick={() => onOpenLaptop(ev.laptop.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white border border-blue-200 rounded-lg text-[#1D4ED8] hover:bg-blue-100/60"
                  >
                    <span className="font-mono font-bold">{ev.laptop.code}</span>
                    <span className="font-mono text-[10px] text-[#64748B]">{ev.power.total}/100</span>
                    {ev.laptop.usageStatus === 'reserve' && <span className="text-[10px] text-[#64748B]">(резерв)</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!includeReserve && readiness.reserveCandidates.length > 0 && readiness.shortage > 0 && (
            <div className="text-xs text-[#B45309] bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              В резерве есть ещё {readiness.reserveCandidates.length} шт. — включите переключатель «Учитывать резерв», чтобы увидеть их.
            </div>
          )}
        </div>
      </div>

      {/* Detailed per-laptop evaluation table */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
          <div className="text-sm font-semibold text-[#111827] flex items-center gap-2">
            <Laptop className="w-4 h-4 text-[#2563EB]" />
            Результат по каждому ноутбуку ({allEvaluations.length})
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#FAFAFB] text-left text-[#64748B] border-b border-[#E5E7EB]">
                <th className="py-2.5 px-4 font-medium">Номер</th>
                <th className="py-2.5 px-3 font-medium">Филиал / Статус</th>
                <th className="py-2.5 px-3 font-medium">Оценка</th>
                <th className="py-2.5 px-3 font-medium text-right">Индекс</th>
                <th className="py-2.5 px-3 font-medium text-right">ОЗУ</th>
                <th className="py-2.5 px-3 font-medium text-right">SSD</th>
                <th className="py-2.5 px-4 font-medium">Причина / комментарий</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {allEvaluations.map((ev) => {
                const meta = getSoftwareFitMeta(ev.effectiveFit);
                const pTone = getPowerScoreTone(ev.power.total);
                return (
                  <tr
                    key={ev.laptop.id}
                    onClick={() => onOpenLaptop(ev.laptop.id)}
                    className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#111827] whitespace-nowrap">
                      {ev.laptop.code}
                    </td>
                    <td className="py-2.5 px-3 text-[#475569] whitespace-nowrap">
                      {LOCATION_LABELS[ev.laptop.locationKey]} · {USAGE_STATUS_LABELS[ev.laptop.usageStatus]}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-md border font-medium ${meta.bgClass} ${meta.textClass}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${pTone.text}`}>
                      {ev.power.total}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {ev.laptop.ramGb ? `${ev.laptop.ramGb} ГБ` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 justify-end">
                        <HardDrive className="w-3 h-3 text-[#94A3B8]" />
                        {ev.laptop.ssdFreeGb ? `${ev.laptop.ssdFreeGb} ГБ` : '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[#475569] min-w-[220px]">
                      {ev.reasons.join(' · ')}
                    </td>
                  </tr>
                );
              })}
              {allEvaluations.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#64748B]">
                    В выбранном филиале пока нет ноутбуков.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Custom Software Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSubmitProfile}
            className="bg-white border border-[#E5E7EB] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">Новый профиль программы или сайта</h3>
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                  По одной ссылке нельзя узнать, сколько памяти съест сайт — поэтому просто выберите, <strong>на что он похож</strong>, а ниже при желании уточните цифры.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#111827] rounded-lg"
                aria-label="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="font-medium text-[#334155] mb-1.5">1. Быстрый шаблон (если не хочется разбираться в цифрах)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SIMPLE_SOFTWARE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          category: preset.category,
                          isBrowserBased: preset.isBrowserBased,
                          minRamGb: preset.minRamGb,
                          recRamGb: preset.recRamGb,
                          minSsdFreeGb: preset.minSsdFreeGb,
                          cpuTierNeeded: preset.cpuTierNeeded,
                          gpuLevel: preset.gpuLevel,
                          summary: p.summary.trim() ? p.summary : preset.hint,
                        }))
                      }
                      className="text-left p-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-blue-50/50 transition-colors"
                    >
                      <div className="font-semibold text-[#111827]">{preset.label}</div>
                      <div className="text-[10px] text-[#64748B] mt-0.5">{preset.examples}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#334155] mb-1">2. Название программы или сайта</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Например: Canva, Photopea, Adobe Premiere, Spline..."
                  className="w-full px-3 py-2 border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Тип</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as SoftwareCategory }))}
                    className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded-xl"
                  >
                    <option value="program">Программа</option>
                    <option value="website">Сайт / сервис</option>
                    <option value="game_engine">Игровой движок</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Процессор</label>
                  <select
                    value={form.cpuTierNeeded}
                    onChange={(e) => setForm((p) => ({ ...p, cpuTierNeeded: e.target.value as CpuTierNeeded }))}
                    className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded-xl"
                  >
                    <option value="basic">Базовый (i3 / R3)</option>
                    <option value="mid">Средний (i5 / R5)</option>
                    <option value="high">Сильный (i5-H / i7 / R7)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Мин. ОЗУ (ГБ)</label>
                  <input
                    type="number"
                    min={1}
                    max={128}
                    value={form.minRamGb}
                    onChange={(e) => setForm((p) => ({ ...p, minRamGb: Number(e.target.value) || 4 }))}
                    className="w-full px-2.5 py-2 border border-[#E5E7EB] rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Рек. ОЗУ (ГБ)</label>
                  <input
                    type="number"
                    min={1}
                    max={256}
                    value={form.recRamGb}
                    onChange={(e) => setForm((p) => ({ ...p, recRamGb: Number(e.target.value) || 8 }))}
                    className="w-full px-2.5 py-2 border border-[#E5E7EB] rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">SSD своб. (ГБ)</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={form.minSsdFreeGb}
                    onChange={(e) => setForm((p) => ({ ...p, minSsdFreeGb: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-2 border border-[#E5E7EB] rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#334155] mb-1">Видеокарта</label>
                <select
                  value={form.gpuLevel}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, gpuLevel: e.target.value as 'basic' | 'modern_ok' | 'dedicated' }))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded-xl"
                >
                  <option value="basic">Подойдёт любая встроенная</option>
                  <option value="modern_ok">Желательна дискретная или Iris Xe / Radeon 680M</option>
                  <option value="dedicated">Обязательно дискретная (GTX / RTX)</option>
                </select>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isBrowserBased}
                  onChange={(e) => setForm((p) => ({ ...p, isBrowserBased: e.target.checked }))}
                  className="accent-[#2563EB]"
                />
                <span className="text-[#334155]">Работает в браузере (учитывать нагрузку Chrome)</span>
              </label>

              <div>
                <label className="block font-medium text-[#334155] mb-1">Короткая заметка</label>
                <textarea
                  rows={2}
                  value={form.summary}
                  onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                  placeholder="Например: Для 2D хватает 8 ГБ, для тяжёлых сцен лучше 16 ГБ и 25 ГБ на SSD."
                  className="w-full px-3 py-2 border border-[#E5E7EB] rounded-xl resize-none focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F1F5F9]">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#475569] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || !form.name.trim()}
                className="px-4 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl disabled:opacity-60"
              >
                {saving ? 'Сохранение…' : 'Сохранить профиль'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
