// חישובי כסף באגורות (מספרים שלמים) כדי למנוע שגיאות עיגול

export type Cents = number;
export const toCents = (v: number | string): Cents => Math.round(Number(v) * 100);

export function formatMoney(cents: Cents): string {
  const v = cents / 100;
  const s = Math.abs(v).toLocaleString('he-IL', {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${v < 0 ? '-' : ''}₪${s}`;
}

/** חלוקת סכום לפי אחוזים, כך שסך החלקים שווה בדיוק לסכום (שיטת השארית הגדולה) */
export function allocate(total: Cents, shares: Record<string, number | string>): Record<string, Cents> {
  const entries = Object.entries(shares).map(([k, v]) => [k, Number(v)] as const).filter(([, v]) => v > 0);
  const sum = entries.reduce((a, [, v]) => a + v, 0);
  const out: Record<string, Cents> = {};
  if (!entries.length || sum <= 0) return out;
  const raw = entries.map(([k, v]) => ({ k, exact: (total * v) / sum }));
  let given = 0;
  for (const r of raw) {
    out[r.k] = Math.floor(r.exact);
    given += out[r.k];
  }
  raw
    .sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)) || a.k.localeCompare(b.k))
    .slice(0, total - given)
    .forEach((r) => { out[r.k] += 1; });
  return out;
}

export interface ExpenseLike { paid_by: string; amount: number | string; shares: Record<string, number | string> }
export interface SettlementLike { from_user: string; to_user: string; amount: number | string }

export interface PersonBalance { paid: Cents; fairShare: Cents; sentBack: Cents; receivedBack: Cents; net: Cents }

/** net > 0: אחרים חייבים לו. net < 0: הוא חייב. */
export function computeBalances(expenses: ExpenseLike[], settlements: SettlementLike[]): Record<string, PersonBalance> {
  const b: Record<string, PersonBalance> = {};
  const get = (id: string) => (b[id] ??= { paid: 0, fairShare: 0, sentBack: 0, receivedBack: 0, net: 0 });
  for (const e of expenses) {
    const total = toCents(e.amount);
    get(e.paid_by).paid += total;
    const parts = allocate(total, e.shares);
    for (const [id, c] of Object.entries(parts)) get(id).fairShare += c;
  }
  for (const s of settlements) {
    const c = toCents(s.amount);
    get(s.from_user).sentBack += c;
    get(s.to_user).receivedBack += c;
  }
  for (const p of Object.values(b)) p.net = p.paid - p.fairShare + p.sentBack - p.receivedBack;
  return b;
}

export interface Debt { from: string; to: string; amount: Cents }

/** מצמצם למספר מינימלי (בקירוב) של העברות: מי חייב למי וכמה */
export function simplifyDebts(balances: Record<string, { net: Cents }>): Debt[] {
  const debtors = Object.entries(balances).filter(([, v]) => v.net < 0).map(([id, v]) => ({ id, amt: -v.net }));
  const creditors = Object.entries(balances).filter(([, v]) => v.net > 0).map(([id, v]) => ({ id, amt: v.net }));
  const out: Debt[] = [];
  const byAmt = (a: { amt: number; id: string }, b: { amt: number; id: string }) => b.amt - a.amt || a.id.localeCompare(b.id);
  while (debtors.length && creditors.length) {
    debtors.sort(byAmt);
    creditors.sort(byAmt);
    const d = debtors[0];
    const c = creditors[0];
    const amt = Math.min(d.amt, c.amt);
    out.push({ from: d.id, to: c.id, amount: amt });
    d.amt -= amt;
    c.amt -= amt;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return out;
}
