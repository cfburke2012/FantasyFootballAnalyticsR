import { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import Heatmap from './components/Heatmap.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import RRG from './components/RRG.jsx';
import Divergences from './components/Divergences.jsx';
import SectorDetail from './components/SectorDetail.jsx';
import HoldingsPage from './components/HoldingsPage.jsx';

const api = (p) => fetch(p).then((r) => {
  if (!r.ok) throw new Error(`${p} -> HTTP ${r.status}`);
  return r.json();
});

// Hash routing: '' -> dashboard, '#/holdings/XLK' -> holdings page.
function parseHash() {
  const m = window.location.hash.match(/^#\/holdings\/([A-Za-z]+)$/);
  return m ? { page: 'holdings', ticker: m[1].toUpperCase() } : { page: 'dashboard' };
}

export default function App() {
  const [route, setRoute] = useState(parseHash());
  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [timeframe, setTimeframe] = useState('daily');
  const [meta, setMeta] = useState(null);
  const [dash, setDash] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadMeta = useCallback(() => api('/api/meta').then(setMeta).catch((e) => setError(e.message)), []);

  useEffect(() => { loadMeta(); }, [loadMeta]);

  useEffect(() => {
    setDash(null);
    api(`/api/dashboard/${timeframe}`).then(setDash).catch((e) => setError(e.message));
  }, [timeframe]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetch('/api/refresh', { method: 'POST' });
      await loadMeta();
      setDash(await api(`/api/dashboard/${timeframe}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, [timeframe, loadMeta]);

  // Auto-refresh: re-pull the latest (delayed) snapshot from Yahoo on a timer.
  const autoMin = meta?.auto_refresh_minutes ?? 0;
  useEffect(() => {
    if (!autoMin) return undefined;
    const id = setInterval(onRefresh, autoMin * 60 * 1000);
    return () => clearInterval(id);
  }, [autoMin, onRefresh]);

  if (error) return <div className="error-box">Failed to load: {error}</div>;

  if (route.page === 'holdings') {
    return (
      <div className="app">
        <HoldingsPage ticker={route.ticker} />
      </div>
    );
  }

  const source = meta?.data?.source;

  return (
    <div className="app">
      <Header
        meta={meta}
        timeframe={timeframe}
        setTimeframe={setTimeframe}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
      {source === 'sample' && (
        <div className="sample-banner">
          ◈ SAMPLE DATA — Yahoo Finance is unreachable from this host, so a deterministic
          synthetic dataset is shown to demonstrate the app. Run on a machine with internet
          access (or hit Refresh once connectivity returns) for live market data.
        </div>
      )}
      {source === 'stale-cache' && (
        <div className="stale-banner">
          ⚠ STALE DATA — Yahoo Finance is currently unreachable; showing the last cached
          fetch ({meta?.data?.data_as_of}). Hit Refresh to retry.
        </div>
      )}
      {!dash ? (
        <div className="loading">Loading {timeframe} analytics…</div>
      ) : (
        <div className="grid">
          <div className="panel full">
            <Heatmap dash={dash} timeframe={timeframe} onSelect={setSelected} />
          </div>
          <div className="panel">
            <Leaderboard dash={dash} selected={selected} onSelect={setSelected} />
          </div>
          <div className="panel">
            <RRG dash={dash} timeframe={timeframe} onSelect={setSelected} />
            <Divergences dash={dash} onSelect={setSelected} />
          </div>
          {selected && (
            <div className="panel full">
              <SectorDetail ticker={selected} timeframe={timeframe} onClose={() => setSelected(null)} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
