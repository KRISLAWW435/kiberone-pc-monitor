import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Check,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  HardDrive,
  Laptop,
  LayoutGrid,
  List,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import {
  HEALTH_LABELS,
  LOCATION_LABELS,
  POWER_TIER_LABELS,
  SAFE_COMMANDS_META,
  USAGE_STATUS_LABELS,
  type CommandType,
  type HealthStatus,
  type LaptopRecord,
  type LocationKey,
  type PowerTier,
  type SchoolSettings,
  type UsageStatus,
} from '../types';
import { buildLaptopDiagnosticsBreakdown, type SubsystemDiagnostic } from '../lib/diagnostics';
import type { LocationStatItem, SortOption } from '../lib/syncHelpers';
import { HoverTooltip } from './HoverTooltip';
import { LaptopImage } from './LaptopImage';

const CARD_NODE_ICONS: Record<'battery' | 'disk' | 'system' | 'security', typeof BatteryCharging> = {
  battery: BatteryCharging,
  disk: HardDrive,
  system: Activity,
  security: ShieldCheck,
};

const CARD_NODE_SHORT_NAMES: Record<'battery' | 'disk' | 'system' | 'security', string> = {
  battery: 'Батарея',
  disk: 'Диск',
  system: 'Система',
  security: 'Защита',
};

interface LaptopsCatalogViewProps {
  locationStats: LocationStatItem[];
  allActiveLaptops: LaptopRecord[];
  activeLaptopsCount: number;
  filteredAndSortedLaptops: LaptopRecord[];
  settings: SchoolSettings;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  sortBy: SortOption;
  onSortByChange: (val: SortOption) => void;
  locFilter: 'all' | LocationKey;
  onLocFilterChange: (val: 'all' | LocationKey) => void;
  healthFilter: 'all' | HealthStatus;
  onHealthFilterChange: (val: 'all' | HealthStatus) => void;
  usageFilter: 'all' | UsageStatus;
  onUsageFilterChange: (val: 'all' | UsageStatus) => void;
  powerFilter: 'all' | PowerTier;
  onPowerFilterChange: (val: 'all' | PowerTier) => void;
  viewMode: 'grid' | 'table';
  onViewModeChange: (val: 'grid' | 'table') => void;
  onOpenLaptop: (id: string) => void;
  onSaveLaptop: (laptopId: string, updates: Partial<LaptopRecord>) => void;
  onBulkUpdateLaptops: (
    laptopIds: string[],
    patch: Partial<LaptopRecord>,
    customMessage?: string,
  ) => Promise<void>;
  onBulkQueueCommand: (laptopIds: string[], commandType: CommandType) => Promise<void>;
  onOpenAddModal: () => void;
  onOpenAgentSection: () => void;
  onLoadDemo: () => void;
}

export function LaptopsCatalogView({
  locationStats,
  allActiveLaptops,
  activeLaptopsCount,
  filteredAndSortedLaptops,
  settings,
  searchQuery,
  onSearchQueryChange,
  sortBy,
  onSortByChange,
  locFilter,
  onLocFilterChange,
  healthFilter,
  onHealthFilterChange,
  usageFilter,
  onUsageFilterChange,
  powerFilter,
  onPowerFilterChange,
  viewMode,
  onViewModeChange,
  onOpenLaptop,
  onSaveLaptop,
  onBulkUpdateLaptops,
  onBulkQueueCommand,
  onOpenAddModal,
  onOpenAgentSection,
  onLoadDemo,
}: LaptopsCatalogViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCommand, setBulkCommand] = useState<CommandType>('collect_report_now');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Keep selection valid as cards are removed or trashed
  useEffect(() => {
    const activeSet = new Set(allActiveLaptops.map((l) => l.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => activeSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [allActiveLaptops]);

  // Detect duplicate Windows COMPUTERNAME across active laptops
  const duplicateGroups = useMemo(() => {
    const byHost = new Map<string, LaptopRecord[]>();
    for (const lap of allActiveLaptops) {
      const norm = (lap.hostname || '').trim().toUpperCase();
      if (!norm) continue;
      const group = byHost.get(norm);
      if (group) group.push(lap);
      else byHost.set(norm, [lap]);
    }
    return Array.from(byHost.entries())
      .filter(([, list]) => list.length > 1)
      .map(([hostname, laptops]) => ({ hostname, laptops }));
  }, [allActiveLaptops]);

  const duplicateHostSet = useMemo(
    () => new Set(duplicateGroups.map((g) => g.hostname)),
    [duplicateGroups],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visibleIds = useMemo(
    () => filteredAndSortedLaptops.map((l) => l.id),
    [filteredAndSortedLaptops],
  );
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));

  const selectedLaptops = useMemo(
    () => allActiveLaptops.filter((l) => selectedSet.has(l.id)),
    [allActiveLaptops, selectedSet],
  );
  const selectedWithHostnameCount = useMemo(
    () => selectedLaptops.filter((l) => Boolean(l.hostname?.trim())).length,
    [selectedLaptops],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllVisible = () => {
    if (visibleIds.length === 0) return;
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkMoveLocation = async (locationKey: LocationKey) => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateLaptops(
        selectedIds,
        { locationKey },
        `Перенесено в «${LOCATION_LABELS[locationKey]}»: ${selectedIds.length} шт.`,
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkUsageStatus = async (usageStatus: UsageStatus) => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateLaptops(
        selectedIds,
        { usageStatus },
        `Статус «${USAGE_STATUS_LABELS[usageStatus]}» применён для ${selectedIds.length} шт.`,
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkSendCommand = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkQueueCommand(selectedIds, bulkCommand);
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Two-location overview cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {locationStats.map((st) => {
          const isSelected = locFilter === st.key;
          return (
            <button
              key={st.key}
              type="button"
              onClick={() => onLocFilterChange(isSelected ? 'all' : st.key)}
              className={`text-left bg-white rounded-2xl p-5 border transition-all ${
                isSelected
                  ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20'
                  : 'border-[#E5E7EB] hover:border-[#CBD5E1]'
              }`}
            >
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#2563EB]" />
                    {st.name}
                  </div>
                  <div className="text-xs text-[#64748B] mt-1">
                    В работе {st.active} · В резерве {st.reserve} · В ремонте {st.repair}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-mono font-semibold text-[#111827] tabular-nums leading-none">
                    {st.total}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-1">всего</div>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 font-medium">
                  <span className="text-[#16A34A] tabular-nums">Готовы {st.ready}</span>
                  <span className="text-[#D97706] tabular-nums">Внимание {st.attention}</span>
                  <span className="text-[#DC2626] tabular-nums">Ремонт {st.broken}</span>
                </div>
                <div className="text-[#64748B] tabular-nums">
                  Сильные {st.strong} · Средние {st.medium} · Слабые {st.weak}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Duplicate COMPUTERNAME Warning Banner */}
      {duplicateGroups.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-semibold text-amber-950">
                Обнаружены дубли имени компьютера (COMPUTERNAME)
              </div>
              <p className="text-xs text-amber-900/90 leading-relaxed">
                У нескольких карточек совпадает системное имя ПК Windows — отчёты и команды могут попадать не в ту карточку. Откройте лишнюю карточку и исправьте имя или удалите дубль.
              </p>
            </div>
          </div>
          <div className="space-y-1.5 pl-6.5">
            {duplicateGroups.map((group) => (
              <div
                key={group.hostname}
                className="flex flex-wrap items-center gap-2 text-xs bg-white/80 border border-amber-200/80 rounded-xl px-3 py-2"
              >
                <span className="font-mono font-semibold text-amber-950">{group.hostname}</span>
                <span className="text-amber-800">→</span>
                {group.laptops.map((lap) => (
                  <button
                    key={lap.id}
                    type="button"
                    onClick={() => onOpenLaptop(lap.id)}
                    className="font-mono font-medium text-[#2563EB] hover:underline bg-blue-50/70 px-2 py-0.5 rounded-md"
                  >
                    {lap.code} ({LOCATION_LABELS[lap.locationKey]})
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onLocFilterChange('all');
                    onHealthFilterChange('all');
                    onUsageFilterChange('all');
                    onPowerFilterChange('all');
                    onSearchQueryChange(group.hostname);
                  }}
                  className="ml-auto text-[11px] font-medium text-amber-900 hover:underline whitespace-nowrap"
                >
                  Показать в списке
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search, Filters, Sorting & View Switcher Toolbar */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Поиск по номеру NB-01, модели, имени ПК или приметам..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {visibleIds.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-xl transition-colors whitespace-nowrap ${
                  allVisibleSelected
                    ? 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                    : 'bg-white border-[#E5E7EB] hover:bg-[#F8FAFC] text-[#111827]'
                }`}
              >
                {allVisibleSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#64748B]" />
                )}
                {allVisibleSelected ? `Снять (${visibleIds.length})` : `Выбрать все (${visibleIds.length})`}
              </button>
            )}

            <HoverTooltip
              title="Удалённый рабочий стол Google"
              description="Открывает список всех подключённых школьных ноутбуков в браузере, чтобы управлять экраном и помогать ученику."
              placement="top"
            >
              <a
                href="https://remotedesktop.google.com/access"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5E7EB] hover:bg-[#F8FAFC] text-[#111827] rounded-xl transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#2563EB]" />
                Экраны Google
              </a>
            </HoverTooltip>

            <div className="inline-flex items-center p-0.5 bg-[#F3F4F6] rounded-xl">
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                className={`p-1.5 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'}`}
                title="Витрина карточек"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('table')}
                className={`p-1.5 rounded-lg transition-colors ${viewMode === 'table' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#64748B]'}`}
                title="Таблица с быстрой правкой"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">
          <select
            aria-label="Сортировка"
            value={sortBy}
            onChange={(e) => onSortByChange(e.target.value as SortOption)}
            className="px-3 py-1.5 text-xs font-medium bg-blue-50/70 border border-blue-200 rounded-xl text-[#1D4ED8]"
          >
            <option value="code_asc">Сортировка: по номеру (NB-01...)</option>
            <option value="power_desc">От самого сильного к слабому</option>
            <option value="power_asc">От слабого к сильному</option>
            <option value="health_worst">Сначала проблемные</option>
            <option value="health_best">Сначала готовые к уроку</option>
            <option value="ssd_asc">Меньше места на SSD</option>
            <option value="battery_desc">Больше износ батареи</option>
          </select>

          <select
            aria-label="Фильтр локации"
            value={locFilter}
            onChange={(e) => onLocFilterChange(e.target.value as 'all' | LocationKey)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
          >
            <option value="all">Обе локации</option>
            <option value="pobeda">Победа</option>
            <option value="mongora">Монгора</option>
          </select>

          <select
            aria-label="Технический статус"
            value={healthFilter}
            onChange={(e) => onHealthFilterChange(e.target.value as 'all' | HealthStatus)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
          >
            <option value="all">Все зоны</option>
            <option value="green">Готов к уроку</option>
            <option value="yellow">Внимание</option>
            <option value="red">Нужен ремонт</option>
          </select>

          <select
            aria-label="Статус использования"
            value={usageFilter}
            onChange={(e) => onUsageFilterChange(e.target.value as 'all' | UsageStatus)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
          >
            <option value="all">Любое использование</option>
            <option value="active">В работе</option>
            <option value="reserve">В резерве</option>
            <option value="repair">В ремонте</option>
          </select>

          <select
            aria-label="Категория мощности"
            value={powerFilter}
            onChange={(e) => onPowerFilterChange(e.target.value as 'all' | PowerTier)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-xl text-[#111827]"
          >
            <option value="all">Любая мощность</option>
            <option value="strong">Сильные</option>
            <option value="medium">Средние</option>
            <option value="weak">Слабые</option>
          </select>
        </div>
      </div>

      {/* Empty / Catalog views */}
      {activeLaptopsCount === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-3">
            <Laptop className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-[#111827]">База ноутбуков пока пуста</h2>
          <p className="text-sm text-[#64748B] max-w-md mx-auto mt-1.5 mb-6">
            Добавьте ноутбук вручную со своей фотографией, загрузите отчёт диагностики или посмотрите готовый пример парка по Победе и Монгоре.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAddModal}
              className="px-4 py-2.5 bg-[#2563EB] text-white text-sm font-medium rounded-xl hover:bg-[#1D4ED8] transition-colors"
            >
              Добавить ноутбук
            </button>
            <button
              type="button"
              onClick={onOpenAgentSection}
              className="px-4 py-2.5 bg-white border border-[#E5E7EB] text-[#111827] text-sm font-medium rounded-xl hover:bg-[#F8FAFC] transition-colors"
            >
              Загрузить отчёт
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              className="px-4 py-2.5 bg-white border border-[#E5E7EB] text-[#111827] text-sm font-medium rounded-xl hover:bg-[#F8FAFC] transition-colors"
            >
              Загрузить демо-парк
            </button>
          </div>
        </div>
      ) : filteredAndSortedLaptops.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center text-sm text-[#64748B]">
          По выбранным фильтрам ноутбуки не найдены.{' '}
          <button
            type="button"
            onClick={() => {
              onSearchQueryChange('');
              onLocFilterChange('all');
              onHealthFilterChange('all');
              onUsageFilterChange('all');
              onPowerFilterChange('all');
            }}
            className="text-[#2563EB] font-medium hover:underline ml-1"
          >
            Сбросить фильтры
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
          {filteredAndSortedLaptops.map((lap) => {
            const isChecked = selectedSet.has(lap.id);
            const normHost = (lap.hostname || '').trim().toUpperCase();
            const hasDuplicateHost = Boolean(normHost && duplicateHostSet.has(normHost));
            const StatusIcon =
              lap.healthStatus === 'green'
                ? CheckCircle2
                : lap.healthStatus === 'yellow'
                  ? AlertTriangle
                  : XCircle;
            const statusColor =
              lap.healthStatus === 'green'
                ? 'text-[#16A34A]'
                : lap.healthStatus === 'yellow'
                  ? 'text-[#D97706]'
                  : 'text-[#DC2626]';
            const breakdown = buildLaptopDiagnosticsBreakdown(lap, settings);
            const verdictLabel =
              breakdown.overallFixMode === 'master'
                ? 'Нужен мастер'
                : breakdown.overallFixMode === 'self'
                  ? 'Поправимо самим'
                  : 'Всё работает';
            const verdictTone =
              breakdown.overallFixMode === 'master'
                ? 'text-[#DC2626]'
                : breakdown.overallFixMode === 'self'
                  ? 'text-[#D97706]'
                  : 'text-[#16A34A]';

            return (
              <div
                key={lap.id}
                className={`relative group bg-white border rounded-2xl transition-transform duration-150 hover:-translate-y-0.5 flex flex-col ${
                  isChecked
                    ? 'border-[#2563EB] ring-1 ring-[#2563EB]/25'
                    : 'border-[#E5E7EB] hover:border-[#2563EB]/70'
                }`}
              >
                {/* Selection checkbox in top-left corner */}
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isChecked}
                  aria-label={`Выбрать ${lap.code}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSelect(lap.id);
                  }}
                  className={`absolute top-2.5 left-2.5 z-10 w-8 h-8 rounded-lg flex items-center justify-center border transition-all ${
                    isChecked
                      ? 'bg-[#2563EB] border-[#2563EB] text-white opacity-100 shadow-xs'
                      : 'bg-white/95 border-[#CBD5E1] text-transparent hover:border-[#2563EB] opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 shadow-xs'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenLaptop(lap.id)}
                  className="text-left flex-1 flex flex-col rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  {/* Storefront-style 4:3 product image */}
                  <div className="aspect-[4/3] w-full bg-[#F8FAFC] border-b border-[#F1F5F9] overflow-hidden rounded-t-2xl">
                    <LaptopImage
                      chassisType={lap.chassisType}
                      customSrc={lap.customPhotos?.[0]}
                      code={lap.code}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-lg font-bold text-[#111827] group-hover:text-[#2563EB] transition-colors">
                          {lap.code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${statusColor}`}
                        >
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          {HEALTH_LABELS[lap.healthStatus]}
                        </span>
                      </div>

                      <div className="text-xs text-[#64748B] mt-1 truncate">
                        {LOCATION_LABELS[lap.locationKey]} · {USAGE_STATUS_LABELS[lap.usageStatus]} ·{' '}
                        {POWER_TIER_LABELS[lap.powerTier]} · ОЗУ {lap.ramGb || '—'} ГБ
                      </div>

                      <div className="text-[15px] font-semibold text-[#111827] mt-2 truncate">
                        {lap.model || 'Модель не указана'}
                      </div>

                      <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed mt-1.5">
                        {lap.summaryShort}
                      </p>
                      {hasDuplicateHost && (
                        <p className="text-[11px] font-medium text-amber-700 mt-1.5 truncate">
                          Дубль COMPUTERNAME: {lap.hostname}
                        </p>
                      )}
                      {lap.manualOverrideReason && lap.healthStatus !== lap.autoHealthStatus && (
                        <p className="text-[11px] text-[#B45309] mt-1.5 truncate">
                          Вручную: {lap.manualOverrideReason} (по отчёту: {HEALTH_LABELS[lap.autoHealthStatus]})
                        </p>
                      )}
                    </div>

                    {lap.identifyingMarks && (
                      <p className="text-[11px] text-[#64748B] truncate pt-1">
                        Приметы: {lap.identifyingMarks}
                      </p>
                    )}
                  </div>

                  {/* 4 Color-Coded Subsystem Icons Footer: Батарея, Диск, Система, Защита */}
                  <div className="px-4 py-3 border-t border-[#F1F5F9] grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums bg-[#FAFAFB] rounded-b-2xl">
                    {breakdown.cardNodes.map((node) => {
                      const k = node.key as 'battery' | 'disk' | 'system' | 'security';
                      const NodeIcon = CARD_NODE_ICONS[k];
                      const tone =
                        node.status === 'ok'
                          ? 'text-[#16A34A]'
                          : node.status === 'warn'
                            ? 'text-[#D97706]'
                            : 'text-[#DC2626]';
                      return (
                        <span
                          key={node.key}
                          title={`${CARD_NODE_SHORT_NAMES[k]}: ${node.humanSummary}`}
                          className={`inline-flex items-center justify-center gap-1 font-medium whitespace-nowrap ${tone}`}
                        >
                          <NodeIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{node.shortBadge}</span>
                        </span>
                      );
                    })}
                  </div>
                </button>

                {/* Hover Quick-Stats Popover */}
                <div className="hidden md:block opacity-0 pointer-events-none group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-3 right-3 bottom-[52px] z-20 bg-white border border-[#E5E7EB] rounded-xl shadow-lg p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#F1F5F9]">
                    <span className="text-xs font-mono font-bold text-[#111827]">{lap.code} · Быстрая сводка</span>
                    <span className={`text-[11px] font-semibold whitespace-nowrap ${verdictTone}`}>
                      {verdictLabel}
                    </span>
                  </div>
                  <div className="divide-y divide-[#F1F5F9] text-xs">
                    {breakdown.cardNodes.map((node: SubsystemDiagnostic) => {
                      const k = node.key as 'battery' | 'disk' | 'system' | 'security';
                      const NodeIcon = CARD_NODE_ICONS[k];
                      const tone =
                        node.status === 'ok'
                          ? 'text-[#16A34A]'
                          : node.status === 'warn'
                            ? 'text-[#D97706]'
                            : 'text-[#DC2626]';
                      const stText =
                        node.status === 'ok' ? 'Норма' : node.status === 'warn' ? 'Внимание' : 'Ремонт';
                      return (
                        <div key={node.key} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[#334155]">
                            <NodeIcon className={`w-3.5 h-3.5 shrink-0 ${tone}`} />
                            {CARD_NODE_SHORT_NAMES[k]}
                          </span>
                          <span className={`font-mono tabular-nums font-medium whitespace-nowrap ${tone}`}>
                            {node.shortBadge} · {stText}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-1.5 border-t border-[#F1F5F9] text-[11px] text-[#475569] leading-snug line-clamp-2">
                    {lap.summaryShort}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#64748B] border-b border-[#E5E7EB] bg-[#FAFAFB]">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Выбрать все в таблице"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="h-4 w-4 accent-[#2563EB] rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 font-medium">Номер</th>
                  <th className="py-3 px-3 font-medium">Локация</th>
                  <th className="py-3 px-3 font-medium">Использование</th>
                  <th className="py-3 px-3 font-medium">Состояние</th>
                  <th className="py-3 px-3 font-medium">Мощность</th>
                  <th className="py-3 px-3 font-medium">Модель / Приметы</th>
                  <th className="py-3 px-3 font-medium text-right">ОЗУ</th>
                  <th className="py-3 px-3 font-medium text-right">SSD</th>
                  <th className="py-3 px-4 font-medium text-right">АКБ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredAndSortedLaptops.map((lap) => {
                  const isChecked = selectedSet.has(lap.id);
                  const normHost = (lap.hostname || '').trim().toUpperCase();
                  const hasDuplicateHost = Boolean(normHost && duplicateHostSet.has(normHost));
                  return (
                    <tr
                      key={lap.id}
                      onClick={() => onOpenLaptop(lap.id)}
                      className={`cursor-pointer transition-colors ${
                        isChecked ? 'bg-blue-50/40 hover:bg-blue-50/70' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td
                        className="py-3 pl-4 pr-2 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Выбрать ${lap.code}`}
                          checked={isChecked}
                          onChange={() => toggleSelect(lap.id)}
                          className="h-4 w-4 accent-[#2563EB] rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#111827] whitespace-nowrap">
                        {lap.code}
                      </td>
                      <td className="py-3 px-3 text-[#475569] whitespace-nowrap">
                        {LOCATION_LABELS[lap.locationKey]}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Использование ${lap.code}`}
                          value={lap.usageStatus}
                          onChange={(e) =>
                            onSaveLaptop(lap.id, { usageStatus: e.target.value as UsageStatus })
                          }
                          className="px-2 py-1 text-xs bg-white border border-[#E5E7EB] rounded-lg text-[#111827]"
                        >
                          <option value="active">В работе</option>
                          <option value="reserve">В резерве</option>
                          <option value="repair">В ремонте</option>
                        </select>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Состояние ${lap.code}`}
                          value={lap.healthStatus}
                          onChange={(e) => {
                            const next = e.target.value as HealthStatus;
                            onSaveLaptop(lap.id, {
                              healthStatus: next,
                              manualOverrideReason:
                                next === lap.autoHealthStatus
                                  ? ''
                                  : `Выбрано вручную (${HEALTH_LABELS[next]})`,
                            });
                          }}
                          className={`px-2 py-1 text-xs font-medium bg-white border border-[#E5E7EB] rounded-lg ${
                            lap.healthStatus === 'green'
                              ? 'text-[#16A34A]'
                              : lap.healthStatus === 'yellow'
                                ? 'text-[#D97706]'
                                : 'text-[#DC2626]'
                          }`}
                        >
                          <option value="green">Готов к уроку</option>
                          <option value="yellow">Внимание</option>
                          <option value="red">Нужен ремонт</option>
                        </select>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#475569] whitespace-nowrap">
                        {POWER_TIER_LABELS[lap.powerTier]}
                      </td>
                      <td className="py-3 px-3 min-w-[200px]">
                        <div className="text-[#111827] truncate max-w-xs">{lap.model || '—'}</div>
                        {hasDuplicateHost ? (
                          <div className="text-xs font-medium text-amber-700 truncate max-w-xs">
                            Дубль ПК: {lap.hostname}
                          </div>
                        ) : lap.identifyingMarks ? (
                          <div className="text-xs text-[#64748B] truncate max-w-xs">
                            {lap.identifyingMarks}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {lap.ramGb || '—'} ГБ
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {lap.ssdFreeGb || '—'} ГБ
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {lap.batteryWearPct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sticky Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="sticky bottom-4 z-20 bg-white/95 backdrop-blur-xs border border-[#CBD5E1] rounded-2xl shadow-lg p-3.5 sm:px-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
              <CheckSquare className="w-4 h-4 text-[#2563EB]" />
              <span>Выбрано ноутбуков: {selectedIds.length}</span>
              <span className="text-xs font-normal text-[#64748B]">
                ({selectedWithHostnameCount} с агентом)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#64748B] hover:text-[#111827] rounded-lg hover:bg-[#F3F4F6] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Снять выделение
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#F1F5F9]">
            {/* Move branch */}
            <div className="inline-flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl px-2.5 py-1">
              <span className="text-xs text-[#64748B] whitespace-nowrap">Филиал:</span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkMoveLocation('pobeda')}
                className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-[#EFF6FF] hover:text-[#1D4ED8] border border-[#E5E7EB] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                На Победу
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => handleBulkMoveLocation('mongora')}
                className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-[#EFF6FF] hover:text-[#1D4ED8] border border-[#E5E7EB] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                На Монгору
              </button>
            </div>

            {/* Change usage status */}
            <div className="inline-flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl px-2.5 py-1">
              <span className="text-xs text-[#64748B] whitespace-nowrap">Статус:</span>
              <select
                aria-label="Массово сменить статус использования"
                value=""
                disabled={bulkBusy}
                onChange={(e) => {
                  const val = e.target.value as UsageStatus | '';
                  if (val) void handleBulkUsageStatus(val);
                }}
                className="px-2 py-1 text-xs font-medium bg-white border border-[#E5E7EB] rounded-lg text-[#111827] disabled:opacity-50"
              >
                <option value="">Выбрать...</option>
                <option value="active">В работе</option>
                <option value="reserve">В резерве</option>
                <option value="repair">В ремонте</option>
              </select>
            </div>

            {/* Send group command */}
            <div className="inline-flex flex-wrap items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl px-2.5 py-1 sm:ml-auto">
              <select
                aria-label="Выбор групповой команды"
                value={bulkCommand}
                disabled={bulkBusy}
                onChange={(e) => setBulkCommand(e.target.value as CommandType)}
                className="px-2 py-1 text-xs font-medium bg-white border border-[#E5E7EB] rounded-lg text-[#111827] max-w-[230px]"
              >
                {SAFE_COMMANDS_META.map((c) => (
                  <option key={c.type} value={c.type}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkBusy || selectedWithHostnameCount === 0}
                onClick={handleBulkSendCommand}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Отправить ({selectedWithHostnameCount})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
