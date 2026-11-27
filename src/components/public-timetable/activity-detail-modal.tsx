'use client';

import {
  X,
  BookOpen,
  User,
  Building2,
  DoorOpen,
  Calendar,
  Clock,
  Hash,
  Award,
} from 'lucide-react';
import type { PublicSessionDTO } from '@/types/public-timetable';

interface ActivityDetailModalProps {
  session: PublicSessionDTO | null;
  onClose: () => void;
  lang: 'en' | 'vi';
}

export function ActivityDetailModal({
  session,
  onClose,
  lang,
}: ActivityDetailModalProps) {
  if (!session) return null;

  const accent = session.course.colorHex || '#e8a020';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={session.className}
    >
      <div
        className="w-full max-w-md rounded-2xl border shadow-xl overflow-hidden"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full" style={{ background: accent }} />

        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className="inline-block text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full mb-1.5"
                style={{
                  backgroundColor: 'var(--bg-glass)',
                  color: 'var(--text-secondary)',
                }}
              >
                {session.course.category}
              </span>
              <h3
                className="text-lg font-bold leading-snug"
                style={{ color: 'var(--text-primary)' }}
              >
                {session.className}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'vi' ? 'Đóng' : 'Close'}
              className="p-1.5 rounded-lg transition-colors"
              style={{
                color: 'var(--text-muted)',
                backgroundColor: 'var(--bg-glass)',
              }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2.5 text-sm">
            <DetailRow
              icon={<BookOpen className="w-4 h-4" />}
              label={lang === 'vi' ? 'Khóa học' : 'Course'}
              value={session.course.name}
            />
            <DetailRow
              icon={<User className="w-4 h-4" />}
              label={lang === 'vi' ? 'Giáo viên' : 'Teacher'}
              value={session.teacher.name}
            />
            <DetailRow
              icon={<Building2 className="w-4 h-4" />}
              label={lang === 'vi' ? 'Cơ sở' : 'Centre'}
              value={session.centre.name}
            />
            <DetailRow
              icon={<DoorOpen className="w-4 h-4" />}
              label={lang === 'vi' ? 'Phòng học' : 'Room'}
              value={
                session.room.capacity
                  ? `${session.room.name} (${session.room.capacity} seats)`
                  : session.room.name
              }
            />
            <DetailRow
              icon={<Calendar className="w-4 h-4" />}
              label={lang === 'vi' ? 'Ngày' : 'Date'}
              value={session.date}
            />
            <DetailRow
              icon={<Clock className="w-4 h-4" />}
              label={lang === 'vi' ? 'Giờ học' : 'Time'}
              value={`${session.startTime} – ${session.endTime}`}
            />
            {session.sessionNumber !== null && (
              <DetailRow
                icon={<Hash className="w-4 h-4" />}
                label={lang === 'vi' ? 'Buổi số' : 'Session'}
                value={
                  session.course.totalSessions
                    ? `${session.sessionNumber} / ${session.course.totalSessions}`
                    : String(session.sessionNumber)
                }
              />
            )}
            {session.testType && (
              <DetailRow
                icon={<Award className="w-4 h-4" />}
                label={lang === 'vi' ? 'Bài kiểm tra' : 'Assessment'}
                value={session.testType.replace(/_/g, ' ')}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1 border-b last:border-b-0" style={{ borderColor: 'var(--border-subtle)' }}>
      <span className="inline-flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
        {icon}
        {label}
      </span>
      <span className="text-xs font-semibold text-right" style={{ color: 'var(--text-primary)' }}>
        {value}
      </span>
    </div>
  );
}
