import { useEffect, useState } from 'react';
import {
  ComposedChart, Line, Bar, Area, XAxis, YAxis, Tooltip, ReferenceLine,
  ResponsiveContainer, CartesianGrid, Cell,
} from 'recharts';
import { SECTOR_COLORS, fmtMoney, fmtNum, fmtPct, fmtVol, fmtX } from '../format.js';

const AXIS = { tick: { fill: '#7d8597', fontSize: 10 }, stroke: '#1f2533' };

function Tip({ active, payload, label, rows }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tooltip">
      <div className="t-title">{label}</div>
      {rows.map(([k, fn]) => (
        <div className="t-row" key={k}><span className="k">{k}</span><span className="num">{fn(p)}</span></div>
      ))}
    </div>
  );
}

function ChartBox({ title, children, height = 190 }) {
  return (
    <div className="chart-box">
      <div className="ct">{title}</div>
      <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
    </div>
  );
}

export default function SectorDetail({ ticker, timeframe, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    setD(null);
    fetch(`/api/sector/${ticker}?timeframe=${timeframe}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setD)
      .catch((e) => setErr(e.message));
  }, [ticker, timeframe]);

  if (err) return <div className="error-box">Drill-down failed: {err}</div>;
  if (!d) return <div className="loading">Loading {ticker}…</div>;

  const color = SECTOR_COLORS[ticker] ?? '#5b8def';
  const bars = d.bars;
  const last = bars[bars.length - 1];
  const first = bars[0];
  const chg = last && first ? (last.close / first.close - 1) * 100 : null;
  const tickFmt = (v) => (timeframe === 'monthly' ? v.slice(0, 7) : v.slice(5));

  return (
    <div>
      <div className="drill-header">
        <h2 style={{ margin: 0 }}>
          <span style={{ color }}>{d.ticker}</span> · {d.name}
        </h2>
        <span className="px num">${fmtNum(last?.close)}</span>
        <span className={`num ${chg >= 0 ? 'pos' : 'neg'}`}>{fmtPct(chg)} over view</span>
        <span style={{ color: 'var(--muted)' }}>
          rel vol {fmtX(last?.rel_volume)} · composite {fmtNum(last?.composite)}
        </span>
        <div className="spacer" style={{ flex: 1 }} />
        <button
          className="icon-btn"
          onClick={() => { window.location.hash = `#/holdings/${ticker}`; }}
          title="View this ETF's constituent holdings and their performance"
        >
          ⊞ Holdings
        </button>
        <button className="icon-btn" onClick={onClose}>✕ Close</button>
      </div>

      <div className="drill-grid">
        <ChartBox title={`Price & volume (${timeframe})`}>
          <ComposedChart data={bars} margin={{ top: 4, right: 6, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="#171c28" vertical={false} />
            <XAxis dataKey="date" {...AXIS} tickFormatter={tickFmt} minTickGap={40} />
            <YAxis yAxisId="px" domain={['auto', 'auto']} {...AXIS} tickFormatter={(v) => v.toFixed(0)} />
            <YAxis yAxisId="vol" orientation="right" hide domain={[0, (max) => max * 4]} />
            <Tooltip content={<Tip rows={[
              ['Close', (p) => `$${fmtNum(p.close)}`],
              ['O / H / L', (p) => `${fmtNum(p.open)} / ${fmtNum(p.high)} / ${fmtNum(p.low)}`],
              ['Volume', (p) => fmtVol(p.volume)],
              ['Rel volume', (p) => fmtX(p.rel_volume)],
            ]} />} />
            <Bar yAxisId="vol" dataKey="volume" fill="#2a3145" isAnimationActive={false} />
            <Area yAxisId="px" type="monotone" dataKey="close" stroke={color} strokeWidth={1.8}
                  fill={color} fillOpacity={0.08} isAnimationActive={false} dot={false} />
          </ComposedChart>
        </ChartBox>

        <ChartBox title="Signed dollar flow per bar">
          <ComposedChart data={bars} margin={{ top: 4, right: 6, left: -2, bottom: 0 }}>
            <CartesianGrid stroke="#171c28" vertical={false} />
            <XAxis dataKey="date" {...AXIS} tickFormatter={tickFmt} minTickGap={40} />
            <YAxis {...AXIS} tickFormatter={(v) => fmtMoney(v, { sign: false })} />
            <ReferenceLine y={0} stroke="#2a3145" />
            <Tooltip content={<Tip rows={[
              ['Net flow', (p) => fmtMoney(p.flow)],
              ['Volume', (p) => fmtVol(p.volume)],
            ]} />} />
            <Bar dataKey="flow" isAnimationActive={false}>
              {bars.map((b) => (
                <Cell key={b.date} fill={(b.flow ?? 0) >= 0 ? 'rgba(38,166,154,0.85)' : 'rgba(239,83,80,0.85)'} />
              ))}
            </Bar>
          </ComposedChart>
        </ChartBox>

        <ChartBox title="Chaikin Money Flow (20)" height={160}>
          <ComposedChart data={bars} margin={{ top: 4, right: 6, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="#171c28" vertical={false} />
            <XAxis dataKey="date" {...AXIS} tickFormatter={tickFmt} minTickGap={40} />
            <YAxis {...AXIS} domain={['auto', 'auto']} tickFormatter={(v) => v.toFixed(2)} />
            <ReferenceLine y={0} stroke="#2a3145" />
            <Tooltip content={<Tip rows={[['CMF(20)', (p) => fmtNum(p.cmf)]]} />} />
            <Area type="monotone" dataKey="cmf" stroke="#e0a93e" strokeWidth={1.5}
                  fill="#e0a93e" fillOpacity={0.10} isAnimationActive={false} dot={false} />
          </ComposedChart>
        </ChartBox>

        <ChartBox title="OBV (line) & OBV rate-of-change (bars)" height={160}>
          <ComposedChart data={bars} margin={{ top: 4, right: 6, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="#171c28" vertical={false} />
            <XAxis dataKey="date" {...AXIS} tickFormatter={tickFmt} minTickGap={40} />
            <YAxis yAxisId="obv" {...AXIS} tickFormatter={fmtVol} />
            <YAxis yAxisId="roc" orientation="right" {...AXIS} tickFormatter={(v) => v.toFixed(1)} />
            <ReferenceLine yAxisId="roc" y={0} stroke="#2a3145" />
            <Tooltip content={<Tip rows={[
              ['OBV', (p) => fmtVol(p.obv)],
              ['OBV RoC', (p) => `${fmtNum(p.obv_roc)} avg-vol/bar`],
            ]} />} />
            <Bar yAxisId="roc" dataKey="obv_roc" isAnimationActive={false}>
              {bars.map((b) => (
                <Cell key={b.date} fill={(b.obv_roc ?? 0) >= 0 ? 'rgba(38,166,154,0.5)' : 'rgba(239,83,80,0.5)'} />
              ))}
            </Bar>
            <Line yAxisId="obv" type="monotone" dataKey="obv" stroke="#5fb6d4" strokeWidth={1.5}
                  isAnimationActive={false} dot={false} />
          </ComposedChart>
        </ChartBox>

        <ChartBox title="Relative strength vs SPY (start = 100)" height={160}>
          <ComposedChart data={bars} margin={{ top: 4, right: 6, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="#171c28" vertical={false} />
            <XAxis dataKey="date" {...AXIS} tickFormatter={tickFmt} minTickGap={40} />
            <YAxis {...AXIS} domain={['auto', 'auto']} tickFormatter={(v) => v.toFixed(0)} />
            <Tooltip content={<Tip rows={[
              ['RS vs SPY', (p) => fmtNum(p.rs, 1)],
              ['SPY close', (p) => `$${fmtNum(p.spy)}`],
            ]} />} />
            <Line type="monotone" dataKey="rs" stroke={color} strokeWidth={1.8}
                  isAnimationActive={false} dot={false} />
          </ComposedChart>
        </ChartBox>

        <div className="chart-box">
          <div className="ct">ETF creation / redemption flow (share-count based)</div>
          {d.share_flow ? (
            <>
              <ResponsiveContainer width="100%" height={130}>
                <ComposedChart data={d.share_flow} margin={{ top: 4, right: 6, left: -2, bottom: 0 }}>
                  <XAxis dataKey="date" {...AXIS} tickFormatter={tickFmt} minTickGap={40} />
                  <YAxis {...AXIS} tickFormatter={(v) => fmtMoney(v, { sign: false })} />
                  <ReferenceLine y={0} stroke="#2a3145" />
                  <Tooltip content={<Tip rows={[['Creation/redemption', (p) => fmtMoney(p.value)]]} />} />
                  <Bar dataKey="value" isAnimationActive={false}>
                    {d.share_flow.map((b) => (
                      <Cell key={b.date} fill={(b.value ?? 0) >= 0 ? 'rgba(38,166,154,0.85)' : 'rgba(239,83,80,0.85)'} />
                    ))}
                  </Bar>
                </ComposedChart>
              </ResponsiveContainer>
              <div className="note">{d.share_flow_note}</div>
            </>
          ) : (
            <div className="empty" style={{ padding: '24px 10px' }}>
              {d.share_flow_note} Price/volume-based flow metrics above are unaffected.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
