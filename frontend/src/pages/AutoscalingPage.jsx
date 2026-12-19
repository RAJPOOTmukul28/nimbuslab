import { useEffect, useState } from 'react';
import { TrendingUp, Plus, Zap } from 'lucide-react';
import { api } from '../api';

export default function AutoscalingPage({ osImages, tenants, isAdmin, userTenantId, onScaled, notify }) {
  const [groups, setGroups] = useState([]);
  const [cpuDrafts, setCpuDrafts] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    name: '',
    tenantId: userTenantId || tenants[0]?.id || '',
    minVms: 1,
    maxVms: 4,
    cpuThreshold: 75,
    templateVcpu: 2,
    templateRamGb: 4,
    templateOsImage: osImages[0]?.id || 'alpine-3.20',
  });

  async function loadGroups() {
    try {
      const res = await api.getAutoscalingGroups();
      setGroups(res.groups);
      const map = {};
      for (const g of res.groups) map[g.id] = g.currentAvgCpu;
      setCpuDrafts(map);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadGroups();
  }, []);

  async function handleEvaluate(group) {
    setBusyId(group.id);
    try {
      const res = await api.evaluateAutoscalingGroup(group.id, Number(cpuDrafts[group.id] ?? group.currentAvgCpu));
      notify(res.message, res.scaled ? 'success' : 'info');
      await loadGroups();
      if (res.scaled) onScaled();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    try {
      await api.createAutoscalingGroup(form);
      notify('Auto-scaling group created.', 'success');
      setShowCreate(false);
      setForm({ ...form, name: '' });
      await loadGroups();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div>
      <div className="alert alert-info">
        <TrendingUp size={18} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <strong>Bonus Feature — Auto-Scaling Groups:</strong> Adjust a group’s simulated
          average CPU load and click <strong>Evaluate</strong>. When average CPU exceeds the
          threshold and running VMs &lt; max, a new VM is launched automatically from the group template
          using the active placement policy.
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <h3 className="card-title">Configured Auto-Scaling Groups ({groups.length})</h3>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(!showCreate)}>
            <Plus size={14} /> New Group
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreate} style={{ background: '#f8fafc', padding: 14, borderRadius: 10, marginBottom: 16, border: '1px solid #e2e8f0' }}>
            <div className="form-row">
              <div className="form-group">
                <label>Group Name</label>
                <input
                  className="form-control"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Exam Portal Pool"
                  required
                />
              </div>
              {isAdmin && (
                <div className="form-group">
                  <label>Tenant</label>
                  <select
                    className="form-control"
                    value={form.tenantId}
                    onChange={(e) => setForm({ ...form, tenantId: e.target.value })}
                  >
                    {tenants.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>CPU Threshold (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  className="form-control"
                  value={form.cpuThreshold}
                  onChange={(e) => setForm({ ...form, cpuThreshold: Number(e.target.value) })}
                />
              </div>
              <div className="form-group">
                <label>Max VMs</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  className="form-control"
                  value={form.maxVms}
                  onChange={(e) => setForm({ ...form, maxVms: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Template vCPU / RAM (GB)</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    className="form-control"
                    value={form.templateVcpu}
                    onChange={(e) => setForm({ ...form, templateVcpu: Number(e.target.value) })}
                  />
                  <input
                    type="number"
                    min={1}
                    max={32}
                    className="form-control"
                    value={form.templateRamGb}
                    onChange={(e) => setForm({ ...form, templateRamGb: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Template OS Image</label>
                <select
                  className="form-control"
                  value={form.templateOsImage}
                  onChange={(e) => setForm({ ...form, templateOsImage: e.target.value })}
                >
                  {osImages.map((img) => (
                    <option key={img.id} value={img.id}>{img.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCreate(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm">Save Group</button>
            </div>
          </form>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {groups.map((g) => {
            const draftCpu = cpuDrafts[g.id] ?? g.currentAvgCpu;
            const over = draftCpu > g.cpuThreshold;
            return (
              <div
                key={g.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: 16,
                  background: '#fff',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15.5 }}>{g.name}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      Tenant: {g.tenantName} · Template: {g.templateVcpu} vCPU / {g.templateRamGb} GB · {g.templateOsImage}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="badge badge-blue">
                      Running: {g.runningVmCount} / {g.maxVms}
                    </span>
                    <span className={`badge ${over ? 'badge-stopped' : 'badge-running'}`}>
                      Threshold: {g.cpuThreshold}%
                    </span>
                  </div>
                </div>

                <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                      <span>Simulated Group Avg CPU</span>
                      <strong style={{ color: over ? '#dc2626' : '#059669' }}>{draftCpu}%</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftCpu}
                      onChange={(e) =>
                        setCpuDrafts({ ...cpuDrafts, [g.id]: Number(e.target.value) })
                      }
                      style={{ width: '100%' }}
                    />
                  </div>

                  <button
                    className={`btn btn-sm ${over ? 'btn-emerald' : 'btn-secondary'}`}
                    disabled={busyId === g.id}
                    onClick={() => handleEvaluate(g)}
                  >
                    <Zap size={14} />
                    {busyId === g.id ? 'Evaluating…' : 'Evaluate & Scale'}
                  </button>
                </div>

                <div style={{ marginTop: 10, fontSize: 12, color: '#475569' }}>
                  Last status: <strong>{g.lastAction || 'Idle'}</strong>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
