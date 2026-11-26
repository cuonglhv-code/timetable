import { describe, it, expect } from 'vitest';
import {
  canSchedule,
  canViewWorkload,
  canViewTeacherContacts,
  canViewAuditLog,
} from '@/lib/auth/roles';

const ROLES = ['CENTRAL_ADMIN', 'CENTRE_MANAGER', 'ACADEMIC_SUPERVISOR', 'TEACHER', 'CONTRACTOR'];

describe('role predicates', () => {
  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', true],
    ['ACADEMIC_SUPERVISOR', true],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canSchedule(%s) is %s', (role, expected) => {
    expect(canSchedule(role)).toBe(expected);
  });

  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', true],
    ['ACADEMIC_SUPERVISOR', true],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canViewWorkload(%s) is %s', (role, expected) => {
    expect(canViewWorkload(role)).toBe(expected);
  });

  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', true],
    ['ACADEMIC_SUPERVISOR', true],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canViewTeacherContacts(%s) is %s', (role, expected) => {
    expect(canViewTeacherContacts(role)).toBe(expected);
  });

  it.each([
    ['CENTRAL_ADMIN', true],
    ['CENTRE_MANAGER', false],
    ['ACADEMIC_SUPERVISOR', false],
    ['TEACHER', false],
    ['CONTRACTOR', false],
  ])('canViewAuditLog(%s) is %s', (role, expected) => {
    expect(canViewAuditLog(role)).toBe(expected);
  });

  it('covers every known role without throwing', () => {
    for (const role of ROLES) {
      expect(typeof canSchedule(role)).toBe('boolean');
      expect(typeof canViewAuditLog(role)).toBe('boolean');
    }
  });
});
