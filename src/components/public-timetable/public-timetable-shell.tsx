'use client';

import { useState } from 'react';
import { addDays, startOfWeek, format } from 'date-fns';
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  List,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import {
  usePublicTimetable,
  usePublicTimetableFilters,
} from '@/hooks/use-public-timetable';
import { useLanguage } from '@/providers/language-provider';
import { LanguageToggle } from '@/components/ui/language-toggle';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import {
  FilterSidebar,
  type SelectedPublicFilters,
} from './filter-sidebar';
import { LegendBar, type LegendSelection } from './legend-bar';
import { WeekGrid } from './week-grid';
import { ListView } from './list-view';
import { LanesView } from './lanes-view';
import { ActivityDetailModal } from './activity-detail-modal';
import type { PublicSessionDTO } from '@/types/public-timetable';

type PublicViewMode = 'week' | 'list' | 'lanes';

export function PublicTimetableShell() {
  const { lang } = useLanguage();
  const [viewMode, setViewMode] = useState<PublicViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [focusedDay, setFocusedDay] = useState<string | undefined>(undefined);
  const [filters, setFilters] = useState<SelectedPublicFilters>({});
  const [activeLegend, setActiveLegend] = useState<LegendSelection>(null);
  const [selectedSession, setSelectedSession] =
    useState<PublicSessionDTO | null>(null);

  const weekStart = startOfWeek(anchorDate, { weekStartsOn: 1 });
  const weekEnd = addDays(weekStart, 6);
  const from = formatDate(weekStart);
  const to = formatDate(weekEnd);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const { data: filtersData, isLoading: filtersLoading } =
    usePublicTimetableFilters();
  const {
    data: timetableData,
    isLoading: sessionsLoading,
    error: sessionsError,
  } = usePublicTimetable({
    from,
    to,
    centreId: filters.centreId,
    roomId: filters.roomId,
    courseId: filters.courseId,
    teacherId: filters.teacherId,
    className: filters.className,
  });

  const rawSessions = timetableData?.sessions ?? [];

  // Apply programme (Course.category) and legend isolation client-side
  const programmeFiltered = filters.programme
    ? rawSessions.filter((s) => s.course.category === filters.programme)
    : rawSessions;

  const visibleSessions = activeLegend
    ? programmeFiltered.filter((s) =>
        activeLegend.kind === 'course'
          ? s.course.id === activeLegend.value
          : s.testType === activeLegend.value,
      )
    : programmeFiltered;

  const laneRooms = (filtersData?.rooms ?? []).filter(
    (r) =>
      (!filters.centreId || r.centreId === filters.centreId) &&
      (!filters.roomId || r.id === filters.roomId),
  );
  const laneTeachers = (filtersData?.teachers ?? []).filter(
    (t) => !filters.teacherId || t.id === filters.teacherId,
  );
  const laneMode: 'room' | 'teacher' = filters.teacherId ? 'teacher' : 'room';

  const handleJumpDate = (isoDate: string) => {
    if (!isoDate) return;
    const [y, m, d] = isoDate.split('-').map(Number);
    if (!y || !m || !d) return;
    setAnchorDate(new Date(y, m - 1, d));
    setFocusedDay(undefined);
  };

  const buildExportUrl = () => {
    const qs = new URLSearchParams();
    qs.set('from', focusedDay ?? from);
    qs.set('to', focusedDay ?? to);
    if (filters.centreId) qs.set('centreId', filters.centreId);
    if (filters.roomId) qs.set('roomId', filters.roomId);
    const effectiveCourseId =
      activeLegend?.kind === 'course' ? activeLegend.value : filters.courseId;
    if (effectiveCourseId) qs.set('courseId', effectiveCourseId);
    if (filters.teacherId) qs.set('teacherId', filters.teacherId);
    if (filters.className) qs.set('className', filters.className);
    return `/api/timetable/public/export?${qs.toString()}`;
  };

  const handleExport = () => {
    if (visibleSessions.length === 0) return;
    window.open(buildExportUrl(), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-app)' }}>
      {/* Public Header — no admin links, no auth controls */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          background: 'var(--bg-header)',
          backdropFilter: 'blur(20px)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="flex items-center justify-center w-8 h-8 rounded-md flex-shrink-0"
              style={{
                background: 'var(--brand-primary)',
                boxShadow: 'var(--shadow-glow)',
              }}
            >
              <BookOpen className="w-4 h-4" style={{ color: '#0e0d0b' }} />
            </div>
            <div>
              <h1
                className="text-sm sm:text-base font-bold leading-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {lang === 'vi'
                  ? 'Jaxtina — Thời khóa biểu công khai'
                  : 'Jaxtina Public Timetable'}
              </h1>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {lang === 'vi'
                  ? 'Tra cứu lịch học chỉ đọc'
                  : 'Read-only class schedule'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-5">
          {/* Left Filter Sidebar */}
          <FilterSidebar
            filtersData={filtersData}
            isLoading={filtersLoading}
            selected={filters}
            onChange={(next) => {
              setFilters(next);
              setActiveLegend(null);
            }}
            onClear={() => {
              setFilters({});
              setActiveLegend(null);
            }}
            lang={lang}
          />

          {/* Right Timetable Workspace */}
          <section className="space-y-4 min-w-0">
            {/* Toolbar: Week/Day Picker & View Switcher */}
            <div
              className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {/* Week & Day Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={lang === 'vi' ? 'Tuần trước' : 'Previous week'}
                  onClick={() => {
                    setAnchorDate((d) => addDays(d, -7));
                    setFocusedDay(undefined);
                  }}
                  className="p-1.5 rounded-lg border"
                  style={{
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-glass)',
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(new Date());
                    setFocusedDay(undefined);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold"
                  style={{
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-glass)',
                  }}
                >
                  {lang === 'vi' ? 'Hôm nay' : 'Today'}
                </button>

                <button
                  type="button"
                  aria-label={lang === 'vi' ? 'Tuần sau' : 'Next week'}
                  onClick={() => {
                    setAnchorDate((d) => addDays(d, 7));
                    setFocusedDay(undefined);
                  }}
                  className="p-1.5 rounded-lg border"
                  style={{
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-glass)',
                  }}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <span
                  className="text-xs sm:text-sm font-semibold px-1"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {format(weekStart, 'dd MMM')} – {format(weekEnd, 'dd MMM yyyy')}
                </span>

                <input
                  type="date"
                  aria-label={lang === 'vi' ? 'Chọn ngày' : 'Jump to date'}
                  value={from}
                  onChange={(e) => handleJumpDate(e.target.value)}
                  className="field text-xs py-1 px-2 w-auto"
                />

                {/* Day filter within week */}
                <select
                  aria-label={lang === 'vi' ? 'Lọc theo ngày' : 'Filter by day'}
                  value={focusedDay ?? ''}
                  onChange={(e) => setFocusedDay(e.target.value || undefined)}
                  className="field text-xs py-1 px-2 w-auto"
                >
                  <option value="">
                    {lang === 'vi' ? 'Cả tuần (T2–CN)' : 'Full week (Mon–Sun)'}
                  </option>
                  {weekDays.map((day) => {
                    const iso = formatDate(day);
                    return (
                      <option key={iso} value={iso}>
                        {format(day, 'EEE dd/MM')}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* View Switcher & Export */}
              <div className="flex items-center gap-2">
                <div
                  className="inline-flex rounded-lg border p-0.5"
                  style={{
                    borderColor: 'var(--border-default)',
                    background: 'var(--bg-glass)',
                  }}
                >
                  <ViewTabButton
                    active={viewMode === 'week'}
                    onClick={() => setViewMode('week')}
                    icon={<CalendarDays className="w-3.5 h-3.5" />}
                    label={lang === 'vi' ? 'Tuần' : 'Week'}
                  />
                  <ViewTabButton
                    active={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    icon={<List className="w-3.5 h-3.5" />}
                    label={lang === 'vi' ? 'Danh sách' : 'List'}
                  />
                  <ViewTabButton
                    active={viewMode === 'lanes'}
                    onClick={() => setViewMode('lanes')}
                    icon={<Columns3 className="w-3.5 h-3.5" />}
                    label={lang === 'vi' ? 'Làn' : 'Lanes'}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleExport}
                  disabled={visibleSessions.length === 0 || sessionsLoading}
                  title={
                    visibleSessions.length === 0
                      ? lang === 'vi'
                        ? 'Không có buổi học để xuất'
                        : 'No sessions to export'
                      : lang === 'vi'
                        ? 'Xuất file CSV'
                        : 'Export CSV'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-glass)',
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Xuất CSV' : 'Export CSV'}</span>
                </button>
              </div>
            </div>

            {/* Legend */}
            <LegendBar
              sessions={programmeFiltered}
              activeLegend={activeLegend}
              onSelect={setActiveLegend}
              lang={lang}
            />

            {/* Error State */}
            {sessionsError && (
              <div
                className="rounded-xl border p-4 text-sm"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: '#ef4444',
                  color: '#ef4444',
                }}
              >
                {sessionsError instanceof Error
                  ? sessionsError.message
                  : 'Failed to load timetable'}
              </div>
            )}

            {/* Active View */}
            {viewMode === 'week' && (
              <WeekGrid
                weekStart={weekStart}
                focusedDay={focusedDay}
                sessions={visibleSessions}
                isLoading={sessionsLoading}
                onSelectSession={setSelectedSession}
                lang={lang}
              />
            )}
            {viewMode === 'list' && (
              <ListView
                sessions={
                  focusedDay
                    ? visibleSessions.filter((s) => s.date === focusedDay)
                    : visibleSessions
                }
                isLoading={sessionsLoading}
                onSelectSession={setSelectedSession}
                lang={lang}
              />
            )}
            {viewMode === 'lanes' && (
              <LanesView
                weekStart={weekStart}
                focusedDay={focusedDay}
                sessions={visibleSessions}
                rooms={laneRooms}
                teachers={laneTeachers}
                laneMode={laneMode}
                isLoading={sessionsLoading}
                onSelectSession={setSelectedSession}
                lang={lang}
              />
            )}
          </section>
        </div>
      </main>

      <ActivityDetailModal
        session={selectedSession}
        onClose={() => setSelectedSession(null)}
        lang={lang}
      />
    </div>
  );
}

function ViewTabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all"
      style={{
        backgroundColor: active ? 'var(--brand-primary)' : 'transparent',
        color: active ? '#0e0d0b' : 'var(--text-secondary)',
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
