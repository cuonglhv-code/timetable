import type { Role } from './authorization';

export const MANAGEMENT_ROLES: readonly Role[] = [
  'CENTRAL_ADMIN',
  'CENTRE_MANAGER',
  'ACADEMIC_SUPERVISOR',
];

export function isManagementRole(role: string): boolean {
  return (MANAGEMENT_ROLES as readonly string[]).includes(role);
}

export function canSchedule(role: string): boolean {
  return isManagementRole(role);
}

export function canViewWorkload(role: string): boolean {
  return isManagementRole(role);
}

export function canViewTeacherContacts(role: string): boolean {
  return isManagementRole(role);
}

export function canViewAuditLog(role: string): boolean {
  return role === 'CENTRAL_ADMIN';
}
