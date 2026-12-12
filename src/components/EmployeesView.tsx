import { useState } from 'react';
import { AlertTriangle, CalendarRange, Edit3, FileUp, Plus, Trash2, UserCheck, UserX, X } from 'lucide-react';
import type { AttendanceRecord, Employee, ShiftType } from '../types/attendance';
import { ALLOWANCE_KINDS, ALLOWANCE_LABELS, countWcbDays, getLeaveSummary, type AllowanceKind } from '../utils/leave';

interface EmployeesViewProps {
  employees: Employee[];
  records: Record<string, AttendanceRecord>;
  onOpenSchedule: (employee: Employee) => void;
  onSaveEmployee: (emp: Employee) => void;
  onDeleteEmployee: (id: string) => void;
  onOpenImport: () => void;
}

const DEPT_PRESETS = [
  'CNC Machining',
  'Welding & Fab',
  'Press Brake',
  'Laser / Plasma',
  'Assembly',
  'Quality Control',
  'Warehouse / Shipping'
];

export function EmployeesView({
  employees,
  records,
  onOpenSchedule,
  onSaveEmployee,
  onDeleteEmployee,
  onOpenImport
}: EmployeesViewProps) {
  const leaveYear = new Date().getFullYear();
  const [editing, setEditing] = useState<Employee | null>(null);
  const [isNew, setIsNew] = useState(false);

  const [empIdCode, setEmpIdCode] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('CNC Machining');
  const [defaultShift, setDefaultShift] = useState<ShiftType>('day');
  const [active, setActive] = useState(true);
  const [annualLeaveDays, setAnnualLeaveDays] = useState('');
  const [familyDayDays, setFamilyDayDays] = useState('');

  const overLimit = employees.flatMap((emp) =>
    ALLOWANCE_KINDS.map((kind) => ({ emp, kind, leave: getLeaveSummary(emp, records, leaveYear, kind) })).filter(
      (x) => x.leave.over
    )
  );
  const parseAllowance = (text: string): number | undefined => {
    const n = Number(text);
    return text.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  const openNew = () => {
    const nextNum = 101 + employees.length;
    setIsNew(true);
    setEditing({
      id: `emp-${Date.now()}`,
      employeeId: `MF-${nextNum}`,
      name: '',
      department: 'CNC Machining',
      defaultShift: 'day',
      active: true,
      createdAt: new Date().toISOString()
    });
    setEmpIdCode(`MF-${nextNum}`);
    setName('');
    setDepartment('CNC Machining');
    setDefaultShift('day');
    setActive(true);
    setAnnualLeaveDays('');
    setFamilyDayDays('');
  };

  const openEdit = (emp: Employee) => {
    setIsNew(false);
    setEditing(emp);
    setEmpIdCode(emp.employeeId);
    setName(emp.name);
    setDepartment(emp.department);
    setDefaultShift(emp.defaultShift);
    setActive(emp.active);
    setAnnualLeaveDays(
      typeof emp.annualLeaveDays === 'number' ? String(emp.annualLeaveDays) : ''
    );
    setFamilyDayDays(typeof emp.familyDayDays === 'number' ? String(emp.familyDayDays) : '');
  };

  const handleSave = () => {
    if (!editing || !name.trim() || !empIdCode.trim()) return;
    onSaveEmployee({
      ...editing,
      employeeId: empIdCode.trim().toUpperCase(),
      name: name.trim(),
      department: department.trim() || 'Shop Floor',
      defaultShift,
      active,
      annualLeaveDays: parseAllowance(annualLeaveDays),
      familyDayDays: parseAllowance(familyDayDays)
    });
    setEditing(null);
  };

  return (
    <>
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div>
          <strong style={{ fontSize: '17px' }}>Shop Crew Roster</strong>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            {employees.filter((e) => e.active).length} active · {employees.length} total
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ width: 'auto', padding: '8px 12px', whiteSpace: 'nowrap' }}
            onClick={onOpenImport}
          >
            <FileUp size={16} /> Import
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ width: 'auto', padding: '8px 14px', whiteSpace: 'nowrap' }}
            onClick={openNew}
          >
            <Plus size={18} /> Add
          </button>
        </div>
      </div>

      {overLimit.length > 0 && (
        <div className="sched-hint danger">
          <AlertTriangle size={14} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
          {overLimit.length} over leave allowance ({leaveYear}):{' '}
          {overLimit.map((x) => `${x.emp.name} ${ALLOWANCE_LABELS[x.kind]} (+${x.leave.overBy})`).join(', ')}
        </div>
      )}

      <div className="roster-list">
        {employees.map((emp) => {
          const wcb = countWcbDays(records, emp.id, leaveYear);
          return (
          <div
            key={emp.id}
            className="emp-card"
            style={{ opacity: emp.active ? 1 : 0.6 }}
          >
            <div className="emp-left">
              <div className="emp-id-row">
                <span className="emp-id-badge mono">{emp.employeeId}</span>
                <span className="emp-name">{emp.name}</span>
                {!emp.active && <span className="pill slate">Inactive</span>}
              </div>
              <div className="emp-meta">
                <span>{emp.department}</span>
                <span>·</span>
                <span className="mono">
                  {emp.defaultShift === 'day' ? 'Day 06:00–14:00' : 'Night 14:00–00:00'}
                </span>
              </div>
              <div style={{ marginTop: '4px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {ALLOWANCE_KINDS.map((kind) => {
                  const leave = getLeaveSummary(emp, records, leaveYear, kind);
                  const label = ALLOWANCE_LABELS[kind];
                  return leave.allowance === null ? (
                    <span key={kind} className="pill slate">
                      {label} {leave.used}d · not set
                    </span>
                  ) : (
                    <span
                      key={kind}
                      className={`pill ${leave.over ? 'red' : leave.remaining === 0 ? 'amber' : kind === 'family_day' ? 'purple' : 'sky'} mono`}
                    >
                      {leave.over && <AlertTriangle size={11} />}
                      {label} {leave.used}/{leave.allowance}d
                      {leave.over ? ` · over ${leave.overBy}` : ` · ${leave.remaining} left`}
                    </span>
                  );
                })}
                {wcb > 0 && <span className="pill orange mono">WCB {wcb}d</span>}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Schedule for ${emp.name}`}
                onClick={() => onOpenSchedule(emp)}
              >
                <CalendarRange size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Edit ${emp.name}`}
                onClick={() => openEdit(emp)}
              >
                <Edit3 size={16} />
              </button>
            </div>
          </div>
          );
        })}
      </div>

      {editing && (
        <div className="sheet-backdrop" onClick={() => setEditing(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <strong style={{ fontSize: '16px' }}>
                  {isNew ? 'Add New Employee' : `Edit ${editing.name}`}
                </strong>
                {!isNew && (
                  <button
                    type="button"
                    className="schedule-btn"
                    onClick={() => {
                      const emp = editing;
                      setEditing(null);
                      onOpenSchedule(emp);
                    }}
                  >
                    <CalendarRange size={14} /> Schedule
                  </button>
                )}
              </div>
              <button type="button" className="icon-btn" onClick={() => setEditing(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="sheet-body">
              <div className="two-col">
                <div>
                  <span className="field-label">Employee ID</span>
                  <input
                    type="text"
                    className="input-field mono"
                    value={empIdCode}
                    onChange={(e) => setEmpIdCode(e.target.value)}
                    placeholder="MF-105"
                  />
                </div>
                <div>
                  <span className="field-label">Full Name</span>
                  <input
                    type="text"
                    className="input-field"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                  />
                </div>
              </div>

              <div>
                <span className="field-label">Department / Station</span>
                <input
                  type="text"
                  className="input-field"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
                <div className="quick-row">
                  {DEPT_PRESETS.map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      className={`mini-btn ${department === dept ? 'active' : ''}`}
                      onClick={() => setDepartment(dept)}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="field-label">Default Shift</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={`seg-btn ${defaultShift === 'day' ? 'active' : ''}`}
                    onClick={() => setDefaultShift('day')}
                  >
                    Day (06:00–14:00)
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${defaultShift === 'night' ? 'active' : ''}`}
                    onClick={() => setDefaultShift('night')}
                  >
                    Night (14:00–00:00)
                  </button>
                </div>
              </div>

              {([
                ['annual_leave', 'Vacation', annualLeaveDays, setAnnualLeaveDays, [5, 10, 15, 20]],
                ['family_day', 'Family Day', familyDayDays, setFamilyDayDays, [1, 2, 3]]
              ] as [AllowanceKind, string, string, (v: string) => void, number[]][]).map(
                ([kind, label, value, setValue, quick]) => (
                  <div key={kind}>
                    <span className="field-label">{label} Allowance (days / year)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={365}
                      step={0.5}
                      className="input-field mono"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      placeholder={`e.g. ${quick[0]}`}
                    />
                    <div className="quick-row">
                      {quick.map((d) => (
                        <button
                          key={d}
                          type="button"
                          className={`mini-btn mono ${value === String(d) ? 'active' : ''}`}
                          onClick={() => setValue(String(d))}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                    {!isNew && editing && (
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        Used in {leaveYear}: {getLeaveSummary(editing, records, leaveYear, kind).used} days
                        (counted from {label} records)
                      </div>
                    )}
                  </div>
                )
              )}
              {!isNew && editing && (
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  WorkSafe (WCB) {leaveYear}: {countWcbDays(records, editing.id, leaveYear)} days — no allowance, days are
                  only counted.
                </div>
              )}

              <div>
                <span className="field-label">Employment Status</span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%' }}
                  onClick={() => setActive(!active)}
                >
                  {active ? (
                    <>
                      <UserCheck size={16} color="var(--green)" /> Active on Daily Roster
                    </>
                  ) : (
                    <>
                      <UserX size={16} color="var(--text-muted)" /> Inactive (Hidden from new days)
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="sheet-footer">
              {!isNew && (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    onDeleteEmployee(editing.id);
                    setEditing(null);
                  }}
                >
                  <Trash2 size={16} /> Delete
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                disabled={!name.trim() || !empIdCode.trim()}
                onClick={handleSave}
              >
                Save Employee
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
