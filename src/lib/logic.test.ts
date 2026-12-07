import { describe, expect, it } from 'vitest';
import { addDays, friendlyDate, monthGrid, monthLabel, startOfWeek, timeAgo, weekDays } from './dates';
import { allocate, computeBalances, formatMoney, simplifyDebts } from './money';
import { computeLoad, pct } from './load';

describe('dates', () => {
  it('week starts on Sunday', () => {
    expect(startOfWeek('2026-12-09')).toBe('2026-12-06'); // רביעי → ראשון
    expect(startOfWeek('2026-12-06')).toBe('2026-12-06');
    expect(weekDays('2026-12-06')).toHaveLength(7);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('friendly labels', () => {
    expect(friendlyDate('2026-12-07', '2026-12-07')).toBe('היום');
    expect(friendlyDate('2026-12-08', '2026-12-07')).toBe('מחר');
    expect(friendlyDate('2026-12-10', '2026-12-07')).toBe('יום ה׳ 10.12');
  });
  it('time ago', () => {
    const now = new Date(2026, 11, 7, 12, 0);
    expect(timeAgo(new Date(2026, 11, 7, 11, 55).toISOString(), now)).toBe('לפני 5 דקות');
    expect(timeAgo(new Date(2026, 11, 7, 10, 0).toISOString(), now)).toBe('לפני שעתיים');
    expect(timeAgo(new Date(2026, 11, 6, 22, 0).toISOString(), now)).toBe('אתמול');
  });
});

describe('money', () => {
  it('allocates exactly, even with thirds', () => {
    const parts = allocate(10000, { a: 33.3333, b: 33.3333, c: 33.3333 });
    expect(Object.values(parts).reduce((x, y) => x + y, 0)).toBe(10000);
    expect(Math.max(...Object.values(parts)) - Math.min(...Object.values(parts))).toBeLessThanOrEqual(1);
  });
  it('allocates by custom percentages', () => {
    expect(allocate(100000, { a: 40, b: 30, c: 30 })).toEqual({ a: 40000, b: 30000, c: 30000 });
  });
  it('who owes whom – equal split', () => {
    const shares = { a: 33.3333, b: 33.3333, c: 33.3333 };
    const b = computeBalances([{ paid_by: 'a', amount: 300, shares }], []);
    expect(b.a.net).toBe(20000);
    const debts = simplifyDebts(b);
    expect(debts).toEqual([
      { from: 'b', to: 'a', amount: 10000 },
      { from: 'c', to: 'a', amount: 10000 },
    ]);
  });
  it('settlements reduce debt and balances always sum to zero', () => {
    const shares = { a: 40, b: 30, c: 30 };
    const b = computeBalances(
      [
        { paid_by: 'a', amount: '1720', shares },
        { paid_by: 'b', amount: 450, shares },
        { paid_by: 'c', amount: 355, shares },
      ],
      [{ from_user: 'b', to_user: 'a', amount: 150 }],
    );
    expect(Object.values(b).reduce((s, p) => s + p.net, 0)).toBe(0);
    const debts = simplifyDebts(b);
    const settled = { ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.net])) };
    for (const d of debts) { settled[d.from] += d.amount; settled[d.to] -= d.amount; }
    expect(Object.values(settled).every((v) => v === 0)).toBe(true);
    expect(debts.length).toBeLessThanOrEqual(2);
  });
  it('fully settled → no debts', () => {
    const b = computeBalances([{ paid_by: 'a', amount: 100, shares: { a: 50, b: 50 } }], [{ from_user: 'b', to_user: 'a', amount: 50 }]);
    expect(simplifyDebts(b)).toEqual([]);
  });
  it('formats shekels', () => {
    expect(formatMoney(123400)).toBe('₪1,234');
    expect(formatMoney(1050)).toBe('₪10.50');
  });
});

describe('load', () => {
  it('counts only the window and only done items', () => {
    const s = computeLoad(['a', 'b'], {
      visits: [
        { user_id: 'a', visit_date: '2026-12-01', status: 'done' },
        { user_id: 'a', visit_date: '2026-12-08', status: 'planned' },
        { user_id: 'b', visit_date: '2026-10-01', status: 'done' },
      ],
      tasks: [{ done_by: 'b', done_at: '2026-12-02T10:00:00Z' }, { done_by: null, done_at: null }],
      expenses: [{ paid_by: 'a', amount: 99.5, expense_date: '2026-12-03' }],
    }, '2026-11-08', '2026-12-07');
    expect(s.rows).toEqual([
      { userId: 'a', visits: 1, tasks: 0, spent: 9950 },
      { userId: 'b', visits: 0, tasks: 1, spent: 0 },
    ]);
    expect(s.totals).toEqual({ visits: 1, tasks: 1, spent: 9950 });
    expect(pct(1, 3)).toBe(33);
    expect(pct(1, 0)).toBe(0);
  });
});

describe('month calendar', () => {
  it('builds full weeks around the month, starting Sunday', () => {
    const g = monthGrid('2026-12-15'); // 1.12.2026 is a Tuesday, 31.12 is a Thursday
    expect(g[0]).toBe('2026-11-29');
    expect(g[g.length - 1]).toBe('2027-01-02');
    expect(g.length % 7).toBe(0);
    expect(g).toContain('2026-12-31');
  });
  it('handles a month that starts on Sunday', () => {
    const g = monthGrid('2026-02-10'); // 1.2.2026 is a Sunday, 28 days
    expect(g[0]).toBe('2026-02-01');
    expect(g.length).toBe(28);
  });
  it('labels months in Hebrew', () => {
    expect(monthLabel('2026-12-07')).toBe('דצמבר 2026');
  });
});
