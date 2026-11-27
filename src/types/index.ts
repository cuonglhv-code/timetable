/**
 * TypeScript interfaces for all data structures in the timetable system.
 * @module types/index
 */

export interface Centre {
  id: string;
  name: string;
  address: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Room {
  id: string;
  centreId: string;
  name: string;
  capacity: number | null;
  isActive: boolean;
}

export interface Course {
  id: string;
  name: string;
  category: string;
  colorHex: string | null;
  totalSessions: number | null;
}

export interface Teacher {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface ClassSession {
  id: string;
  className: string;
  courseId: string;
  teacherId: string;
  centreId: string;
  roomId: string;
  date: Date;
  startTime: string;
  endTime: string;
  notes: string | null;
  sessionNumber: number | null;
  testType: string | null;
  examDownloadUrl: string | null;
  lmsUrl: string | null;
  isPublished?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClassSessionWithRelations extends ClassSession {
  course: Course;
  teacher: Teacher;
  centre: Centre;
  room: Room;
}

export interface TimeSlot {
  hour: number;
  minute: number;
  label: string;
}

export interface ConflictCheck {
  hasConflict: boolean;
  conflictingSession?: ClassSessionWithRelations;
  conflictType: 'room' | 'teacher' | 'none';
}

export interface FilterOptions {
  centreId?: string;
  teacherId?: string;
  courseId?: string;
  searchQuery?: string;
}
