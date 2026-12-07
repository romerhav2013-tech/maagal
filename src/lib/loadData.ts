import { supabase } from './supabase';
import { must } from './useData';
import { addDays, todayISO } from './dates';
import { computeLoad } from './load';

export const LOAD_DAYS = 30;

export async function fetchLoad(circleId: string, memberIds: string[]) {
  const to = todayISO();
  const from = addDays(to, -(LOAD_DAYS - 1));
  const [v, t, e] = await Promise.all([
    supabase.from('visits').select('user_id, visit_date, status').eq('circle_id', circleId).eq('status', 'done').gte('visit_date', from).lte('visit_date', to),
    supabase.from('tasks').select('done_by, done_at').eq('circle_id', circleId).gte('done_at', new Date(Date.now() - LOAD_DAYS * 86400000).toISOString()),
    supabase.from('expenses').select('paid_by, amount, expense_date').eq('circle_id', circleId).gte('expense_date', from).lte('expense_date', to),
  ]);
  return computeLoad(memberIds, { visits: must(v), tasks: must(t), expenses: must(e) }, from, to);
}
