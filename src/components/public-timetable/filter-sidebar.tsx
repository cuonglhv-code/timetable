'use client';

import { Filter, RotateCcw } from 'lucide-react';
import type { PublicFiltersResponse } from '@/hooks/use-public-timetable';

export interface SelectedPublicFilters {
  programme?: string;
  courseId?: string;
  centreId?: string;
  roomId?: string;
  className?: string;
  teacherId?: string;
}

interface FilterSidebarProps {
  filtersData?: PublicFiltersResponse;
  isLoading: boolean;
  selected: SelectedPublicFilters;
  onChange: (next: SelectedPublicFilters) => void;
  onClear: () => void;
  lang: 'en' | 'vi';
}

export function FilterSidebar({
  filtersData,
  isLoading,
  selected,
  onChange,
  onClear,
  lang,
}: FilterSidebarProps) {
  const programmes = Array.from(
    new Set((filtersData?.courses ?? []).map((c) => c.category).filter(Boolean)),
  ).sort();

  const availableCourses = (filtersData?.courses ?? []).filter(
    (c) => !selected.programme || c.category === selected.programme,
  );

  const availableRooms = (filtersData?.rooms ?? []).filter(
    (r) => !selected.centreId || r.centreId === selected.centreId,
  );

  const hasAnyFilter = Boolean(
    selected.programme ||
      selected.courseId ||
      selected.centreId ||
      selected.roomId ||
      selected.className ||
      selected.teacherId,
  );

  const labels = {
    title: lang === 'vi' ? 'Bộ lọc' : 'Filters',
    clear: lang === 'vi' ? 'Xóa lọc' : 'Clear all',
    programme: lang === 'vi' ? 'Chương trình (Programme)' : 'Programme',
    allProgrammes: lang === 'vi' ? 'Tất cả chương trình' : 'All programmes',
    module: lang === 'vi' ? 'Khóa học (Module)' : 'Module / Course',
    allModules: lang === 'vi' ? 'Tất cả khóa học' : 'All courses',
    zone: lang === 'vi' ? 'Cơ sở (Zone)' : 'Centre / Zone',
    allZones: lang === 'vi' ? 'Tất cả cơ sở' : 'All centres',
    location: lang === 'vi' ? 'Phòng học (Location)' : 'Room / Location',
    allLocations: lang === 'vi' ? 'Tất cả phòng' : 'All rooms',
    classGroup: lang === 'vi' ? 'Lớp học (Class)' : 'Class',
    allClasses: lang === 'vi' ? 'Tất cả lớp' : 'All classes',
    teacher: lang === 'vi' ? 'Giáo viên (Teacher)' : 'Teacher',
    allTeachers: lang === 'vi' ? 'Tất cả giáo viên' : 'All teachers',
  };

  return (
    <aside
      className="rounded-xl border p-4 space-y-4 h-fit"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4" style={{ color: 'var(--brand-primary)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {labels.title}
          </h2>
        </div>
        {hasAnyFilter && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-md transition-colors"
            style={{ color: 'var(--text-secondary)', background: 'var(--bg-glass)' }}
          >
            <RotateCcw className="w-3 h-3" />
            {labels.clear}
          </button>
        )}
      </div>

      <div className="space-y-3">
        {/* Programme (Course.category) */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {labels.programme}
          </label>
          <select
            aria-label={labels.programme}
            disabled={isLoading}
            value={selected.programme ?? ''}
            onChange={(e) => {
              const programme = e.target.value || undefined;
              onChange({
                ...selected,
                programme,
                courseId: undefined,
              });
            }}
            className="field text-xs py-1.5 w-full"
          >
            <option value="">{labels.allProgrammes}</option>
            {programmes.map((prog) => (
              <option key={prog} value={prog}>
                {prog}
              </option>
            ))}
          </select>
        </div>

        {/* Module (Course) */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {labels.module}
          </label>
          <select
            aria-label={labels.module}
            disabled={isLoading}
            value={selected.courseId ?? ''}
            onChange={(e) =>
              onChange({
                ...selected,
                courseId: e.target.value || undefined,
              })
            }
            className="field text-xs py-1.5 w-full"
          >
            <option value="">{labels.allModules}</option>
            {availableCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Zone (Centre) */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {labels.zone}
          </label>
          <select
            aria-label={labels.zone}
            disabled={isLoading}
            value={selected.centreId ?? ''}
            onChange={(e) => {
              const centreId = e.target.value || undefined;
              onChange({
                ...selected,
                centreId,
                roomId: undefined,
              });
            }}
            className="field text-xs py-1.5 w-full"
          >
            <option value="">{labels.allZones}</option>
            {(filtersData?.centres ?? []).map((centre) => (
              <option key={centre.id} value={centre.id}>
                {centre.name}
              </option>
            ))}
          </select>
        </div>

        {/* Location (Room) */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {labels.location}
          </label>
          <select
            aria-label={labels.location}
            disabled={isLoading}
            value={selected.roomId ?? ''}
            onChange={(e) =>
              onChange({
                ...selected,
                roomId: e.target.value || undefined,
              })
            }
            className="field text-xs py-1.5 w-full"
          >
            <option value="">{labels.allLocations}</option>
            {availableRooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
                {room.capacity ? ` (${room.capacity})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Class */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {labels.classGroup}
          </label>
          <select
            aria-label={labels.classGroup}
            disabled={isLoading}
            value={selected.className ?? ''}
            onChange={(e) =>
              onChange({
                ...selected,
                className: e.target.value || undefined,
              })
            }
            className="field text-xs py-1.5 w-full"
          >
            <option value="">{labels.allClasses}</option>
            {(filtersData?.classes ?? []).map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>
        </div>

        {/* Teacher (name only) */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {labels.teacher}
          </label>
          <select
            aria-label={labels.teacher}
            disabled={isLoading}
            value={selected.teacherId ?? ''}
            onChange={(e) =>
              onChange({
                ...selected,
                teacherId: e.target.value || undefined,
              })
            }
            className="field text-xs py-1.5 w-full"
          >
            <option value="">{labels.allTeachers}</option>
            {(filtersData?.teachers ?? []).map((teacher) => (
              <option key={teacher.id} value={teacher.id}>
                {teacher.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </aside>
  );
}

