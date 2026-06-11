import { SECTOR_COLORS, fmtMoney, fmtNum, fmtPct, fmtX } from '../format.js';

function ScoreBar({ v }) {
  if (v == null) return <span>–</span>;
  const w = Math.min(60, Math.abs(v) * 22);
  return (
    <span className="score-cell">
      <span className={`num ${v >= 0 ? 'pos' : 'neg'}`}>{v >= 0 ? '+' : ''}{v.toFixed(2)}</span>
      <span
        className="score-bar"
        style={{ width: `${w}px`, background: v >= 0 ? 'var(--green)' : 'var(--red)' }}
      />
    </span>
  );
}

export default function Leaderboard({ dash, selected, onSelect }) {
  return (
    <div>
      <h2>Flow Leaderboard</h2>
      <div className="sub">
        Ranked by composite flow score (weighted z-scores of dollar flow, CMF, OBV rate-of-change,
        RS momentum — see ⓘ Methodology). SPY {fmtPct(dash.benchmark.change_pct)} this bar.
      </div>
      <table className="lb">
        <thead>
          <tr>
            <th>#</th><th>Sector</th><th>Score</th><th>Net flow</th>
            <th>CMF</th><th>RS mom</th><th>Rel vol</th><th>Δ Px</th><th></th>
          </tr>
        </thead>
        <tbody>
          {dash.leaderboard.map((s) => (
            <tr
              key={s.ticker}
              className={`row ${selected === s.ticker ? 'selected' : ''}`}
              onClick={() => onSelect(s.ticker)}
              onDoubleClick={() => { window.location.hash = `#/holdings/${s.ticker}`; }}
              title={`Composite ${fmtNum(s.composite)} · components: flow z ${fmtNum(s.components.dollar_flow)}, CMF z ${fmtNum(s.components.cmf)}, OBV z ${fmtNum(s.components.obv_roc)}, RS z ${fmtNum(s.components.rs_momentum)} · double-click for holdings`}
            >
              <td className="rank num">{s.rank}</td>
              <td className="name">
                <span className="tk-chip" style={{ background: SECTOR_COLORS[s.ticker] }} />
                <strong>{s.ticker}</strong>{' '}
                <span style={{ color: 'var(--muted)' }}>{s.name}</span>
              </td>
              <td><ScoreBar v={s.composite} /></td>
              <td className={`num ${s.flow_recent >= 0 ? 'pos' : 'neg'}`} title="Signed dollar flow summed over the scoring lookback">
                {fmtMoney(s.flow_recent)}
              </td>
              <td className={`num ${s.cmf >= 0 ? 'pos' : 'neg'}`} title="Chaikin Money Flow, 20 bars">{fmtNum(s.cmf)}</td>
              <td className="num" title="z-score of RS-vs-SPY rate of change (rotation signal)">{fmtNum(s.rs_mom_z, 1)}</td>
              <td className="num" title="Volume vs 20-bar average">{fmtX(s.rel_volume)}</td>
              <td className={`num ${s.change_pct >= 0 ? 'pos' : 'neg'}`}>{fmtPct(s.change_pct)}</td>
              <td>
                {s.divergence && (
                  <span className={`div-badge ${s.divergence}`} title={`${s.divergence} divergence: price and money flow disagree — see Divergence panel`}>
                    {s.divergence === 'bearish' ? '▼ DIV' : '▲ DIV'}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
