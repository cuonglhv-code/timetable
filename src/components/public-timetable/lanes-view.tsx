'use client';

import { format, addDays } from 'date-fns';
import { formatDate } from '@/lib/utils';
import type {
  PublicRoomDTO,
  PublicSessionDTO,
  PublicTeacherDTO,
} from '@/types/public-timetable';

interface LanesViewProps {
  weekStart: Date;
  focusedDay?: string;
  sessions: PublicSessionDTO[];
  rooms: PublicRoomDTO[];
  teachers: PublicTeacherDTO[];
  laneMode: 'room' | 'teacher';
  isLoading: boolean;
  onSelectSession: (session: PublicSessionDTO) => void;
  lang: 'en' | 'vi';
}

export function LanesView({
  weekStart,
  focusedDay,
  sessions,
  rooms,
  teachers,
  laneMode,
  isLoading,
  onSelectSession,
  lang,
}: LanesViewProps) {
  const allDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const days = focusedDay
    ? allDays.filter((d) => formatDate(d) === focusedDay)
    : allDays;
  const visibleDays = days.length > 0 ? days : allDays;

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
        {lang === 'vi' ? 'Đang tải dạng làn...' : 'Loading lanes...'}
      </div>
    );
  }

  // Build lanes from filter list (or fallback to entities present in sessions)
  const lanes: Array<{ id: string; label: string }> =
    laneMode === 'teacher'
      ? (teachers.length > 0
          ? teachers
          : Array.from(
              new Map(sessions.map((s) => [s.teacher.id, s.teacher])).values(),
            )
        ).map((t) => ({ id: t.id, label: t.name }))
      : (rooms.length > 0
          ? rooms
          : Array.from(
              new Map(sessions.map((s) => [s.room.id, s.room])).values(),
            )
        ).map((r) => ({ id: r.id, label: r.name }));

  return (
    <div
      className="rounded-xl border overflow-x-auto"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className={visibleDays.length === 1 ? 'min-w-[420px]' : 'min-w-[820px]'}>
        {/* Header */}
        <div
          className="grid border-b"
          style={{
            gridTemplateColumns: `160px repeat(${visibleDays.length}, minmax(0, 1fr))`,
            borderColor: 'var(--border-subtle)',
            background: 'var(--bg-glass)',
          }}
        >
          <div className="p-2.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {laneMode === 'teacher'
              ? lang === 'vi'
                ? 'Giáo viên'
                : 'Teacher'
              : lang === 'vi'
                ? 'Phòng học'
                : 'Room'}
          </div>
          {visibleDays.map((day) => {
            const iso = formatDate(day);
            return (
              <div
                key={iso}
                className="p-2.5 text-center border-l"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {format(day, 'EEE')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {format(day, 'dd/MM')}
                </div>
              </div>
            );
          })}
        </div>

        {/* Lanes */}
        {lanes.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            {lang === 'vi' ? 'Không có dữ liệu hiển thị.' : 'No lanes available.'}
          </div>
        ) : (
          lanes.map((lane) => (
            <div
              key={lane.id}
              className="grid border-b last:border-b-0"
              style={{
                gridTemplateColumns: `160px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="p-2.5 text-xs font-semibold flex items-center"
                style={{ color: 'var(--text-primary)' }}
              >
                {lane.label}
              </div>

              {visibleDays.map((day) => {
                const iso = formatDate(day);
                const cellSessions = sessions
                  .filter(
                    (s) =>
                      s.date === iso &&
                      (laneMode === 'teacher'
                        ? s.teacher.id === lane.id
                        : s.room.id === lane.id),
                  )
                  .sort((a, b) => a.startTime.localeCompare(b.startTime));

                return (
                  <div
                    key={iso}
                    className="p-1.5 border-l space-y-1 min-h-[56px]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {cellSessions.map((session) => {
                      const color = session.course.colorHex || '#e8a020';
                      return (
                        <button
                          key={session.id}
                          type="button"
                          onClick={() => onSelectSession(session)}
                          className="w-full text-left rounded-md px-2 py-1 border text-[11px] transition-opacity hover:opacity-90"
                          style={{
                            borderColor: color,
                            borderLeftWidth: '3px',
                            backgroundColor: 'var(--bg-glass)',
                          }}
                        >
                          <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                            {session.startTime}–{session.endTime}
                          </div>
                          <div className="truncate" style={{ color: 'var(--text-secondary)' }}>
                            {session.className}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
