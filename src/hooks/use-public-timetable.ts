'use client';

import { useQuery } from '@tanstack/react-query';
import {
  MAX_PUBLIC_DATE_RANGE_DAYS,
  type PublicCentreDTO,
  type PublicCourseDTO,
  type PublicRoomDTO,
  type PublicSessionDTO,
  type PublicTeacherDTO,
} from '@/types/public-timetable';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface PublicTimetableResponse {
  sessions: PublicSessionDTO[];
  meta: {
    from: string;
    to: string;
    count: number;
  };
}

export interface PublicFiltersResponse {
  centres: PublicCentreDTO[];
  rooms: PublicRoomDTO[];
  courses: PublicCourseDTO[];
  classes: string[];
  teachers: PublicTeacherDTO[];
}

export interface PublicTimetableQueryParams {
  from: string;
  to: string;
  centreId?: string;
  roomId?: string;
  courseId?: string;
  teacherId?: string;
  className?: string;
}

export function isValidPublicDateRange(from: string, to: string): boolean {
  if (!DATE_REGEX.test(from) || !DATE_REGEX.test(to)) return false;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const start = new Date(Date.UTC(fy, fm - 1, fd));
  const end = new Date(Date.UTC(ty, tm - 1, td));
  if (
    start.getUTCFullYear() !== fy ||
    start.getUTCMonth() !== fm - 1 ||
    start.getUTCDate() !== fd ||
    end.getUTCFullYear() !== ty ||
    end.getUTCMonth() !== tm - 1 ||
    end.getUTCDate() !== td
  ) {
    return false;
  }
  const diffDays = (end.getTime() - start.getTime()) / MS_PER_DAY;
  return diffDays >= 0 && diffDays <= MAX_PUBLIC_DATE_RANGE_DAYS;
}

export function usePublicTimetableFilters() {
  return useQuery<PublicFiltersResponse>({
    queryKey: ['public-timetable-filters'],
    queryFn: async () => {
      const res = await fetch('/api/timetable/public/filters');
      if (!res.ok) {
        throw new Error('Failed to load public timetable filters');
      }
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function usePublicTimetable(params: PublicTimetableQueryParams) {
  const validRange = isValidPublicDateRange(params.from, params.to);

  return useQuery<PublicTimetableResponse>({
    queryKey: ['public-timetable', params],
    enabled: validRange,
    queryFn: async () => {
      if (!isValidPublicDateRange(params.from, params.to)) {
        throw new Error(`Date range must be valid and at most ${MAX_PUBLIC_DATE_RANGE_DAYS} days`);
      }

      const qs = new URLSearchParams();
      qs.set('from', params.from);
      qs.set('to', params.to);
      if (params.centreId) qs.set('centreId', params.centreId);
      if (params.roomId) qs.set('roomId', params.roomId);
      if (params.courseId) qs.set('courseId', params.courseId);
      if (params.teacherId) qs.set('teacherId', params.teacherId);
      if (params.className) qs.set('className', params.className);

      const res = await fetch(`/api/timetable/public?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to load public timetable');
      }
      return res.json();
    },
  });
}

