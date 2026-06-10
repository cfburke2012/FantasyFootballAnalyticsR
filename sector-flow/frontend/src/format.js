// Number formatting: $1.2B, +2.4%, z = 1.8, 3.4x

export function fmtMoney(v, { sign = true } = {}) {
  if (v == null || !isFinite(v)) return '–';
  const s = v < 0 ? '-' : sign ? '+' : '';
  const a = Math.abs(v);
  if (a >= 1e12) return `${s}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(0)}K`;
  return `${s}$${a.toFixed(0)}`;
}

export function fmtPct(v, digits = 1) {
  if (v == null || !isFinite(v)) return '–';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

export function fmtZ(v) {
  if (v == null || !isFinite(v)) return '–';
  return `z = ${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
}

export function fmtNum(v, digits = 2) {
  if (v == null || !isFinite(v)) return '–';
  return v.toFixed(digits);
}

export function fmtX(v) {
  if (v == null || !isFinite(v)) return '–';
  return `${v.toFixed(1)}×`;
}

export function fmtVol(v) {
  if (v == null || !isFinite(v)) return '–';
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return `${v}`;
}

export const SECTOR_COLORS = {
  XLK: '#5b8def',
  XLF: '#37b48f',
  XLE: '#e0a93e',
  XLV: '#d96fb1',
  XLI: '#9a7ee8',
  XLP: '#7fb069',
  XLY: '#e8825a',
  XLU: '#5fb6d4',
  XLB: '#c2b04e',
  XLRE: '#b07ddb',
  XLC: '#5dd0c0',
};

// Diverging red -> neutral -> green for flow intensity in [-3, 3].
export function flowColor(v) {
  if (v == null || !isFinite(v)) return '#181c25';
  const t = Math.max(-1, Math.min(1, v / 3));
  if (t >= 0) {
    const a = 0.12 + 0.78 * t;
    return `rgba(38, 166, 154, ${a.toFixed(3)})`;
  }
  const a = 0.12 + 0.78 * -t;
  return `rgba(239, 83, 80, ${a.toFixed(3)})`;
}
