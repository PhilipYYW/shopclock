import { useState } from 'react';
import { AlertTriangle, CalendarRange, Trash2, X } from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, DayConfig, Employee, ShiftType } from '../types/attendance';
import {
  calculateRecordHours,
  computeSuggestedPenalties,
  createDefaultRecordForEmployee,
  formatMinutesToHours,
  getDayKind,
  isWorkedStatus,
  OT_REASON_LABELS,
  SHIFT_DEFINITIONS,
  STATUS_OPTIONS
} from '../utils/attendanceEngine';
import { allowanceOf, ALLOWANCE_LABELS, countStatusDays, type AllowanceKind } from '../utils/leave';

interface AttendanceEditorSheetProps {
  dateStr: string;
  employee: Employee;
  existingRecord?: AttendanceRecord;
  dayOverrides: Record<string, DayConfig>;
  records: Record<string, AttendanceRecord>;
  onOpenSchedule: (employee: Employee) => void;
  onClose: () => void;
  onSave: (record: AttendanceRecord) => void;
  onDelete: (recordId: string) => void;
}

const NOTE_PRESETS = ['Rush order OT', 'Traffic late', 'Left early', 'No paid break', 'Machine setup'];

export function AttendanceEditorSheet({
  dateStr,
  employee,
  existingRecord,
  dayOverrides,
  records,
  onOpenSchedule,
  onClose,
  onSave,
  onDelete
}: AttendanceEditorSheetProps) {
  const dayInfo = getDayKind(dateStr, dayOverrides);
  const initial = existingRecord ?? createDefaultRecordForEmployee(dateStr, employee, dayInfo);

  const [shift, setShift] = useState<ShiftType>(initial.shift);
  const [status, setStatus] = useState<AttendanceStatus>(initial.status);
  const [clockIn, setClockIn] = useState<string>(initial.clockIn);
  const [clockOut, setClockOut] = useState<string>(initial.clockOut);
  const [unpaidBreakMinutes, setUnpaidBreakMinutes] = useState<number>(initial.unpaidBreakMinutes);
  const [lateMinutes, setLateMinutes] = useState<number>(initial.lateMinutes);
  const [earlyLeaveMinutes, setEarlyLeaveMinutes] = useState<number>(initial.earlyLeaveMinutes);
  const [otOverrideEnabled, setOtOverrideEnabled] = useState<boolean>(
    initial.overtimeOverrideMinutes !== null
  );
  const [otOverrideMinutes, setOtOverrideMinutes] = useState<number>(
    initial.overtimeOverrideMinutes ?? 0
  );
  const [notes, setNotes] = useState<string>(initial.notes);

  const worked = isWorkedStatus(status);

  // Annual leave check for this calendar year (excluding the record being edited)
  const recordYear = Number(dateStr.slice(0, 4));
  const allowanceKind: AllowanceKind | null =
    status === 'annual_leave' || status === 'family_day' ? status : null;
  const annualAllowance = allowanceKind ? allowanceOf(employee, allowanceKind) : null;
  const annualAfterSave = allowanceKind
    ? countStatusDays(records, employee.id, recordYear, allowanceKind) -
      (existingRecord?.status === allowanceKind ? 1 : 0) +
      1
    : 0;
  const annualOver = allowanceKind !== null && annualAllowance !== null && annualAfterSave > annualAllowance;
  const isFridayNight = dayInfo.isFriday && shift === 'night';

  const previewHours = calculateRecordHours(
    {
      shift,
      status,
      clockIn,
      clockOut,
      unpaidBreakMinutes,
      overtimeOverrideMinutes: otOverrideEnabled ? otOverrideMinutes : null
    },
    dayInfo
  );

  const syncPenaltiesFromTimes = (
    nextShift: ShiftType,
    nextIn: string,
    nextOut: string,
    nextStatus: AttendanceStatus
  ) => {
    if (!isWorkedStatus(nextStatus)) {
      setLateMinutes(0);
      setEarlyLeaveMinutes(0);
      return;
    }
    const suggested = computeSuggestedPenalties(nextShift, nextIn, nextOut, dayInfo);
    setLateMinutes(suggested.lateMinutes);
    setEarlyLeaveMinutes(suggested.earlyLeaveMinutes);
  };

  const handleShiftChange = (nextShift: ShiftType) => {
    setShift(nextShift);
    const def = SHIFT_DEFINITIONS[nextShift];
    setClockIn(def.start);
    setClockOut(def.end);
    let nextStatus = status;
    if (dayInfo.isFriday && nextShift === 'night' && status === 'present') {
      nextStatus = 'overtime';
      setStatus('overtime');
    } else if (!(dayInfo.isFriday && nextShift === 'night') && !dayInfo.isHoliday && status === 'overtime') {
      nextStatus = 'present';
      setStatus('present');
    }
    syncPenaltiesFromTimes(nextShift, def.start, def.end, nextStatus);
  };

  const handleStatusChange = (nextStatus: AttendanceStatus) => {
    setStatus(nextStatus);
    if (!isWorkedStatus(nextStatus)) {
      setLateMinutes(0);
      setEarlyLeaveMinutes(0);
      setUnpaidBreakMinutes(0);
      setOtOverrideEnabled(false);
    } else {
      syncPenaltiesFromTimes(shift, clockIn, clockOut, nextStatus);
    }
  };

  const handleClockInChange = (val: string) => {
    setClockIn(val);
    syncPenaltiesFromTimes(shift, val, clockOut, status);
  };

  const handleClockOutChange = (val: string) => {
    setClockOut(val);
    syncPenaltiesFromTimes(shift, clockIn, val, status);
  };

  const adjustClockOutByMinutes = (deltaMins: number) => {
    const [hh, mm] = clockOut.split(':').map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return;
    const total = (hh * 60 + mm + deltaMins + 1440) % 1440;
    const next = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    handleClockOutChange(next);
  };

  const handleSave = () => {
    onSave({
      id: `${dateStr}__${employee.id}`,
      date: dateStr,
      employeeId: employee.id,
      shift,
      status,
      clockIn,
      clockOut,
      unpaidBreakMinutes: worked ? Math.max(0, unpaidBreakMinutes) : 0,
      lateMinutes: worked ? Math.max(0, lateMinutes) : 0,
      earlyLeaveMinutes: worked ? Math.max(0, earlyLeaveMinutes) : 0,
      overtimeOverrideMinutes: worked && otOverrideEnabled ? Math.max(0, otOverrideMinutes) : null,
      notes: notes.trim(),
      updatedAt: new Date().toISOString()
    });
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="emp-id-badge mono">{employee.employeeId}</span>
              <strong style={{ fontSize: '16px' }}>{employee.name}</strong>
              <button
                type="button"
                className="schedule-btn"
                onClick={() => onOpenSchedule(employee)}
              >
                <CalendarRange size={14} /> Schedule
              </button>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {dateStr} · {employee.department}
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          {/* Shift Selector */}
          <div>
            <span className="field-label">Shift Assignment</span>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${shift === 'day' ? 'active' : ''}`}
                onClick={() => handleShiftChange('day')}
              >
                Day · 06:00–14:00
              </button>
              <button
                type="button"
                className={`seg-btn ${shift === 'night' ? 'active' : ''}`}
                onClick={() => handleShiftChange('night')}
              >
                Night · 14:00–00:00
              </button>
            </div>
            {(dayInfo.isHoliday || isFridayNight) && (
              <div
                style={{
                  marginTop: '6px',
                  fontSize: '12px',
                  padding: '7px 10px',
                  borderRadius: '10px',
                  background: 'var(--amber-soft)',
                  color: 'var(--amber)',
                  fontWeight: 700
                }}
              >
                {dayInfo.isHoliday
                  ? `${dayInfo.holidayName || 'Weekend / Holiday'}: Worked hours count 100% as Holiday OT.`
                  : 'Friday has no regular Night Shift: All hours worked on Night Shift count as Weekday OT.'}
              </div>
            )}
          </div>

          {/* Status Picker */}
          <div>
            <span className="field-label">Attendance / Leave Status</span>
            <div className="status-grid">
              {STATUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`status-chip ${status === opt.value ? 'active' : ''}`}
                  onClick={() => handleStatusChange(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {annualOver && (
              <div className="sched-hint danger" style={{ marginTop: '6px' }}>
                <AlertTriangle size={14} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
                Over {allowanceKind ? ALLOWANCE_LABELS[allowanceKind] : ''} allowance: {annualAfterSave} / {annualAllowance} days in {recordYear}
              </div>
            )}
          </div>

          {/* Worked Hours Section */}
          {worked && (
            <>
              <div className="two-col">
                <div>
                  <span className="field-label">Clock In</span>
                  <input
                    type="time"
                    className="input-field mono"
                    value={clockIn}
                    onChange={(e) => handleClockInChange(e.target.value)}
                  />
                  <div className="quick-row">
                    <button
                      type="button"
                      className="mini-btn mono"
                      onClick={() => handleClockInChange('06:00')}
                    >
                      06:00
                    </button>
                    <button
                      type="button"
                      className="mini-btn mono"
                      onClick={() => handleClockInChange('14:00')}
                    >
                      14:00
                    </button>
                  </div>
                </div>

                <div>
                  <span className="field-label">Clock Out</span>
                  <input
                    type="time"
                    className="input-field mono"
                    value={clockOut}
                    onChange={(e) => handleClockOutChange(e.target.value)}
                  />
                  <div className="quick-row">
                    <button
                      type="button"
                      className="mini-btn mono"
                      onClick={() => adjustClockOutByMinutes(60)}
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      className="mini-btn mono"
                      onClick={() => adjustClockOutByMinutes(120)}
                    >
                      +2h
                    </button>
                    <button
                      type="button"
                      className="mini-btn mono"
                      onClick={() => handleClockOutChange('00:00')}
                    >
                      00:00
                    </button>
                  </div>
                </div>
              </div>

              {/* Calculated Hours Preview */}
              <div className="calc-preview">
                <div className="calc-cell">
                  <span>Regular</span>
                  <strong className="mono">{formatMinutesToHours(previewHours.regularMinutes)}</strong>
                </div>
                <div className="calc-cell">
                  <span>Weekday OT</span>
                  <strong className="mono" style={{ color: 'var(--purple)' }}>
                    {formatMinutesToHours(previewHours.weekdayOvertimeMinutes)}
                  </strong>
                </div>
                <div className="calc-cell">
                  <span>Holiday OT</span>
                  <strong className="mono" style={{ color: 'var(--accent-text)' }}>
                    {formatMinutesToHours(previewHours.holidayOvertimeMinutes)}
                  </strong>
                </div>
              </div>

              <div className="meal-row">
                <span>
                  OT rule: <strong>{OT_REASON_LABELS[previewHours.otReason]}</strong>
                  {previewHours.mealOtMinutes !== previewHours.totalOvertimeMinutes && (
                    <span className="mono"> · meal OT {formatMinutesToHours(previewHours.mealOtMinutes)}</span>
                  )}
                </span>
                <span className={`pill ${previewHours.meals > 0 ? 'green' : 'slate'} mono`}>
                  Meals {previewHours.meals}
                </span>
              </div>

              {/* No Paid Break Exception */}
              <div>
                <span className="field-label">No Paid Break (Unpaid Deduction)</span>
                <div className="quick-row" style={{ marginTop: 0 }}>
                  {[0, 30].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={`mini-btn mono ${unpaidBreakMinutes === mins ? 'active' : ''}`}
                      onClick={() => setUnpaidBreakMinutes(mins)}
                    >
                      {mins === 0 ? 'None (0m)' : `-${mins}m`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Late / Early Leave Minutes */}
              <div className="two-col">
                <div>
                  <span className="field-label">Late (Minutes)</span>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    className="input-field mono"
                    value={lateMinutes}
                    onChange={(e) => setLateMinutes(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div>
                  <span className="field-label">Early Leave (Minutes)</span>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    className="input-field mono"
                    value={earlyLeaveMinutes}
                    onChange={(e) =>
                      setEarlyLeaveMinutes(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </div>
              </div>

              {/* Manager Actual Overtime Override */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '6px'
                  }}
                >
                  <span className="field-label" style={{ margin: 0 }}>
                    Overtime Minutes (Manager Log)
                  </span>
                  <button
                    type="button"
                    className={`mini-btn ${otOverrideEnabled ? 'active' : ''}`}
                    onClick={() => {
                      if (!otOverrideEnabled) {
                        setOtOverrideMinutes(previewHours.totalOvertimeMinutes);
                      }
                      setOtOverrideEnabled(!otOverrideEnabled);
                    }}
                  >
                    {otOverrideEnabled ? 'Manual Override' : 'Auto from Times'}
                  </button>
                </div>

                {otOverrideEnabled && (
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    className="input-field mono"
                    value={otOverrideMinutes}
                    onChange={(e) =>
                      setOtOverrideMinutes(Math.max(0, Number(e.target.value) || 0))
                    }
                    placeholder="Enter actual OT minutes"
                  />
                )}
              </div>
            </>
          )}

          {/* Notes */}
          <div>
            <span className="field-label">Notes</span>
            <input
              type="text"
              className="input-field"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional shop notes..."
            />
            <div className="quick-row">
              {NOTE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="mini-btn"
                  onClick={() => setNotes(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="sheet-footer">
          {existingRecord && (
            <button
              type="button"
              className="btn-danger"
              onClick={() => onDelete(existingRecord.id)}
              aria-label="Clear record"
            >
              <Trash2 size={16} /> Clear
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" style={{ flex: 1 }} onClick={handleSave}>
            Save Record
          </button>
        </div>
      </div>
    </div>
  );
}
