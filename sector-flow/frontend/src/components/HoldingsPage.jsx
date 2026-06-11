import { useEffect, useMemo, useState } from 'react';
import { SECTOR_COLORS, fmtNum, fmtPct } from '../format.js';

const COLS = [
  ['r1d', 'Daily'],
  ['r1w', 'Weekly'],
  ['r1m', 'Monthly'],
  ['ytd', 'YTD'],
  ['r1y', '1 Year'],
];

// Green/red cell shading scaled per horizon (longer horizons move more).
const SCALE = { r1d: 3, r1w: 6, r1m: 12, ytd: 25, r1y: 40 };

function retStyle(v, col) {
  if (v == null || !isFinite(v)) return {};
  const t = Math.max(-1, Math.min(1, v / SCALE[col]));
  const a = 0.06 + 0.30 * Math.abs(t);
  return {
    background: t >= 0 ? `rgba(38,166,154,${a.toFixed(3)})` : `rgba(239,83,80,${a.toFixed(3)})`,
    color: t >= 0 ? '#7fd8cf' : '#f5a3a1',
  };
}

function RetCells({ row }) {
  return COLS.map(([col]) => (
    <td key={col} className="num ret-cell" style={retStyle(row[col], col)}>
      {fmtPct(row[col])}
    </td>
  ));
}

export default function HoldingsPage({ ticker }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [sort, setSort] = useState({ key: 'weight', dir: -1 });

  useEffect(() => {
    setData(null);
    setErr(null);
    fetch(`/api/holdings/${ticker}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [ticker]);

  const rows = useMemo(() => {
    if (!data) return [];
    const sorted = [...data.holdings].sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av - bv) * sort.dir;
    });
    return sorted;
  }, [data, sort]);

  const onSort = (key) =>
    setSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }));

  const arrow = (key) => (sort.key === key ? (sort.dir < 0 ? ' ▾' : ' ▴') : '');
  const color = SECTOR_COLORS[ticker] ?? '#5b8def';
  const maxW = rows.length ? Math.max(...rows.map((r) => r.weight ?? 0)) : 1;

  return (
    <div>
      <div className="header">
        <button className="icon-btn" onClick={() => { window.location.hash = ''; }}>
          ← Dashboard
        </button>
        <h1>
          <span style={{ color }}>{ticker}</span> HOLDINGS{' '}
          <span>/ {data?.etf_name ?? ''}</span>
        </h1>
        <div className="spacer" />
        {data && (
          <span className="badge" title={data.source}>
            <span className="dot" style={{ background: data.mode === 'live' ? 'var(--green)' : 'var(--purple)' }} />
            {data.mode === 'live' ? 'LIVE' : 'DEMO'} · as of {data.as_of} · {data.holdings.length} holdings
          </span>
        )}
      </div>

      {data?.mode === 'demo' && (
        <div className="sample-banner">◈ {data.note} Source: {data.source}</div>
      )}
      {data?.mode === 'live' && data.note && (
        <div className="stale-banner">⚠ {data.note}</div>
      )}

      {err && <div className="error-box">Failed to load holdings: {err}</div>}
      {!data && !err && <div className="loading">Loading {ticker} holdings…</div>}

      {data && (
        <div className="panel" style={{ marginTop: 14 }}>
          <div className="sub">
            {data.source}. Returns are price returns from daily closes (dividends included via
            adjusted prices where live). Click a column header to sort.
          </div>
          <table className="lb holdings-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Holding</th>
                <th className="sortable" onClick={() => onSort('weight')} title="Fund weight">
                  Weight{arrow('weight')}
                </th>
                <th className="sortable" onClick={() => onSort('last')} title="Last close">
                  Last{arrow('last')}
                </th>
                {COLS.map(([col, label]) => (
                  <th key={col} className="sortable" onClick={() => onSort(col)}
                      title={`${label} price return — click to sort`}>
                    {label}{arrow(col)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.benchmarks.map((b) => (
                <tr key={b.symbol} className="bench-row">
                  <td />
                  <td className="name"><strong>{b.symbol}</strong>{' '}
                    <span style={{ color: 'var(--muted)' }}>{b.name}</span></td>
                  <td className="num">—</td>
                  <td className="num">{b.last != null ? `$${fmtNum(b.last)}` : '–'}</td>
                  <RetCells row={b} />
                </tr>
              ))}
              {rows.map((h, i) => (
                <tr key={h.symbol} className="row">
                  <td className="rank num">{i + 1}</td>
                  <td className="name">
                    <strong>{h.symbol}</strong>{' '}
                    <span style={{ color: 'var(--muted)' }}>{h.name !== h.symbol ? h.name : ''}</span>
                  </td>
                  <td className="num">
                    <span className="w-cell">
                      <span className="w-bar" style={{ width: `${(58 * (h.weight ?? 0)) / maxW}px`, background: color }} />
                      {h.weight != null ? `${h.weight.toFixed(2)}%` : '–'}
                    </span>
                  </td>
                  <td className="num">{h.last != null ? `$${fmtNum(h.last)}` : '–'}</td>
                  <RetCells row={h} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
