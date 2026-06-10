export default function InfoModal({ meta, onClose }) {
  const comp = meta?.composite;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn close" onClick={onClose}>✕</button>
        <h3>Methodology — no black boxes</h3>
        <p><strong>Composite flow score:</strong> {comp?.formula}</p>
        <table>
          <thead><tr><th>Component</th><th>Weight</th></tr></thead>
          <tbody>
            {comp && Object.entries(comp.weights).map(([k, v]) => (
              <tr key={k}><td><code>{k}</code></td><td>{v}</td></tr>
            ))}
          </tbody>
        </table>
        <p>
          Weights are normalized to sum to 1 and are editable in{' '}
          <code>sector-flow/config.yaml</code> (restart or hit Refresh to apply).
        </p>
        <h3>Metric definitions</h3>
        <ul>
          <li><strong>Signed dollar flow</strong> — sign(daily close-to-close change) × volume ×
            typical price ((H+L+C)/3, a VWAP approximation). Weekly/monthly values are sums of
            the daily series, not recomputed on resampled bars.</li>
          <li><strong>CMF (20)</strong> — Chaikin Money Flow over 20 bars of the active timeframe:
            Σ(money-flow volume) / Σ(volume), where money-flow multiplier =
            ((C−L)−(H−C))/(H−L).</li>
          <li><strong>OBV RoC</strong> — On-Balance Volume change over the configured lookback,
            divided by average bar volume: net accumulation speed in "average bars of volume".
            Rising = accelerating accumulation.</li>
          <li><strong>RS momentum (rotation signal)</strong> — z-score of the rate of change of
            the price ratio vs SPY.</li>
          <li><strong>Relative volume</strong> — current bar volume ÷ 20-bar average; flags the
            conviction behind a move.</li>
          <li><strong>Rotation quadrant (RRG-style)</strong> — x: 100 + z(RS ratio vs its rolling
            window); y: 100 + z(smoothed momentum of x). Quadrants: Leading (x&gt;100, y&gt;100),
            Weakening (x&gt;100, y&lt;100), Lagging (both &lt;100), Improving (x&lt;100, y&gt;100).</li>
          <li><strong>Divergences</strong> — price up ≥ 2% over the lookback while CMF deteriorates
            and net flow / OBV indicate outflow (bearish), or the mirror image (bullish).</li>
          <li><strong>Share-count flows</strong> — Δ shares outstanding × price ≈ true ETF
            creation/redemption flow. Yahoo's shares history is spotty; when unavailable for a
            ticker, the drill-down says so explicitly rather than faking it.</li>
        </ul>
        <p>
          All z-scores are computed against each sector's own trailing history
          (window: {comp && JSON.stringify(comp.zscore_window)} bars) and clipped to ±3.
        </p>
        <h3>Data caveats</h3>
        <ul>
          <li>Yahoo Finance data is end-of-day / ~15-min delayed, not tick-level real-time.</li>
          <li>Yahoo intraday volume for the current session can be incomplete until the close.</li>
          <li>Weekly bars are labeled by Friday; monthly bars by month-end. Partial periods at
            the right edge reflect data through the latest session.</li>
        </ul>
      </div>
    </div>
  );
}
