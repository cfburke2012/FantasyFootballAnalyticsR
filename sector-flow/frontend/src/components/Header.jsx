import { useState } from 'react';
import InfoModal from './InfoModal.jsx';

const TF_LABELS = { daily: 'Daily · 60d', weekly: 'Weekly · 52w', monthly: 'Monthly · 36m' };
const SOURCE_LABELS = {
  live: 'LIVE (Yahoo)', cache: 'CACHED', 'stale-cache': 'STALE CACHE', sample: 'SAMPLE DATA',
};

function ageText(min) {
  if (min == null) return '';
  if (min < 90) return `${Math.round(min)}m ago`;
  if (min < 60 * 36) return `${(min / 60).toFixed(1)}h ago`;
  return `${(min / 1440).toFixed(1)}d ago`;
}

export default function Header({ meta, timeframe, setTimeframe, onRefresh, refreshing }) {
  const [showInfo, setShowInfo] = useState(false);
  const d = meta?.data;
  return (
    <div className="header">
      <h1>SECTOR MONEY FLOW <span>/ GICS rotation tracker</span></h1>
      <div className="tf-toggle">
        {Object.entries(TF_LABELS).map(([tf, label]) => (
          <button
            key={tf}
            className={tf === timeframe ? 'active' : ''}
            onClick={() => setTimeframe(tf)}
            title={`Switch to the ${tf} view`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="spacer" />
      {d && (
        <span
          className={`badge ${d.source}`}
          title={`Data source: ${d.source}. Last fetch: ${d.fetched_at ?? 'n/a'}. Latest bar: ${d.data_as_of ?? 'n/a'}.`}
        >
          <span className="dot" />
          {SOURCE_LABELS[d.source] ?? d.source} · as of {d.data_as_of} · {ageText(d.age_minutes)}
        </span>
      )}
      <button className="icon-btn" onClick={onRefresh} disabled={refreshing} title="Force a re-fetch from Yahoo Finance">
        {refreshing ? 'Refreshing…' : '⟳ Refresh'}
      </button>
      <button className="icon-btn" onClick={() => setShowInfo(true)} title="Methodology: how every metric and the composite score are computed">
        ⓘ Methodology
      </button>
      {showInfo && <InfoModal meta={meta} onClose={() => setShowInfo(false)} />}
    </div>
  );
}
