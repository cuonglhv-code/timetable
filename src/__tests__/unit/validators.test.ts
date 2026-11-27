import { describe, it, expect } from 'vitest';
import { sessionSchema } from '@/lib/validators';

const BASE_SESSION = {
  className: 'IELTS Achiever 1 — Group A',
  courseId: 'course-1',
  teacherId: 'teacher-1',
  centreId: 'centre-1',
  roomId: 'room-1',
  date: '2026-11-27',
  startTime: '18:00',
  endTime: '20:00',
};

describe('sessionSchema time range validation', () => {
  it('fails validation when endTime is earlier than startTime', () => {
    const result = sessionSchema.safeParse({
      ...BASE_SESSION,
      startTime: '18:00',
      endTime: '17:00',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'End time must be after start time',
      );
      expect(result.error.issues[0]?.path).toEqual(['endTime']);
    }
  });

  it('fails validation when endTime is equal to startTime', () => {
    const result = sessionSchema.safeParse({
      ...BASE_SESSION,
      startTime: '18:00',
      endTime: '18:00',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        'End time must be after start time',
      );
      expect(result.error.issues[0]?.path).toEqual(['endTime']);
    }
  });

  it('passes validation when endTime is later than startTime', () => {
    const result = sessionSchema.safeParse({
      ...BASE_SESSION,
      startTime: '18:00',
      endTime: '18:30',
    });

    expect(result.success).toBe(true);
  });

  it('passes validation for a valid full session with optional fields', () => {
    const result = sessionSchema.safeParse({
      ...BASE_SESSION,
      notes: 'Bring practice test booklet',
      sessionNumber: 3,
      testType: 'MINI_TEST',
      examDownloadUrl: 'https://jaxtina.edu/exams/mini-test.pdf',
      lmsUrl: 'https://lms.jaxtina.com/tests/mini-test',
    });

    expect(result.success).toBe(true);
  });
});

