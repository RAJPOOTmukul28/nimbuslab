import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { api } from '../api';
import HeatmapChart from '../components/HeatmapChart';

export default function HeatmapPage({ isAdmin, notify }) {
  const [data, setData] = useState(null);
  const [metric, setMetric] = useState('cpu');
  const [recording, setRecording] = useState(false);

  async function load() {
    try {
      const res = await api.getHeatmap(14);
      setData(res);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSnapshot() {
    setRecording(true);
    try {
      const res = await api.recordSnapshot();
      setData(res);
      notify('Captured live host utilisation snapshot.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRecording(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h3 className="card-title">Host Utilisation Heatmap Over Time (Bonus Feature)</h3>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Every VM create, start, stop, migration, and consolidation records a fresh PostgreSQL snapshot.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div className="segmented">
            <button className={metric === 'cpu' ? 'active' : ''} onClick={() => setMetric('cpu')}>
              CPU %
            </button>
            <button className={metric === 'ram' ? 'active' : ''} onClick={() => setMetric('ram')}>
              RAM %
            </button>
          </div>
          {isAdmin && (
            <button className="btn btn-secondary btn-sm" onClick={handleSnapshot} disabled={recording}>
              <Camera size={14} /> {recording ? 'Capturing…' : 'Capture Snapshot'}
            </button>
          )}
        </div>
      </div>

      <HeatmapChart data={data} metric={metric} />
    </div>
  );
}
