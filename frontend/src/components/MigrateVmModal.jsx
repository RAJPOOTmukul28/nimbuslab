import { useState } from 'react';
import { ArrowRightLeft, X, AlertCircle } from 'lucide-react';
import { api } from '../api';

export default function MigrateVmModal({ vm, hosts, onClose, onMigrated }) {
  const candidates = hosts.filter((h) => h.id !== vm.hostId);
  const [targetHostId, setTargetHostId] = useState(candidates[0]?.id || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.vmAction(vm.id, 'migrate', targetHostId);
      onMigrated(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ArrowRightLeft size={18} /> Live Migrate VM
          </h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: '#475569', marginTop: 0 }}>
          Move <strong>{vm.name}</strong> ({vm.vcpu} vCPU, {vm.ramGb} GB RAM) from{' '}
          <strong>{vm.hostName}</strong> to another host with enough free capacity.
        </p>

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{error}</div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Target Physical Host</label>
            <select
              className="form-control"
              value={targetHostId}
              onChange={(e) => setTargetHostId(e.target.value)}
            >
              {candidates.map((h) => {
                const fits = h.freeVcpu >= vm.vcpu && h.freeRamGb >= vm.ramGb;
                return (
                  <option key={h.id} value={h.id}>
                    {h.name} — {h.freeVcpu} free vCPU, {h.freeRamGb} GB free RAM{' '}
                    {h.status === 'POWERED_OFF' ? '(Powered Off — will wake)' : ''}{' '}
                    {fits ? '✓ Fits' : '✗ Insufficient capacity'}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Migrating…' : 'Migrate Now'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
