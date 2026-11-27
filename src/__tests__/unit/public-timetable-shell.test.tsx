import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PublicTimetableShell } from '@/components/public-timetable/public-timetable-shell';
import { LanguageProvider } from '@/providers/language-provider';
import { ThemeProvider } from '@/providers/theme-provider';
import { formatDate } from '@/lib/utils';
import { startOfWeek } from 'date-fns';

vi.mock('@/components/ui/theme-toggle', () => ({
  ThemeToggle: () => <div data-testid="theme-toggle" />,
}));

vi.mock('@/components/ui/language-toggle', () => ({
  LanguageToggle: () => <div data-testid="language-toggle" />,
}));

const CURRENT_MONDAY = formatDate(startOfWeek(new Date(), { weekStartsOn: 1 }));

const MOCK_FILTERS = {
  centres: [{ id: 'c1', name: 'Jaxtina Cau Giay' }],
  rooms: [{ id: 'r1', centreId: 'c1', name: 'Room 301', capacity: 20 }],
  courses: [
    {
      id: 'co1',
      name: 'IELTS Achiever 1',
      category: 'IELTS',
      colorHex: '#e8a020',
      totalSessions: 24,
    },
  ],
  classes: ['IELTS Achiever 1 — Group A'],
  teachers: [{ id: 't1', name: 'Nguyen Van A' }],
};

const MOCK_SESSIONS = {
  sessions: [
    {
      id: 's1',
      className: 'IELTS Achiever 1 — Group A',
      date: CURRENT_MONDAY,
      startTime: '18:00',
      endTime: '20:00',
      seriesId: 'series-1',
      sessionNumber: 3,
      testType: 'MINI_TEST',
      course: MOCK_FILTERS.courses[0],
      teacher: { id: 't1', name: 'Nguyen Van A' },
      centre: { id: 'c1', name: 'Jaxtina Cau Giay' },
      room: { id: 'r1', centreId: 'c1', name: 'Room 301', capacity: 20 },
    },
  ],
  meta: {
    from: CURRENT_MONDAY,
    to: CURRENT_MONDAY,
    count: 1,
  },
};

function renderShell() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <LanguageProvider>
        <QueryClientProvider client={queryClient}>
          <PublicTimetableShell />
        </QueryClientProvider>
      </LanguageProvider>
    </ThemeProvider>,
  );
}

describe('PublicTimetableShell', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/timetable/public/filters')) {
          return new Response(JSON.stringify(MOCK_FILTERS), { status: 200 });
        }
        if (url.startsWith('/api/timetable/public')) {
          return new Response(JSON.stringify(MOCK_SESSIONS), { status: 200 });
        }
        throw new Error(`Unexpected fetch to internal or unknown URL: ${url}`);
      }),
    );
  });

  it('fetches only from public APIs and renders Week, List, and Lanes views without edit controls', async () => {
    renderShell();

    // Wait for session to appear in Week view
    await waitFor(() => {
      expect(screen.getAllByText('IELTS Achiever 1 — Group A').length).toBeGreaterThan(0);
    });

    // Verify no internal API endpoints were called
    const fetchCalls = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(fetchCalls.some((u) => u.startsWith('/api/timetable/public/filters'))).toBe(true);
    expect(fetchCalls.some((u) => u.startsWith('/api/timetable/public?'))).toBe(true);
    expect(fetchCalls.some((u) => u.startsWith('/api/sessions'))).toBe(false);
    expect(fetchCalls.some((u) => u.startsWith('/api/teachers'))).toBe(false);
    expect(fetchCalls.some((u) => u.startsWith('/api/search'))).toBe(false);

    // Switch to List view
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByText('1 sessions')).toBeDefined();

    // Switch to Lanes view
    fireEvent.click(screen.getByRole('button', { name: 'Lanes' }));
    expect(screen.getAllByText('Room 301').length).toBeGreaterThan(0);

    // Click session to open read-only detail modal
    fireEvent.click(screen.getByRole('button', { name: /IELTS Achiever 1 — Group A/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeDefined();
    expect(dialog.textContent).toContain('Nguyen Van A');
    expect(dialog.textContent).toContain('Jaxtina Cau Giay');
    expect(dialog.textContent).toContain('3 / 24');

    // No edit / delete / create / sensitive fields
    expect(screen.queryByRole('button', { name: /edit/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add session/i })).toBeNull();
    expect(dialog.textContent).not.toMatch(/notes/i);
    expect(dialog.textContent).not.toMatch(/lms/i);
    expect(dialog.textContent).not.toMatch(/exam/i);
  });
});
