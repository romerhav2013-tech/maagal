import { useData } from '../lib/useData';
import { fetchLoad, LOAD_DAYS } from '../lib/loadData';
import { formatMoney } from '../lib/money';
import { pct, type LoadRow } from '../lib/load';
import { useCircle } from '../state/circle';
import type { Member } from '../lib/types';
import { ErrorBox, Spinner } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';

type Metric = 'visits' | 'tasks' | 'spent';

const METRICS: { key: Metric; title: string; icon: IconName; unit: (n: number) => string }[] = [
  { key: 'visits', title: 'ביקורים ותורנויות', icon: 'calendar', unit: (n) => (n === 1 ? 'ביקור אחד' : `${n} ביקורים`) },
  { key: 'tasks', title: 'משימות שבוצעו', icon: 'tasks', unit: (n) => (n === 1 ? 'משימה אחת' : `${n} משימות`) },
  { key: 'spent', title: 'הוצאות ששולמו', icon: 'wallet', unit: (n) => formatMoney(n) },
];

/** פס מחולק לפי בני המשפחה + מקרא עם שם וערך לכל אחד (לא רק צבע) */
export function SharesBar({ rows, members, metric, compact }: { rows: LoadRow[]; members: Member[]; metric: Metric; compact?: boolean }) {
  const total = rows.reduce((a, r) => a + r[metric], 0);
  const def = METRICS.find((m) => m.key === metric)!;
  const byId = new Map(members.map((m) => [m.user_id, m]));
  return (
    <>
      {total === 0 ? <div className="stacked empty" aria-hidden /> : (
        <div className="stacked" role="img" aria-label={rows.map((r) => `${byId.get(r.userId)?.name}: ${def.unit(r[metric])}`).join(', ')}>
          {rows.filter((r) => r[metric] > 0).map((r) => (
            <span key={r.userId} title={`${byId.get(r.userId)?.name}: ${def.unit(r[metric])}`}
              style={{ flexGrow: r[metric], ['--c' as string]: byId.get(r.userId)?.color }} />
          ))}
        </div>
      )}
      {!compact && rows.map((r) => {
        const m = byId.get(r.userId);
        return (
          <div key={r.userId} className="legend-row">
            <span className="dot" style={{ ['--c' as string]: m?.color }} />
            <span className="spacer">{m?.name}</span>
            <span className="val">{def.unit(r[metric])}</span>
            {total > 0 && <span className="muted small" style={{ minWidth: 40, textAlign: 'end' }}>{pct(r[metric], total)}%</span>}
          </div>
        );
      })}
    </>
  );
}

export default function LoadPage() {
  const { circle, members } = useCircle();
  const ids = members.map((m) => m.user_id);
  const { data, loading, error } = useData(() => fetchLoad(circle!.id, ids), [circle?.id, ids.join()]);

  return (
    <div className="stack">
      <div>
        <h1>מד עומס</h1>
        <p className="muted">מה עשינו יחד ב-{LOAD_DAYS} הימים האחרונים</p>
      </div>
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : data && (
        <>
          <div className="card" style={{ background: 'var(--primary-soft)', borderColor: 'transparent' }}>
            <p style={{ fontWeight: 700 }}>ביחד:</p>
            <p style={{ fontSize: '1.15rem' }}>
              {METRICS[0].unit(data.totals.visits)} · {METRICS[1].unit(data.totals.tasks)} · {formatMoney(data.totals.spent)}
            </p>
          </div>
          {METRICS.map((m) => (
            <section key={m.key} className="card">
              <div className="card-head"><Icon name={m.icon} /><h2>{m.title}</h2></div>
              <SharesBar rows={data.rows} members={members} metric={m.key} />
            </section>
          ))}
          <div className="info-box small">
            <b>חשוב לזכור:</b> המטרה היא תמונה משותפת, לא תחרות. כל אחד תורם בדרך אחרת – גם שיחות טלפון,
            בירורים, תמיכה רגשית ומרחק גאוגרפי הם חלק מהתמונה, והם לא נמדדים כאן. אפשר להיעזר במסך הזה כדי לתכנן יחד את החודש הבא.
          </div>
        </>
      )}
    </div>
  );
}
