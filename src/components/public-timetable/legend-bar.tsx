'use client';

import { X } from 'lucide-react';
import type { PublicCourseDTO, PublicSessionDTO } from '@/types/public-timetable';

export type LegendSelection =
  | { kind: 'course'; value: string }
  | { kind: 'testType'; value: string }
  | null;

interface LegendBarProps {
  sessions: PublicSessionDTO[];
  activeLegend: LegendSelection;
  onSelect: (next: LegendSelection) => void;
  lang: 'en' | 'vi';
}

const TEST_TYPE_LABELS: Record<string, { en: string; vi: string; color: string }> = {
  MINI_TEST: { en: 'Mini Test', vi: 'Kiểm tra ngắn', color: '#38bdf8' },
  MID_TEST: { en: 'Mid-Term Test', vi: 'Kiểm tra giữa kỳ', color: '#f59e0b' },
  FINAL_TEST: { en: 'Final Test', vi: 'Kiểm tra cuối kỳ', color: '#ef4444' },
};

export function LegendBar({
  sessions,
  activeLegend,
  onSelect,
  lang,
}: LegendBarProps) {
  const courseMap = new Map<string, PublicCourseDTO>();
  const testTypes = new Set<string>();

  for (const s of sessions) {
    if (!courseMap.has(s.course.id)) {
      courseMap.set(s.course.id, s.course);
    }
    if (s.testType) {
      testTypes.add(s.testType);
    }
  }

  const courses = Array.from(courseMap.values());
  if (courses.length === 0 && testTypes.size === 0) {
    return null;
  }

  return (
    <div
      className="rounded-xl border px-3 py-2.5 flex flex-wrap items-center gap-2"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <span className="text-xs font-semibold mr-1" style={{ color: 'var(--text-muted)' }}>
        {lang === 'vi' ? 'Chú giải:' : 'Legend:'}
      </span>

      {courses.map((course) => {
        const isActive =
          activeLegend?.kind === 'course' && activeLegend.value === course.id;
        return (
          <button
            key={course.id}
            type="button"
            onClick={() =>
              onSelect(isActive ? null : { kind: 'course', value: course.id })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all"
            style={{
              borderColor: isActive
                ? course.colorHex || 'var(--brand-primary)'
                : 'var(--border-default)',
              backgroundColor: isActive ? 'var(--bg-glass-hover)' : 'var(--bg-glass)',
              color: 'var(--text-primary)',
              opacity: activeLegend && !isActive ? 0.55 : 1,
            }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ background: course.colorHex || '#e8a020' }}
            />
            <span>{course.name}</span>
          </button>
        );
      })}

      {Array.from(testTypes).map((tt) => {
        const meta = TEST_TYPE_LABELS[tt] ?? {
          en: tt,
          vi: tt,
          color: '#a78bfa',
        };
        const isActive =
          activeLegend?.kind === 'testType' && activeLegend.value === tt;
        return (
          <button
            key={tt}
            type="button"
            onClick={() =>
              onSelect(isActive ? null : { kind: 'testType', value: tt })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all"
            style={{
              borderColor: isActive ? meta.color : 'var(--border-default)',
              backgroundColor: isActive ? 'var(--bg-glass-hover)' : 'var(--bg-glass)',
              color: 'var(--text-primary)',
              opacity: activeLegend && !isActive ? 0.55 : 1,
            }}
          >
            <span
              className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
              style={{ background: meta.color }}
            />
            <span>{lang === 'vi' ? meta.vi : meta.en}</span>
          </button>
        );
      })}

      {activeLegend && (
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium ml-auto"
          style={{
            color: 'var(--text-secondary)',
            background: 'var(--bg-glass)',
          }}
        >
          <X className="w-3 h-3" />
          {lang === 'vi' ? 'Bỏ lọc chú giải' : 'Clear'}
        </button>
      )}
    </div>
  );
}
