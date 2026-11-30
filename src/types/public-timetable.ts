/**
 * Strict, read-only public Data Transfer Objects (DTOs) for the Jaxtina
 * OpenTimetables-style public timetable.
 *
 * SECURITY CONTRACT — FORBIDDEN FIELDS (NEVER EXPOSE IN ANY PUBLIC DTO):
 * - ClassSession: `notes`, `examDownloadUrl`, `lmsUrl`, `createdAt`, `updatedAt`
 * - Teacher: `email`, `phone`, `isActive`
 * - Room: `isActive`
 * - Centre: `address`, `createdAt`, `updatedAt`
 * - ClassOpeningPlan: all fields (`minStudents`, `currentStudents`, `status`, etc.)
 * - AuditLog: all fields
 * - User: all fields (`email`, `password`, `role`, `lastLogin`, etc.)
 *
 * @module types/public-timetable
 */

/**
 * Single source of truth for the maximum inclusive span (in days) allowed
 * on public timetable queries, routes, and client hooks.
 */
export const MAX_PUBLIC_DATE_RANGE_DAYS = 31;

export interface PublicCentreDTO {
  id: string;
  name: string;
}

export interface PublicRoomDTO {
  id: string;
  centreId: string;
  name: string;
  capacity: number | null;
}

export interface PublicCourseDTO {
  id: string;
  name: string;
  category: string;
  colorHex: string | null;
  totalSessions: number | null;
}

export interface PublicTeacherDTO {
  id: string;
  name: string;
}

export interface PublicSessionDTO {
  id: string;
  className: string;
  date: string; // YYYY-MM-DD (UTC)
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  seriesId: string | null;
  sessionNumber: number | null;
  testType: string | null;
  course: PublicCourseDTO;
  teacher: PublicTeacherDTO;
  centre: PublicCentreDTO;
  room: PublicRoomDTO;
}

export interface PublicFilterOptions {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  centreId?: string;
  roomId?: string;
  courseId?: string;
  teacherId?: string;
  className?: string;
}

