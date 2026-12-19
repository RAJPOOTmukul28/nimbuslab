import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api';

const EVENT_FILTERS = [
  '',
  'CREATED',
  'STARTED',
  'STOPPED',
  'TERMINATED',
  'MIGRATED',
  'AUTO_MIGRATED',
  'CONSOLIDATED_MIGRATION',
  'AUTOSCALE_LAUNCH',
  'HOST_POWERED_OFF',
  'HOST_POWERED_ON',
  'PLACEMENT_POLICY_CHANGED',
];

export default function EventsPage({ notify }) {
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);

  async function load(type = filter) {
    setLoading(true);
    try {
      const res = await api.getEvents(type);
      setEvents(res.events);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(filter);
  }, [filter]);

  return (
    <div className="card">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h3 className="card-title">Audit & Lifecycle Event Log ({events.length})</h3>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Source of truth for migrations, autoscaling, power states, and billing.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <select
            className="form-control"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {EVENT_FILTERS.map((f) => (
              <option key={f || 'ALL'} value={f}>
                {f || 'All event types'}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary btn-sm" onClick={() => load(filter)}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Event Type</th>
              <th>VM</th>
              <th>Tenant</th>
              <th>Host Transition</th>
              <th>Reason / Details</th>
              <th>Actor</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                  Loading event log…
                </td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                  No events match this filter.
                </td>
              </tr>
            ) : (
              events.map((e) => (
                <tr key={e.id}>
                  <td className="mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                    {new Date(e.createdAt).toLocaleString()}
                  </td>
                  <td>
                    <span className="badge badge-blue">{e.eventType}</span>
                  </td>
                  <td>{e.vmName || '—'}</td>
                  <td>{e.tenantName || 'Cluster'}</td>
                  <td className="mono" style={{ fontSize: 11.5 }}>
                    {e.fromHostId && e.toHostId
                      ? `${e.fromHostId} → ${e.toHostId}`
                      : e.toHostId || e.fromHostId || '—'}
                  </td>
                  <td style={{ fontSize: 12.5 }}>{e.reason}</td>
                  <td style={{ fontSize: 11.5, color: '#64748b' }}>{e.actorEmail}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
