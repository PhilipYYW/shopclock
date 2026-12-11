import { useMemo, useState } from 'react';
import { CalendarCog, CheckCheck, ChevronLeft, Search } from 'lucide-react';
import type { AttendanceRecord, DayConfig, Employee } from '../types/attendance';
import {
  calculateRecordHours,
  formatMinutesToHours,
  getDayKind,
  isWorkedStatus,
  parseDateISO,
  STATUS_MAP
} from '../utils/attendanceEngine';

interface DayRosterViewProps {
  dateStr: string;
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  dayOverrides: Record<string, DayConfig>;
  onBack: () => void;
  onEditEmployeeRecord: (employee: Employee) => void;
  onBatchFillStandard: (dateStr: string) => void;
  onOpenDayOverride: () => void;
}

type RosterFilter = 'all' | 'day' | 'night' | 'unlogged' | 'alerts';

export function DayRosterView({
  dateStr,
  employees,
  records,
  dayOverrides,
  onBack,
  onEditEmployeeRecord,
  onBatchFillStandard,
  onOpenDayOverride
}: DayRosterViewProps) {
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [search, setSearch] = useState('');

  const dayInfo = getDayKind(dateStr, dayOverrides);
  const dt = parseDateISO(dateStr);
  const formattedDate = dt.toLocaleDateString('en-CA', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });

  const activeEmployees = useMemo(() => {
    // Include inactive employees only if they already have a logged record on this date
    return employees.filter((emp) => emp.active || Boolean(records[`${dateStr}__${emp.id}`]));
  }, [employees, records, dateStr]);

  const unloggedCount = activeEmployees.filter(
    (emp) => emp.active && !records[`${dateStr}__${emp.id}`]
  ).length;

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeEmployees.filter((emp) => {
      const rec = records[`${dateStr}__${emp.id}`];
      const effectiveShift = rec ? rec.shift : emp.defaultShift;

      if (q) {
        const hay = `${emp.employeeId} ${emp.name} ${emp.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (filter === 'day') return effectiveShift === 'day';
      if (filter === 'night') return effectiveShift === 'night';
      if (filter === 'unlogged') return !rec;
      if (filter === 'alerts') {
        if (!rec) return false;
        return rec.status !== 'present';
      }
      return true;
    });
  }, [activeEmployees, records, dateStr, search, filter]);

  const ruleText = dayInfo.isHoliday
    ? `${dayInfo.holidayName || 'Weekend / Holiday'} — All worked hours count as Holiday OT.`
    : dayInfo.isFriday
    ? 'Friday Schedule — Day Shift (06:00–14:00, >8h OT). No regular Night Shift (Night = 100% OT).'
    : 'Weekday Schedule — Day 06:00–14:00 (8h) · Night 14:00–00:00 (10h) · No unpaid lunch.';

  return (
    <>
      <div className="card roster-header">
        <div className="roster-top-row">
          <button type="button" className="back-btn" onClick={onBack}>
            <ChevronLeft size={16} /> Calendar
          </button>

          <button type="button" className="icon-btn" onClick={onOpenDayOverride}>
            <CalendarCog size={16} />
            Day Type
          </button>
        </div>

        <div className="date-banner">
          <h2>{formattedDate}</h2>
        </div>

        <div className={`rule-banner ${dayInfo.isHoliday ? 'holiday' : ''}`}>
          <span>{ruleText}</span>
        </div>

        {unloggedCount > 0 && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => onBatchFillStandard(dateStr)}
          >
            <CheckCheck size={18} />
            Fill Standard Shifts ({unloggedCount} Unlogged)
          </button>
        )}
      </div>

      <div className="search-box">
        <Search size={16} />
        <input
          type="search"
          className="input-field"
          placeholder="Search by ID, name, or department..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="filter-scroll">
        {(
          [
            ['all', `All (${activeEmployees.length})`],
            ['day', 'Day Shift'],
            ['night', 'Night Shift'],
            ['unlogged', `Unlogged (${unloggedCount})`],
            ['alerts', 'Alerts / OT / Leave']
          ] as [RosterFilter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`chip ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="roster-list">
        {filteredEmployees.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
            No matching employees found.
          </div>
        ) : (
          filteredEmployees.map((emp) => {
            const rec = records[`${dateStr}__${emp.id}`];
            const hours = rec ? calculateRecordHours(rec, dayInfo) : null;
            const statusMeta = rec ? STATUS_MAP[rec.status] : null;
            const shiftLabel = (rec ? rec.shift : emp.defaultShift) === 'day' ? 'DAY' : 'NIGHT';

            return (
              <button
                key={emp.id}
                type="button"
                className={`emp-card ${!rec ? 'unlogged' : ''}`}
                onClick={() => onEditEmployeeRecord(emp)}
              >
                <div className="emp-left">
                  <div className="emp-id-row">
                    <span className="emp-id-badge mono">{emp.employeeId}</span>
                    <span className="emp-name">{emp.name}</span>
                  </div>
                  <div className="emp-meta">
                    <span>{emp.department}</span>
                    <span>·</span>
                    <span className="mono">{shiftLabel}</span>
                    {rec && isWorkedStatus(rec.status) && (
                      <>
                        <span>·</span>
                        <span className="mono">
                          {rec.clockIn}–{rec.clockOut}
                        </span>
                      </>
                    )}
                  </div>
                  {rec?.notes ? (
                    <div
                      style={{
                        fontSize: '11px',
                        color: 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      Note: {rec.notes}
                    </div>
                  ) : null}
                </div>

                <div className="emp-right">
                  {rec && statusMeta ? (
                    <>
                      <span className={`pill ${statusMeta.tone}`}>
                        {statusMeta.shortLabel}
                        {rec.lateMinutes > 0 ? ` ${rec.lateMinutes}m` : ''}
                      </span>
                      {hours && isWorkedStatus(rec.status) ? (
                        <span className="emp-hours mono">
                          {hours.regularMinutes > 0
                            ? `${formatMinutesToHours(hours.regularMinutes)} Reg`
                            : ''}
                          {hours.regularMinutes > 0 && hours.totalOvertimeMinutes > 0 ? ' · ' : ''}
                          {hours.totalOvertimeMinutes > 0
                            ? `+${formatMinutesToHours(hours.totalOvertimeMinutes)} OT`
                            : ''}
                          {hours.regularMinutes === 0 && hours.totalOvertimeMinutes === 0
                            ? '0h'
                            : ''}
                          {hours.meals > 0
                            ? ` · ${hours.meals} meal${hours.meals > 1 ? 's' : ''}`
                            : ''}
                        </span>
                      ) : (
                        <span className="emp-hours">Non-worked</span>
                      )}
                    </>
                  ) : (
                    <span className="pill slate">Tap to Log</span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </>
  );
}
