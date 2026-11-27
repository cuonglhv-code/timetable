'use client';

import { format, addDays } from 'date-fns';
import { generateTimeSlots, timeToMinutes, formatDate } from '@/lib/utils';
import type { PublicSessionDTO } from '@/types/public-timetable';

const START_HOUR = 8;
const END_HOUR = 21;
const SLOT_HEIGHT = 52;

interface WeekGridProps {
  weekStart: Date;
  focusedDay?: string; // optional YYYY-MM-DD to show a single day
  sessions: PublicSessionDTO[];
  isLoading: boolean;
  onSelectSession: (session: PublicSessionDTO) => void;
  lang: 'en' | 'vi';
}

export function WeekGrid({
  weekStart,
  focusedDay,
  sessions,
  isLoading,
  onSelectSession,
  lang,
}: WeekGridProps) {
  const allDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const days = focusedDay
    ? allDays.filter((d) => formatDate(d) === focusedDay)
    : allDays;
  const visibleDays = days.length > 0 ? days : allDays;
  const slots = generateTimeSlots(START_HOUR, END_HOUR);
  const gridHeight = slots.length * SLOT_HEIGHT;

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
        {lang === 'vi' ? 'Đang tải thời khóa biểu...' : 'Loading timetable...'}
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border overflow-x-auto"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className={visibleDays.length === 1 ? 'min-w-[420px]' : 'min-w-[820px]'}>
        {/* Day headers */}
        <div
          className="grid border-b"
          style={{
            gridTemplateColumns: `68px repeat(${visibleDays.length}, minmax(0, 1fr))`,
            borderColor: 'var(--border-subtle)',
            background: 'var(--bg-glass)',
          }}
        >
          <div className="p-2.5 text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
            {lang === 'vi' ? 'Giờ' : 'Time'}
          </div>
          {visibleDays.map((day) => {
            const iso = formatDate(day);
            const isToday = iso === formatDate(new Date());
            return (
              <div
                key={iso}
                className="p-2.5 text-center border-l"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div
                  className="text-xs font-semibold"
                  style={{
                    color: isToday ? 'var(--brand-primary)' : 'var(--text-primary)',
                  }}
                >
                  {format(day, 'EEE')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {format(day, 'dd/MM')}
                </div>
              </div>
            );
          })}
        </div>

        {/* Time grid */}
        <div
          className="grid relative"
          style={{
            gridTemplateColumns: `68px repeat(${visibleDays.length}, minmax(0, 1fr))`,
            height: `${gridHeight}px`,
          }}
        >
          {/* Time labels */}
          <div className="relative">
            {slots.map((slot, idx) => (
              <div
                key={slot.label}
                className="absolute left-0 right-0 px-2 text-[11px] font-medium border-t"
                style={{
                  top: `${idx * SLOT_HEIGHT}px`,
                  height: `${SLOT_HEIGHT}px`,
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {slot.label}
              </div>
            ))}
          </div>

          {/* Day columns */}
          {visibleDays.map((day) => {
            const iso = formatDate(day);
            const daySessions = sessions.filter((s) => s.date === iso);

            return (
              <div
                key={iso}
                className="relative border-l"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {slots.map((slot, idx) => (
                  <div
                    key={slot.label}
                    className="absolute left-0 right-0 border-t"
                    style={{
                      top: `${idx * SLOT_HEIGHT}px`,
                      height: `${SLOT_HEIGHT}px`,
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                ))}

                {daySessions.map((session) => {
                  const startMin = Math.max(
                    START_HOUR * 60,
                    timeToMinutes(session.startTime),
                  );
                  const endMin = Math.min(
                    (END_HOUR + 1) * 60,
                    timeToMinutes(session.endTime),
                  );
                  const top = ((startMin - START_HOUR * 60) / 60) * SLOT_HEIGHT;
                  const height = Math.max(
                    28,
                    ((endMin - startMin) / 60) * SLOT_HEIGHT - 2,
                  );
                  const color = session.course.colorHex || '#e8a020';

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => onSelectSession(session)}
                      className="absolute left-1 right-1 rounded-lg px-2 py-1 text-left overflow-hidden border transition-transform hover:scale-[1.01] focus:outline-none"
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: color,
                        borderLeftWidth: '4px',
                      }}
                    >
                      <div
                        className="text-[11px] font-bold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {session.className}
                      </div>
                      <div
                        className="text-[10px] truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {session.startTime}–{session.endTime} · {session.room.name}
                      </div>
                      {height >= 48 && (
                        <div
                          className="text-[10px] truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {session.course.name} · {session.teacher.name}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
