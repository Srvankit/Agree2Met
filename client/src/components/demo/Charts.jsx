import { stats, categories } from '../../services/mock';
import s from '../../pages/pages.module.css';

export function ActivityChart({ rows, days = 30 }) {
  const bins = Array.from({ length: 7 }, (_, i) => {
    const relevant = rows.filter((a) => {
      const day = Number(a.created.slice(-2));
      return day >= i * 4 + 1 && day <= i * 4 + 4;
    });
    return {
      label: `Nov ${i * 4 + 1}`,
      total: relevant.length,
      completed: relevant.filter((a) => a.status === 'Completed').length,
    };
  });
  const max = Math.max(4, ...bins.map((b) => b.total));
  const coords = (key) => bins.map((b, i) => `${46 + i * 77},${172 - (b[key] / max) * 135}`).join(' ');
  return (
    <div>
      <svg className={s.chart} viewBox="0 0 545 215" role="img" aria-label="Agreement activity in November, based on creation dates">
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line className={s.gridline} x1="42" x2="520" y1={172 - i * 45} y2={172 - i * 45} />
            <text x="15" y={176 - i * 45}>
              {Math.round((max * i) / 3)}
            </text>
          </g>
        ))}
        <polygon className={s.chartArea} points={`46,172 ${coords('total')} 508,172`} />
        <polyline className={s.linePrimary} points={coords('total')} />
        <polyline className={s.lineSuccess} points={coords('completed')} />
        {bins.map((b, i) => (
          <g key={i}>
            <circle cx={46 + i * 77} cy={172 - (b.total / max) * 135} r="3" fill="var(--primary)">
              <title>{`${b.total} created · ${b.completed} completed`}</title>
            </circle>
            <text x={46 + i * 77} y="202" textAnchor="middle">
              {b.label}
            </text>
          </g>
        ))}
      </svg>
      <details className={s.chartTableWrap}>
        <summary>View chart data table</summary>
        <table className={s.chartTable}>
          <thead>
            <tr>
              <th>Period</th>
              <th>Created</th>
              <th>Completed</th>
            </tr>
          </thead>
          <tbody>
            {bins.map((b) => (
              <tr key={b.label}>
                <td>{b.label}</td>
                <td>{b.total}</td>
                <td>{b.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function StatusDonut({ rows }) {
  const metric = stats(rows);
  const draft = rows.filter((a) => a.status === 'Draft').length;
  const segments = [
    ['completed', metric.completed, 'Completed', s.dot],
    ['running', metric.running, 'In progress', s.dotSuccess],
    ['draft', draft, 'Draft', s.dotWarning],
    ['other', metric.total - metric.completed - metric.running - draft, 'Other', s.dotMuted],
  ];
  let offset = 0;
  return (
    <div>
      <div className={s.donutWrap}>
        <svg className={s.donut} viewBox="0 0 170 170" role="img" aria-label={`${metric.total} agreements, ${metric.completed} completed`}>
          <circle cx="85" cy="85" r="65" />
          {segments.map(([color, count]) => {
            const length = metric.total ? (count / metric.total) * 408.4 : 0;
            const start = offset;
            offset += length;
            return (
              <circle
                key={color}
                data-color={color}
                cx="85"
                cy="85"
                r="65"
                strokeDasharray={`${Math.max(0, length - 4)} ${408.4 - Math.max(0, length - 4)}`}
                strokeDashoffset={-start}
              >
                <title>{`${color}: ${count}`}</title>
              </circle>
            );
          })}
          <text x="85" y="82" textAnchor="middle">
            {metric.total}
          </text>
          <text x="85" y="100" textAnchor="middle">
            Total agreements
          </text>
        </svg>
        <div className={s.donutLegend}>
          {segments.map(([color, count, label, cls]) => (
            <div key={color}>
              <i className={`${s.dot} ${cls}`} />
              <span>{label}</span>
              <b>{count}</b>
            </div>
          ))}
        </div>
      </div>
      <details className={s.chartTableWrap}>
        <summary>View status data table</summary>
        <table className={s.chartTable}>
          <thead>
            <tr>
              <th>Status</th>
              <th>Count</th>
            </tr>
          </thead>
          <tbody>
            {segments.map(([color, count, label]) => (
              <tr key={color}>
                <td>{label}</td>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function CategoryBars({ rows }) {
  const counts = categories
    .map((category) => [category, rows.filter((a) => a.category === category).length])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const max = Math.max(1, ...counts.map((c) => c[1]));
  return (
    <div>
      {counts.map(([category, count]) => (
        <div className={s.barRow} key={category}>
          <span>{category}</span>
          <div className={s.barTrack}>
            <div className={s.barFill} style={{ width: `${(count / max) * 100}%` }} />
          </div>
          <span>{count}</span>
        </div>
      ))}
    </div>
  );
}
