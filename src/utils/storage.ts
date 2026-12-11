import type { AppBackupPayload, AttendanceRecord, DayConfig, Employee, ThemeMode } from '../types/attendance';

const STORAGE_KEY = 'shopclock_bc_metalshop_v1';
const THEME_KEY = 'shopclock_theme_v1';

export interface PersistedState {
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  dayOverrides: Record<string, DayConfig>;
}

export const SAMPLE_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    employeeId: 'MF-101',
    name: 'Marcus Vance',
    department: 'CNC Machining',
    defaultShift: 'day',
    active: true,
    createdAt: '2026-01-01T08:00:00.000Z'
  },
  {
    id: 'emp-2',
    employeeId: 'MF-102',
    name: 'Devon Patel',
    department: 'Welding & Fab',
    defaultShift: 'day',
    active: true,
    createdAt: '2026-01-01T08:00:00.000Z'
  },
  {
    id: 'emp-3',
    employeeId: 'MF-103',
    name: 'Liam Chen',
    department: 'Press Brake',
    defaultShift: 'day',
    active: true,
    createdAt: '2026-01-01T08:00:00.000Z'
  },
  {
    id: 'emp-4',
    employeeId: 'MF-104',
    name: 'Sarah Kowalski',
    department: 'Quality Control',
    defaultShift: 'day',
    active: true,
    createdAt: '2026-01-01T08:00:00.000Z'
  },
  {
    id: 'emp-5',
    employeeId: 'MF-201',
    name: 'Tyler Brooks',
    department: 'CNC Machining',
    defaultShift: 'night',
    active: true,
    createdAt: '2026-01-01T08:00:00.000Z'
  },
  {
    id: 'emp-6',
    employeeId: 'MF-202',
    name: 'Noah Tremblay',
    department: 'Welding & Fab',
    defaultShift: 'night',
    active: true,
    createdAt: '2026-01-01T08:00:00.000Z'
  }
];

export function loadAppState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        employees: SAMPLE_EMPLOYEES,
        records: {},
        dayOverrides: {}
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      employees: Array.isArray(parsed.employees) ? parsed.employees : SAMPLE_EMPLOYEES,
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      dayOverrides:
        parsed.dayOverrides && typeof parsed.dayOverrides === 'object' ? parsed.dayOverrides : {}
    };
  } catch {
    return {
      employees: SAMPLE_EMPLOYEES,
      records: {},
      dayOverrides: {}
    };
  }
}

export function saveAppState(state: PersistedState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function loadThemeMode(): ThemeMode {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === 'light' ? 'light' : 'dark';
}

export function saveThemeMode(theme: ThemeMode): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function createBackupPayload(state: PersistedState): AppBackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    employees: state.employees,
    records: state.records,
    dayOverrides: state.dayOverrides
  };
}

export function parseBackupPayload(jsonText: string): PersistedState {
  const parsed = JSON.parse(jsonText) as Partial<AppBackupPayload>;
  if (!parsed || !Array.isArray(parsed.employees) || typeof parsed.records !== 'object') {
    throw new Error('Invalid ShopClock backup JSON file.');
  }
  return {
    employees: parsed.employees,
    records: parsed.records ?? {},
    dayOverrides: parsed.dayOverrides ?? {}
  };
}
