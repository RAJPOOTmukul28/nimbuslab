import { useState } from 'react';
import {
  Play,
  Square,
  Trash2,
  ArrowRightLeft,
  History,
  Plus,
} from 'lucide-react';
import { api } from '../api';
import MigrateVmModal from '../components/MigrateVmModal';
import VmEventsModal from '../components/VmEventsModal';

function statusBadgeClass(status) {
  if (status === 'RUNNING') return 'badge-running';
  if (status === 'STOPPED') return 'badge-stopped';
  return 'badge-terminated';
}

export default function VmsPage({
  vms,
  hosts,
  isAdmin,
  onRefresh,
  onOpenCreateVm,
  notify,
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [migrateTarget, setMigrateTarget] = useState(null);
  const [eventsVmId, setEventsVmId] = useState(null);

  const filtered = vms.filter((vm) => {
    if (statusFilter !== 'ALL' && vm.status !== statusFilter) return false;
    if (
      search &&
      !`${vm.name} ${vm.tenantName} ${vm.hostName} ${vm.osImage}`
        .toLowerCase()
        .includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  async function handleAction(vm, action) {
    if (action === 'terminate' && !window.confirm(`Permanently terminate VM "${vm.name}"?`)) {
      return;
    }
    setBusyId(vm.id);
    try {
      const res = await api.vmAction(vm.id, action);
      notify(res.message, 'success');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            className="form-control"
            style={{ width: 220 }}
            placeholder="Search VM, tenant, OS…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="form-control"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All statuses ({vms.length})</option>
            <option value="RUNNING">Running</option>
            <option value="STOPPED">Stopped</option>
            <option value="TERMINATED">Terminated</option>
          </select>
        </div>

        <button className="btn btn-primary" onClick={onOpenCreateVm}>
          <Plus size={15} /> Create VM
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>VM Name</th>
              {isAdmin && <th>Tenant</th>}
              <th>Host</th>
              <th>Size</th>
              <th>OS Image</th>
              <th>Status</th>
              <th>Bill So Far</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                  No virtual machines match this filter.
                </td>
              </tr>
            ) : (
              filtered.map((vm) => (
                <tr key={vm.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{vm.name}</div>
                    <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                      {vm.id}
                    </div>
                  </td>
                  {isAdmin && <td>{vm.tenantName}</td>}
                  <td>
                    <span className="mono" style={{ fontSize: 12.5 }}>
                      {vm.hostName}
                    </span>
                  </td>
                  <td>
                    {vm.vcpu} vCPU · {vm.ramGb} GB
                  </td>
                  <td style={{ fontSize: 12.5 }}>{vm.osImage}</td>
                  <td>
                    <span className={`badge ${statusBadgeClass(vm.status)}`}>
                      <span className="badge-dot" />
                      {vm.status}
                    </span>
                  </td>
                  <td>
                    <strong>₹{(vm.billing?.totalCostInr ?? 0).toFixed(2)}</strong>
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {(vm.billing?.totalHours ?? 0).toFixed(2)}h billed
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      {vm.status === 'STOPPED' && (
                        <button
                          className="btn btn-emerald btn-sm"
                          disabled={busyId === vm.id}
                          onClick={() => handleAction(vm, 'start')}
                          title="Restart VM (auto-migrates if host is full)"
                        >
                          <Play size={13} /> Start
                        </button>
                      )}
                      {vm.status === 'RUNNING' && (
                        <button
                          className="btn btn-secondary btn-sm"
                          disabled={busyId === vm.id}
                          onClick={() => handleAction(vm, 'stop')}
                          title="Stop VM (frees CPU & RAM, stays on host)"
                        >
                          <Square size={12} /> Stop
                        </button>
                      )}
                      {isAdmin && vm.status === 'RUNNING' && (
                        <button
                          className="btn btn-secondary btn-sm"
                          disabled={busyId === vm.id}
                          onClick={() => setMigrateTarget(vm)}
                          title="Live migrate VM to another host"
                        >
                          <ArrowRightLeft size={13} /> Migrate
                        </button>
                      )}
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEventsVmId(vm.id)}
                        title="View event log"
                      >
                        <History size={13} />
                      </button>
                      {vm.status !== 'TERMINATED' && (
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={busyId === vm.id}
                          onClick={() => handleAction(vm, 'terminate')}
                          title="Terminate permanently"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {migrateTarget && (
        <MigrateVmModal
          vm={migrateTarget}
          hosts={hosts}
          onClose={() => setMigrateTarget(null)}
          onMigrated={(res) => {
            setMigrateTarget(null);
            notify(res.message, 'success');
            onRefresh();
          }}
        />
      )}

      {eventsVmId && (
        <VmEventsModal vmId={eventsVmId} onClose={() => setEventsVmId(null)} />
      )}
    </div>
  );
}
