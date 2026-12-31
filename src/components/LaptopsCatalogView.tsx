import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BatteryCharging,
  Check,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Edit3,
  ExternalLink,
  HardDrive,
  Laptop,
  LayoutGrid,
  List,
  MapPin,
  Scale,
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
  type SchoolLocation,
  type SchoolSettings,
  type SoftwareProfile,
  type UsageStatus,
} from '../types';
import { buildLaptopDiagnosticsBreakdown, type SubsystemDiagnostic } from '../lib/diagnostics';
import { getLaptopPowerScore, getPowerScoreTone } from '../lib/powerAndSoftware';
import type { LocationStatItem, SortOption } from '../lib/syncHelpers';
import { HoverTooltip } from './HoverTooltip';
import { LaptopImage } from './LaptopImage';
import { ModelsCompareTab } from './ModelsCompareTab';
import { SoftwareCheckTab } from './SoftwareCheckTab';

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
  locations: SchoolLocation[];
  locationStats: LocationStatItem[];
  allActiveLaptops: LaptopRecord[];
  activeLaptopsCount: number;
  filteredAndSortedLaptops: LaptopRecord[];
  settings: SchoolSettings;
  customSoftwareProfiles: SoftwareProfile[];
  onSaveCustomProfile: (profile: SoftwareProfile) => Promise<void>;
  onDeleteCustomProfile: (profileId: string) => Promise<void>;
  onUpdateLocation: (loc: SchoolLocation, updates: { name: string; address: string; description: string }) => Promise<void>;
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
  locations,
  locationStats,
  allActiveLaptops,
  activeLaptopsCount,
  filteredAndSortedLaptops,
  settings,
  customSoftwareProfiles,
  onSaveCustomProfile,
  onDeleteCustomProfile,
  onUpdateLocation,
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
  const [activeTab, setActiveTab] = useState<'catalog' | 'models' | 'software'>('catalog');
  const [editingLocId, setEditingLocId] = useState<string | null>(null);
  const [locForm, setLocForm] = useState({ name: '', address: '', description: '' });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCommand, setBulkCommand] = useState<CommandType>('collect_report_now');
  const [bulkBusy, setBulkBusy] = useState(false);

  const startEditLocation = (loc: SchoolLocation) => {
    setEditingLocId(loc.id);
    setLocForm({ name: loc.name, address: loc.address, description: loc.description });
  };

  const saveEditLocation = async (loc: SchoolLocation) => {
    if (!locForm.name.trim()) return;
    await onUpdateLocation(loc, {
      name: locForm.name.trim(),
      address: locForm.address.trim(),
      description: locForm.description.trim(),
    });
    setEditingLocId(null);
  };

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
      {/* 3-tab section switcher */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E5E7EB] rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
            activeTab === 'catalog'
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
          }`}
        >
          <Laptop className="w-4 h-4 shrink-0" />
          Каталог и филиалы
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('models')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
            activeTab === 'models'
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
          }`}
        >
          <Scale className="w-4 h-4 shrink-0" />
          Модели и сравнение
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('software')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
            activeTab === 'software'
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] hover:bg-[#F3F4F6] hover:text-[#111827]'
          }`}
        >
          <Cpu className="w-4 h-4 shrink-0" />
          Проверка под программу
        </button>
      </div>

      {activeTab === 'models' ? (
        <ModelsCompareTab
          laptops={allActiveLaptops}
          onOpenLaptop={onOpenLaptop}
          onFilterByModel={(modelQuery) => {
            onLocFilterChange('all');
            onHealthFilterChange('all');
            onUsageFilterChange('all');
            onPowerFilterChange('all');
            onSearchQueryChange(modelQuery);
            setActiveTab('catalog');
          }}
        />
      ) : activeTab === 'software' ? (
        <SoftwareCheckTab
          laptops={allActiveLaptops}
          customProfiles={customSoftwareProfiles}
          onSaveCustomProfile={onSaveCustomProfile}
          onDeleteCustomProfile={onDeleteCustomProfile}
          onOpenLaptop={onOpenLaptop}
        />
      ) : (
        <>
      {/* Two-location overview & inline editing cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {locationStats.map((st) => {
          const isSelected = locFilter === st.key;
          const locMeta = locations.find((l) => l.locationKey === st.key);
          const isEditing = Boolean(locMeta && editingLocId === locMeta.id);
          const otherLoc: LocationKey = st.key === 'pobeda' ? 'mongora' : 'pobeda';
          const branchProblems = allActiveLaptops.filter(
            (l) => l.locationKey === st.key && (l.healthStatus !== 'green' || l.usageStatus === 'repair'),
          );

          return (
            <div
              key={st.key}
              className={`bg-white rounded-2xl p-5 border transition-all flex flex-col ${
                isSelected
                  ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20'
                  : 'border-[#E5E7EB] hover:border-[#CBD5E1]'
              }`}
            >
              {isEditing && locMeta ? (
                <div className="space-y-2.5">
                  <input
                    value={locForm.name}
                    onChange={(e) => setLocForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                    placeholder="Название филиала"
                  />
                  <input
                    value={locForm.address}
                    onChange={(e) => setLocForm((p) => ({ ...p, address: e.target.value }))}
                    className="w-full px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                    placeholder="Адрес или кабинет"
                  />
                  <input
                    value={locForm.description}
                    onChange={(e) => setLocForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
                    placeholder="Заметка для координаторов"
                  />
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void saveEditLocation(locMeta)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2563EB] text-white text-xs font-medium rounded-lg hover:bg-[#1D4ED8]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Сохранить
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingLocId(null)}
                      className="px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#111827]"
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onLocFilterChange(isSelected ? 'all' : st.key)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-sm font-semibold text-[#111827] flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-[#2563EB] shrink-0" />
                        <span>{st.name}</span>
                        {isSelected && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB]">
                            выбран
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#64748B] mt-1 truncate">
                        {locMeta?.address || 'Адрес не указан'}
                        {locMeta?.description ? ` · ${locMeta.description}` : ''}
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-1">
                        В работе {st.active} · В резерве {st.reserve} · В ремонте {st.repair}
                      </div>
                    </button>

                    <div className="flex items-start gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-2xl font-mono font-semibold text-[#111827] tabular-nums leading-none">
                          {st.total}
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-1">всего</div>
                      </div>
                      {locMeta && (
                        <button
                          type="button"
                          onClick={() => startEditLocation(locMeta)}
                          className="p-1.5 text-[#64748B] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg transition-colors"
                          title="Редактировать адрес и заметку филиала"
                          aria-label={`Редактировать ${st.name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 font-medium">
                      <span className="text-[#16A34A] tabular-nums">Готовы {st.ready}</span>
                      <span className="text-[#D97706] tabular-nums">Внимание {st.attention}</span>
                      <span className="text-[#DC2626] tabular-nums">Ремонт {st.broken}</span>
                    </div>
                    <div className="text-[#64748B] tabular-nums">
                      Сильные {st.strong} · Средние {st.medium} · Слабые {st.weak}
                    </div>
                  </div>

                  {isSelected && branchProblems.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#F1F5F9] space-y-1.5">
                      <div className="text-[11px] font-medium text-[#64748B]">
                        Требуют внимания ({branchProblems.length}):
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                        {branchProblems.map((lap) => (
                          <div key={lap.id} className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => onOpenLaptop(lap.id)}
                              className="font-mono font-semibold text-[#111827] hover:text-[#2563EB] truncate"
                            >
                              {lap.code}{' '}
                              <span
                                className={`font-sans font-normal ${
                                  lap.healthStatus === 'red' ? 'text-[#DC2626]' : 'text-[#D97706]'
                                }`}
                              >
                                · {HEALTH_LABELS[lap.healthStatus]}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onSaveLaptop(lap.id, { locationKey: otherLoc })}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-[#475569] hover:text-[#111827] bg-[#F8FAFC] hover:bg-[#E5E7EB] rounded-md shrink-0"
                              title={`Перенести на ${LOCATION_LABELS[otherLoc]}`}
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              На {LOCATION_LABELS[otherLoc]}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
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

                      <div className="text-xs text-[#64748B] mt-1 truncate flex items-center gap-1.5 flex-wrap">
                        <span>{LOCATION_LABELS[lap.locationKey]} · {USAGE_STATUS_LABELS[lap.usageStatus]}</span>
                        {(() => {
                          const p = getLaptopPowerScore(lap);
                          const t = getPowerScoreTone(p.total);
                          return (
                            <span
                              title={`CPU ${p.cpuScore}/40 · GPU ${p.gpuScore}/35 · ОЗУ ${p.ramScore}/25`}
                              className={`font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded border tabular-nums ${t.bg} ${t.text}`}
                            >
                              {p.total}/100
                            </span>
                          );
                        })()}
                        <span>· ОЗУ {lap.ramGb || '—'} ГБ</span>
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
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        {(() => {
                          const p = getLaptopPowerScore(lap);
                          const t = getPowerScoreTone(p.total);
                          return (
                            <span
                              title={`CPU ${p.cpuScore}/40 · GPU ${p.gpuScore}/35 · ОЗУ ${p.ramScore}/25`}
                              className={`inline-flex items-center gap-1 font-mono font-semibold px-2 py-0.5 rounded-md border tabular-nums ${t.bg} ${t.text}`}
                            >
                              {p.total}
                              <span className="font-sans font-normal text-[10px] opacity-80">
                                {POWER_TIER_LABELS[lap.powerTier]}
                              </span>
                            </span>
                          );
                        })()}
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
        </>
      )}
    </div>
  );
}
