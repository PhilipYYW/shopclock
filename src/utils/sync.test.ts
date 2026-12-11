import { describe, expect, it } from 'vitest';
import type { AttendanceRecord } from '../types/attendance';
import type { PersistedState } from './storage';
import { findDirtyDocs, freshMeta, hashString, mergeDocs, reconcile, splitState } from './sync';

const rec = (date: string, emp = 'e1'): AttendanceRecord => ({
  id: `${date}__${emp}`,
  date,
  employeeId: emp,
  shift: 'day',
  status: 'present',
  clockIn: '06:00',
  clockOut: '14:00',
  unpaidBreakMinutes: 0,
  lateMinutes: 0,
  earlyLeaveMinutes: 0,
  overtimeOverrideMinutes: null,
  notes: '',
  updatedAt: ''
});

const state: PersistedState = {
  employees: [],
  dayOverrides: {},
  records: { [rec('2026-12-01').id]: rec('2026-12-01'), [rec('2026-11-05').id]: rec('2026-11-05') }
};

describe('cloud sync docs', () => {
  it('splits records by month and rebuilds the same state', () => {
    const docs = splitState(state);
    expect(Object.keys(docs).sort()).toEqual(['core', 'records:2026-11', 'records:2026-12']);
    expect(mergeDocs(docs).records).toEqual(state.records);
  });

  it('uploads everything when the cloud is empty', () => {
    const r = reconcile(state, [], freshMeta());
    expect(r.pushKeys.sort()).toEqual(['core', 'records:2026-11', 'records:2026-12']);
    expect(Object.keys(findDirtyDocs(state, r.meta)).sort()).toEqual(r.pushKeys.sort());
  });

  it('a new device adopts the cloud copy instead of uploading its sample data', () => {
    const cloud = Object.entries(splitState(state)).map(([key, text]) => ({
      key,
      version: 1,
      data: JSON.parse(text)
    }));
    const fresh: PersistedState = { employees: [], dayOverrides: {}, records: {} };
    const r = reconcile(fresh, cloud, freshMeta());
    expect(r.pushKeys).toEqual([]);
    expect(mergeDocs(r.docs).records).toEqual(state.records);
  });

  it('only changed months are marked dirty', () => {
    const docs = splitState(state);
    const meta = freshMeta();
    for (const [k, v] of Object.entries(docs)) {
      meta.versions[k] = 1;
      meta.hashes[k] = hashString(v);
    }
    const edited = { ...state, records: { ...state.records, [rec('2026-12-02').id]: rec('2026-12-02') } };
    expect(Object.keys(findDirtyDocs(edited, meta))).toEqual(['records:2026-12']);
  });
});
