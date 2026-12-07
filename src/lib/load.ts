// מד עומס: סיכום תרומה לכל אחד בתקופה (ברירת מחדל 30 יום)
import { toCents, type Cents } from './money';

export interface LoadRow { userId: string; visits: number; tasks: number; spent: Cents }
export interface LoadSummary { rows: LoadRow[]; totals: { visits: number; tasks: number; spent: Cents } }

export function computeLoad(
  memberIds: string[],
  data: {
    visits: { user_id: string; visit_date: string; status: string }[];
    tasks: { done_by: string | null; done_at: string | null }[];
    expenses: { paid_by: string; amount: number | string; expense_date: string }[];
  },
  fromIso: string,
  toIso: string,
): LoadSummary {
  const rows = new Map<string, LoadRow>(memberIds.map((id) => [id, { userId: id, visits: 0, tasks: 0, spent: 0 }]));
  const inRange = (iso: string) => iso >= fromIso && iso <= toIso;
  for (const v of data.visits) {
    if (v.status === 'done' && inRange(v.visit_date)) rows.get(v.user_id) && rows.get(v.user_id)!.visits++;
  }
  for (const t of data.tasks) {
    if (t.done_by && t.done_at && inRange(t.done_at.slice(0, 10))) rows.get(t.done_by) && rows.get(t.done_by)!.tasks++;
  }
  for (const e of data.expenses) {
    if (inRange(e.expense_date)) {
      const r = rows.get(e.paid_by);
      if (r) r.spent += toCents(e.amount);
    }
  }
  const list = [...rows.values()];
  return {
    rows: list,
    totals: {
      visits: list.reduce((a, r) => a + r.visits, 0),
      tasks: list.reduce((a, r) => a + r.tasks, 0),
      spent: list.reduce((a, r) => a + r.spent, 0),
    },
  };
}

/** חלק באחוזים, מעוגל, בלי חלוקה באפס */
export const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 100) / total) : 0);
