import { useEffect, useState } from 'react';
import { X, History } from 'lucide-react';
import { api } from '../api';

export default function VmEventsModal({ vmId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getVmDetail(vmId)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [vmId]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <History size={18} /> VM Event History
          </h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {!data && !error && <p style={{ fontSize: 13, color: '#64748b' }}>Loading events…</p>}

        {data && (
          <>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 14, fontSize: 13 }}>
              <span>VM: <strong>{data.vm.name}</strong></span>
              <span>Host: <strong>{data.vm.hostName}</strong></span>
              <span>Size: <strong>{data.vm.vcpu} vCPU / {data.vm.ramGb} GB</strong></span>
              <span>Total Billed: <strong>₹{data.vm.billing.totalCostInr.toFixed(2)}</strong></span>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Event</th>
                    <th>Host Move</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.map((e) => (
                    <tr key={e.id}>
                      <td className="mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                        {new Date(e.createdAt).toLocaleString()}
                      </td>
                      <td>
                        <span className="badge badge-blue">{e.eventType}</span>
                      </td>
                      <td className="mono" style={{ fontSize: 11.5 }}>
                        {e.fromHostId && e.toHostId
                          ? `${e.fromHostId} → ${e.toHostId}`
                          : e.toHostId || e.fromHostId || '—'}
                      </td>
                      <td style={{ fontSize: 12.5 }}>{e.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
