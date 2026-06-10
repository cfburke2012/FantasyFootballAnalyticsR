import { fmtMoney, fmtNum, fmtPct } from '../format.js';

export default function Divergences({ dash, onSelect }) {
  return (
    <div style={{ marginTop: 18 }}>
      <h2>Divergence Flags</h2>
      <div className="sub">
        Price and money flow disagree over the last {dash.divergences[0]?.lookback_bars ?? '–'} bars
        — often an early sign the move is unsupported.
      </div>
      {dash.divergences.length === 0 ? (
        <div className="empty">No price/flow divergences detected on this timeframe.</div>
      ) : (
        <div className="div-list">
          {dash.divergences.map((d) => (
            <div className="div-item" key={d.ticker} onClick={() => onSelect(d.ticker)}
                 title="Click to open the drill-down and inspect the underlying flow series">
              <span className={`div-badge ${d.kind}`}>{d.kind === 'bearish' ? '▼' : '▲'} {d.kind.toUpperCase()}</span>
              <div>
                <div><strong>{d.ticker}</strong> · {d.name}</div>
                <div className="detail num">
                  price {fmtPct(d.price_change_pct)} vs CMF {fmtNum(d.cmf_then)} → {fmtNum(d.cmf_now)},
                  net flow {fmtMoney(d.net_flow)}, OBV RoC {fmtNum(d.obv_roc)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
