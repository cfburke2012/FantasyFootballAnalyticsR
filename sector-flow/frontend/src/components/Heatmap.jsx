import { useState } from 'react';
import { flowColor, fmtNum } from '../format.js';

export default function Heatmap({ dash, timeframe, onSelect }) {
  const [tip, setTip] = useState(null);
  const dates = dash.dates;
  const nTicks = 8;
  const tickEvery = Math.max(1, Math.round(dates.length / nTicks));

  return (
    <div>
      <h2>Sector Flow Heatmap</h2>
      <div className="sub">
        Net signed dollar flow per {timeframe === 'daily' ? 'day' : timeframe === 'weekly' ? 'week' : 'month'},
        scaled by each sector's average dollar volume (±3 capped). Green = money in, red = money out.
        Click a sector to drill down; double-click for its holdings.
      </div>
      <div className="heatmap">
        {dash.heatmap.map((row) => (
          <div className="hm-row" key={row.ticker}>
            <div
              className="hm-label"
              onClick={() => onSelect(row.ticker)}
              onDoubleClick={() => { window.location.hash = `#/holdings/${row.ticker}`; }}
              title={`Click: ${row.name} drill-down · Double-click: holdings & performance`}
            >
              <span className="tk">{row.ticker}</span>
              <span className="nm">{row.name}</span>
            </div>
            <div className="hm-cells">
              {row.cells.map((c) => (
                <div
                  key={c.date}
                  className="hm-cell"
                  style={{ background: flowColor(c.value) }}
                  onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, row, cell: c })}
                  onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, row, cell: c })}
                  onMouseLeave={() => setTip(null)}
                  onClick={() => onSelect(row.ticker)}
                />
              ))}
            </div>
          </div>
        ))}
        <div className="hm-axis">
          {dates.map((d, i) => (
            <span key={d}>{i % tickEvery === 0 ? d.slice(timeframe === 'monthly' ? 0 : 5) : ''}</span>
          ))}
        </div>
      </div>
      <div className="hm-legend">
        <span>Outflow</span><span className="bar" /><span>Inflow</span>
        <span style={{ marginLeft: 12 }}>intensity = flow ÷ avg dollar volume</span>
      </div>
      {tip && (
        <div className="hover-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
          <div className="tooltip">
            <div className="t-title">{tip.row.ticker} · {tip.cell.date}</div>
            <div className="t-row">
              <span className="k">Flow intensity</span>
              <span className="num">{tip.cell.value == null ? '–' : fmtNum(tip.cell.value)}</span>
            </div>
            <div className="t-row">
              <span className="k">Reading</span>
              <span>{tip.cell.value > 0.5 ? 'strong inflow' : tip.cell.value > 0 ? 'mild inflow' : tip.cell.value < -0.5 ? 'strong outflow' : tip.cell.value < 0 ? 'mild outflow' : 'flat'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
