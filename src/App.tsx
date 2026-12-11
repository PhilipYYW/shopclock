import { useEffect, useState } from 'react';
import { BarChart3, CalendarDays, Cloud, CloudOff, Moon, RefreshCw, Sun, Users } from 'lucide-react';
import { AttendanceEditorSheet } from './components/AttendanceEditorSheet';
import { CalendarView } from './components/CalendarView';
import { DayOverrideSheet } from './components/DayOverrideSheet';
import { DayRosterView } from './components/DayRosterView';
import { EmployeeScheduleView } from './components/EmployeeScheduleView';
import { EmployeeImportSheet } from './components/EmployeeImportSheet';
import { applyImportPlan, type ImportPlan } from './utils/employeeImport';
import { EmployeesView } from './components/EmployeesView';
import { SummaryView } from './components/SummaryView';
import { SyncSheet } from './components/SyncSheet';
import type { AttendanceRecord, AttendanceStatus, DayConfig, Employee, ThemeMode } from './types/attendance';
import { createDefaultRecordForEmployee, getDayKind } from './utils/attendanceEngine';
import {
  loadAppState,
  loadThemeMode,
  SAMPLE_EMPLOYEES,
  saveAppState,
  saveThemeMode,
  type PersistedState
} from './utils/storage';
import { useCloudSync } from './utils/useCloudSync';

const SAMPLE_IDS = SAMPLE_EMPLOYEES.map((e) => e.id);

type MainTab = 'calendar' | 'summary' | 'crew';

export function App() {
  const [state, setState] = useState<PersistedState>(() => loadAppState());
  const [theme, setTheme] = useState<ThemeMode>(() => loadThemeMode());

  const now = new Date();
  const [viewYear, setViewYear] = useState<number>(now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(now.getMonth());
  const [activeTab, setActiveTab] = useState<MainTab>('calendar');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [showDayOverride, setShowDayOverride] = useState(false);
  const [scheduleEmployee, setScheduleEmployee] = useState<Employee | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showSync, setShowSync] = useState(false);
  const sync = useCloudSync(state, setState, setToast);

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveThemeMode(theme);
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const changeMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const jumpToday = () => {
    const current = new Date();
    setViewYear(current.getFullYear());
    setViewMonth(current.getMonth());
  };

  const handleSaveRecord = (record: AttendanceRecord) => {
    setState((prev) => ({
      ...prev,
      records: {
        ...prev.records,
        [record.id]: record
      }
    }));
    setEditingEmployee(null);
    setToast('Attendance saved');
  };

  const handleDeleteRecord = (recordId: string) => {
    setState((prev) => {
      const nextRecords = { ...prev.records };
      delete nextRecords[recordId];
      return { ...prev, records: nextRecords };
    });
    setEditingEmployee(null);
    setToast('Record cleared');
  };

  const handleBatchFillStandard = (dateStr: string) => {
    const dayInfo = getDayKind(dateStr, state.dayOverrides);
    let added = 0;

    setState((prev) => {
      const nextRecords = { ...prev.records };
      for (const emp of prev.employees) {
        if (!emp.active) continue;
        const key = `${dateStr}__${emp.id}`;
        if (!nextRecords[key]) {
          nextRecords[key] = createDefaultRecordForEmployee(dateStr, emp, dayInfo);
          added += 1;
        }
      }
      return { ...prev, records: nextRecords };
    });

    if (added > 0) {
      setToast(`Filled standard shift for ${added} crew`);
    }
  };

  const handleSaveDayOverride = (dateStr: string, config: DayConfig | null) => {
    setState((prev) => {
      const next = { ...prev.dayOverrides };
      if (!config) {
        delete next[dateStr];
      } else {
        next[dateStr] = config;
      }
      return { ...prev, dayOverrides: next };
    });
    setShowDayOverride(false);
    setToast('Day schedule updated');
  };

  const handleSaveEmployee = (emp: Employee) => {
    setState((prev) => {
      const exists = prev.employees.some((e) => e.id === emp.id);
      const employees = exists
        ? prev.employees.map((e) => (e.id === emp.id ? emp : e))
        : [...prev.employees, emp];
      return { ...prev, employees };
    });
    setToast('Employee saved');
  };

  const handleDeleteEmployee = (id: string) => {
    setState((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== id)
    }));
    setToast('Employee removed');
  };

  const handleImportEmployees = (plan: ImportPlan, removeSamples: boolean) => {
    setState((prev) => ({ ...prev, employees: applyImportPlan(prev.employees, plan, removeSamples) }));
    const removed = removeSamples ? plan.removableSamples.length : 0;
    setToast(
      `Imported: ${plan.counts.new} new, ${plan.counts.update} updated` +
        (removed ? `, ${removed} samples removed` : '')
    );
    setImportOpen(false);
  };

  const openSchedule = (emp: Employee) => {
    setEditingEmployee(null);
    setScheduleEmployee(emp);
  };

  /** Applies (or clears, when status is null) a leave/status for one employee on one day. */
  const handleScheduleApply = (emp: Employee, dateStr: string, status: AttendanceStatus | null) => {
    const key = `${dateStr}__${emp.id}`;
    setState((prev) => {
      const nextRecords = { ...prev.records };
      if (status === null) {
        delete nextRecords[key];
      } else {
        const dayInfo = getDayKind(dateStr, prev.dayOverrides);
        const base = nextRecords[key] ?? createDefaultRecordForEmployee(dateStr, emp, dayInfo);
        nextRecords[key] = {
          ...base,
          status,
          unpaidBreakMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeOverrideMinutes: null,
          updatedAt: new Date().toISOString()
        };
      }
      return { ...prev, records: nextRecords };
    });
  };

  const handleJumpFromMatrix = (dateStr: string) => {
    const [y, m] = dateStr.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
    setActiveTab('calendar');
    setSelectedDate(dateStr);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-badge mono">SC</div>
          <div>
            <div className="brand-title">ShopClock</div>
            <div className="brand-sub">SEM | Delta</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className={`icon-btn sync-btn ${sync.status}`}
            aria-label="Cloud sync"
            onClick={() => setShowSync(true)}
          >
            {sync.status === 'syncing' ? (
              <RefreshCw size={16} className="spin" />
            ) : sync.status === 'synced' ? (
              <Cloud size={16} />
            ) : (
              <CloudOff size={16} />
            )}
            <span>
              {!sync.signedIn
                ? 'Sign in'
                : sync.status === 'synced' || sync.status === 'syncing'
                ? 'Synced'
                : 'Offline'}
            </span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Toggle light/dark theme"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      {toast && <div className="toast">{toast}</div>}

      <main className="app-main">
        {activeTab === 'calendar' && !selectedDate && (
          <CalendarView
            year={viewYear}
            monthIndex={viewMonth}
            employees={state.employees}
            records={state.records}
            dayOverrides={state.dayOverrides}
            onChangeMonth={changeMonth}
            onJumpToday={jumpToday}
            onSelectDate={(d) => setSelectedDate(d)}
          />
        )}

        {activeTab === 'calendar' && selectedDate && (
          <DayRosterView
            dateStr={selectedDate}
            employees={state.employees}
            records={state.records}
            dayOverrides={state.dayOverrides}
            onBack={() => setSelectedDate(null)}
            onEditEmployeeRecord={(emp) => setEditingEmployee(emp)}
            onBatchFillStandard={handleBatchFillStandard}
            onOpenDayOverride={() => setShowDayOverride(true)}
          />
        )}

        {activeTab === 'summary' && (
          <SummaryView
            year={viewYear}
            monthIndex={viewMonth}
            employees={state.employees}
            records={state.records}
            dayOverrides={state.dayOverrides}
            onChangeMonth={changeMonth}
            onJumpToDate={handleJumpFromMatrix}
            onRestoreBackup={(restored) => setState(restored)}
            onNotify={(msg) => setToast(msg)}
          />
        )}

        {activeTab === 'crew' && (
          <EmployeesView
            employees={state.employees}
            records={state.records}
            onOpenSchedule={openSchedule}
            onSaveEmployee={handleSaveEmployee}
            onDeleteEmployee={handleDeleteEmployee}
            onOpenImport={() => setImportOpen(true)}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        <button
          type="button"
          className={`nav-item ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => {
            if (activeTab === 'calendar' && selectedDate) {
              setSelectedDate(null);
            } else {
              setActiveTab('calendar');
            }
          }}
        >
          <CalendarDays size={20} />
          <span>{selectedDate && activeTab === 'calendar' ? 'Calendar' : 'Calendar'}</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'summary' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('summary');
          }}
        >
          <BarChart3 size={20} />
          <span>Summary</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'crew' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('crew');
          }}
        >
          <Users size={20} />
          <span>Crew</span>
        </button>
      </nav>

      {selectedDate && editingEmployee && (
        <AttendanceEditorSheet
          dateStr={selectedDate}
          employee={editingEmployee}
          existingRecord={state.records[`${selectedDate}__${editingEmployee.id}`]}
          dayOverrides={state.dayOverrides}
          records={state.records}
          onOpenSchedule={openSchedule}
          onClose={() => setEditingEmployee(null)}
          onSave={handleSaveRecord}
          onDelete={handleDeleteRecord}
        />
      )}

      {importOpen && (
        <EmployeeImportSheet
          employees={state.employees}
          records={state.records}
          sampleIds={SAMPLE_IDS}
          onImport={handleImportEmployees}
          onClose={() => setImportOpen(false)}
        />
      )}

      {scheduleEmployee && (
        <EmployeeScheduleView
          employee={state.employees.find((e) => e.id === scheduleEmployee.id) ?? scheduleEmployee}
          records={state.records}
          dayOverrides={state.dayOverrides}
          initialYear={selectedDate ? Number(selectedDate.slice(0, 4)) : viewYear}
          initialMonthIndex={selectedDate ? Number(selectedDate.slice(5, 7)) - 1 : viewMonth}
          onApply={(dateStr, status) => handleScheduleApply(scheduleEmployee, dateStr, status)}
          onClose={() => setScheduleEmployee(null)}
        />
      )}

      {showSync && (
        <SyncSheet sync={sync} onClose={() => setShowSync(false)} onNotify={(m) => setToast(m)} />
      )}

      {selectedDate && showDayOverride && (
        <DayOverrideSheet
          dateStr={selectedDate}
          currentConfig={state.dayOverrides[selectedDate]}
          onClose={() => setShowDayOverride(false)}
          onSave={(cfg) => handleSaveDayOverride(selectedDate, cfg)}
        />
      )}
    </div>
  );
}

export default App;
