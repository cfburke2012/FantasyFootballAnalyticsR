import {
  ScatterChart, Scatter, XAxis, YAxis, ZAxis, ReferenceLine, ReferenceArea,
  Tooltip, ResponsiveContainer, Label,
} from 'recharts';
import { SECTOR_COLORS, fmtNum } from '../format.js';

function quadrant(x, y) {
  if (x >= 100 && y >= 100) return 'Leading';
  if (x >= 100) return 'Weakening';
  if (y >= 100) return 'Improving';
  return 'Lagging';
}

function TrailTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tooltip">
      <div className="t-title">{p.ticker} · {p.name}</div>
      <div className="t-row"><span className="k">Date</span><span>{p.date}</span></div>
      <div className="t-row"><span className="k">RS-Ratio</span><span className="num">{fmtNum(p.x)}</span></div>
      <div className="t-row"><span className="k">RS-Momentum</span><span className="num">{fmtNum(p.y)}</span></div>
      <div className="t-row"><span className="k">Quadrant</span><span>{quadrant(p.x, p.y)}</span></div>
      {p.head && <div className="t-row"><span className="k"></span><span>● current position</span></div>}
    </div>
  );
}

// Head = large labeled dot, tail points shrink with age.
function makeShape(color, trailLen) {
  return (props) => {
    const { cx, cy, payload } = props;
    if (cx == null || cy == null) return null;
    if (payload.head) {
      return (
        <g>
          <circle cx={cx} cy={cy} r={7} fill={color} stroke="#0b0e14" strokeWidth={1.5} />
          <text x={cx + 10} y={cy + 4} fill={color} fontSize={11.5} fontWeight={700}>
            {payload.ticker}
          </text>
        </g>
      );
    }
    const r = 1.5 + 2 * (payload.i / trailLen);
    return <circle cx={cx} cy={cy} r={r} fill={color} fillOpacity={0.55} />;
  };
}

export default function RRG({ dash, timeframe, onSelect }) {
  const series = dash.rrg.map((s) => ({
    ...s,
    points: s.trail.map((p, i) => ({
      ...p, ticker: s.ticker, name: s.name, i,
      head: i === s.trail.length - 1,
    })).filter((p) => p.x != null && p.y != null),
  })).filter((s) => s.points.length > 0);

  const xs = series.flatMap((s) => s.points.map((p) => p.x));
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  const pad = 0.6;
  const xd = [Math.min(...xs, 99) - pad, Math.max(...xs, 101) + pad + 0.8]; // extra room for labels
  const yd = [Math.min(...ys, 99) - pad, Math.max(...ys, 101) + pad];

  return (
    <div>
      <h2>Rotation Quadrant (RRG-style)</h2>
      <div className="sub">
        x: relative strength vs SPY · y: momentum of that relative strength · tail = last{' '}
        {series[0]?.points.length ?? ''} {timeframe} periods. Clockwise rotation is typical:
        Improving → Leading → Weakening → Lagging. Click a label to drill down.
      </div>
      <ResponsiveContainer width="100%" height={420}>
        <ScatterChart margin={{ top: 8, right: 8, bottom: 8, left: -18 }}>
          <ReferenceArea x1={100} x2={xd[1]} y1={100} y2={yd[1]} fill="#26a69a" fillOpacity={0.05}>
            <Label value="LEADING" position="insideTopRight" fill="#26a69a" fontSize={11} fontWeight={700} opacity={0.7} />
          </ReferenceArea>
          <ReferenceArea x1={100} x2={xd[1]} y1={yd[0]} y2={100} fill="#e0a93e" fillOpacity={0.04}>
            <Label value="WEAKENING" position="insideBottomRight" fill="#e0a93e" fontSize={11} fontWeight={700} opacity={0.7} />
          </ReferenceArea>
          <ReferenceArea x1={xd[0]} x2={100} y1={yd[0]} y2={100} fill="#ef5350" fillOpacity={0.04}>
            <Label value="LAGGING" position="insideBottomLeft" fill="#ef5350" fontSize={11} fontWeight={700} opacity={0.7} />
          </ReferenceArea>
          <ReferenceArea x1={xd[0]} x2={100} y1={100} y2={yd[1]} fill="#5b8def" fillOpacity={0.04}>
            <Label value="IMPROVING" position="insideTopLeft" fill="#5b8def" fontSize={11} fontWeight={700} opacity={0.7} />
          </ReferenceArea>
          <XAxis
            type="number" dataKey="x" domain={xd} tickCount={7}
            tick={{ fill: '#7d8597', fontSize: 10.5 }} stroke="#1f2533"
            tickFormatter={(v) => v.toFixed(1)}
          />
          <YAxis
            type="number" dataKey="y" domain={yd} tickCount={7}
            tick={{ fill: '#7d8597', fontSize: 10.5 }} stroke="#1f2533"
            tickFormatter={(v) => v.toFixed(1)}
          />
          <ZAxis range={[30, 30]} />
          <ReferenceLine x={100} stroke="#2a3145" />
          <ReferenceLine y={100} stroke="#2a3145" />
          <Tooltip content={<TrailTip />} cursor={{ strokeDasharray: '3 3', stroke: '#4d5466' }} />
          {series.map((s) => (
            <Scatter
              key={s.ticker}
              data={s.points}
              fill={SECTOR_COLORS[s.ticker]}
              line={{ stroke: SECTOR_COLORS[s.ticker], strokeWidth: 1.2, strokeOpacity: 0.5 }}
              shape={makeShape(SECTOR_COLORS[s.ticker], s.points.length)}
              onClick={() => onSelect(s.ticker)}
              isAnimationActive={false}
            />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
