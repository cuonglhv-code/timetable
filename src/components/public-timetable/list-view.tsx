'use client';

import { useState } from 'react';
import { ArrowUpDown, Calendar, Clock, DoorOpen, User } from 'lucide-react';
import type { PublicSessionDTO } from '@/types/public-timetable';

interface ListViewProps {
  sessions: PublicSessionDTO[];
  isLoading: boolean;
  onSelectSession: (session: PublicSessionDTO) => void;
  lang: 'en' | 'vi';
}

export function ListView({
  sessions,
  isLoading,
  onSelectSession,
  lang,
}: ListViewProps) {
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  if (isLoading) {
    return (
      <div
        className="rounded-xl border p-8 text-center text-sm"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        {lang === 'vi' ? 'Đang tải danh sách buổi học...' : 'Loading sessions...'}
      </div>
    );
  }

  const sorted = [...sessions].sort((a, b) => {
    const cmp =
      a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);
    return sortOrder === 'asc' ? cmp : -cmp;
  });

  return (
    <div
      className="rounded-xl border overflow-hidden"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div
        className="px-4 py-2.5 border-b flex items-center justify-between"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-glass)' }}
      >
        <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          {sorted.length} {lang === 'vi' ? 'buổi học' : 'sessions'}
        </span>
        <button
          type="button"
          onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border"
          style={{
            borderColor: 'var(--border-default)',
            color: 'var(--text-primary)',
            background: 'var(--bg-surface)',
          }}
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          {sortOrder === 'asc'
            ? lang === 'vi'
              ? 'Sớm nhất trước'
              : 'Earliest first'
            : lang === 'vi'
              ? 'Muộn nhất trước'
              : 'Latest first'}
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          {lang === 'vi'
            ? 'Không có buổi học nào phù hợp bộ lọc.'
            : 'No sessions match the selected filters.'}
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {sorted.map((session) => {
            const color = session.course.colorHex || '#e8a020';
            return (
              <button
                key={session.id}
                type="button"
                onClick={() => onSelectSession(session)}
                className="w-full text-left px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors hover:opacity-90"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="w-1.5 h-10 rounded-full flex-shrink-0 mt-0.5"
                    style={{ background: color }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {session.className}
                      </span>
                      {session.testType && (
                        <span
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                          style={{
                            background: 'var(--bg-glass)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {session.testType.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <div
                      className="text-xs truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {session.course.name} · {session.centre.name}
                    </div>
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs flex-shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {session.date}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {session.startTime}–{session.endTime}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <DoorOpen className="w-3.5 h-3.5" />
                    {session.room.name}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />
                    {session.teacher.name}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

