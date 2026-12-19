import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ReceiptIndianRupee } from 'lucide-react';
import { api } from '../api';

export default function BillingPage({ isAdmin, userTenantId, tenants, notify }) {
  const [selectedTenantId, setSelectedTenantId] = useState(
    isAdmin ? tenants[0]?.id || 'cse-lab-a' : userTenantId
  );
  const [bill, setBill] = useState(null);
  const [expandedVm, setExpandedVm] = useState(null);
  const [loading, setLoading] = useState(true);

  async function loadBill(tenantId) {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await api.getTenantBill(tenantId);
      setBill(res);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBill(selectedTenantId);
  }, [selectedTenantId]);

  return (
    <div>
      <div className="alert alert-info">
        <ReceiptIndianRupee size={18} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <strong>Event-Log Metering (Never time since creation):</strong> Every bill is
          calculated by pairing each VM’s <code className="mono">CREATED</code>/<code className="mono">STARTED</code>{' '}
          event with its <code className="mono">STOPPED</code>/<code className="mono">TERMINATED</code>{' '}
          event at <strong>₹3.00/vCPU-hr</strong> + <strong>₹0.50/GB-hr RAM</strong>. Click any VM row to inspect exact Running periods.
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div>
            <h3 className="card-title">
              Tenant Bill {bill ? `— ${bill.tenant.name}` : ''}
            </h3>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              Simulated currency (₹) · No real money charged · Method: <code className="mono">event-log</code>
            </div>
          </div>

          {isAdmin && (
            <select
              className="form-control"
              style={{ width: 240 }}
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(e.target.value)}
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.department})
                </option>
              ))}
            </select>
          )}
        </div>

        {loading && <p style={{ color: '#64748b', fontSize: 13 }}>Calculating bill from event log…</p>}

        {!loading && bill && (
          <>
            <div className="kpi-grid" style={{ marginBottom: 18 }}>
              <div className="kpi-card">
                <div className="kpi-label">Total Billed (₹)</div>
                <div className="kpi-value">₹{bill.summary.totalCostInr.toFixed(2)}</div>
                <div className="kpi-sub">{bill.summary.vmCount} total VMs</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">CPU Charge (₹3 / vCPU-hr)</div>
                <div className="kpi-value">₹{bill.summary.cpuCostInr.toFixed(2)}</div>
                <div className="kpi-sub">Billed only during Running intervals</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">RAM Charge (₹0.50 / GB-hr)</div>
                <div className="kpi-value">₹{bill.summary.ramCostInr.toFixed(2)}</div>
                <div className="kpi-sub">RAM is never overcommitted</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Total Running Hours</div>
                <div className="kpi-value">{bill.summary.totalRunningHours.toFixed(2)} h</div>
                <div className="kpi-sub">{bill.summary.runningVmCount} currently running</div>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 32 }}></th>
                    <th>VM Name</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th>Periods</th>
                    <th>Billed Time</th>
                    <th>CPU (₹)</th>
                    <th>RAM (₹)</th>
                    <th>Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {bill.vms.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                        No VMs recorded for this tenant yet.
                      </td>
                    </tr>
                  ) : (
                    bill.vms.map((vm) => {
                      const isOpen = expandedVm === vm.vmId;
                      return (
                        <>
                          <tr
                            key={vm.vmId}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setExpandedVm(isOpen ? null : vm.vmId)}
                          >
                            <td>{isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</td>
                            <td>
                              <strong>{vm.vmName}</strong>
                            </td>
                            <td>{vm.vcpu} vCPU · {vm.ramGb} GB</td>
                            <td>
                              <span
                                className={`badge ${
                                  vm.status === 'RUNNING'
                                    ? 'badge-running'
                                    : vm.status === 'STOPPED'
                                    ? 'badge-stopped'
                                    : 'badge-terminated'
                                }`}
                              >
                                {vm.status}
                              </span>
                            </td>
                            <td>{vm.periodCount}</td>
                            <td>{vm.totalHours.toFixed(3)} h</td>
                            <td>₹{vm.cpuCostInr.toFixed(2)}</td>
                            <td>₹{vm.ramCostInr.toFixed(2)}</td>
                            <td>
                              <strong>₹{vm.totalCostInr.toFixed(2)}</strong>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr key={`${vm.vmId}-exp`} className="expand-row">
                              <td colSpan={9}>
                                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                                  Running Periods from Event Log ({vm.periods.length})
                                </div>
                                {vm.periods.length === 0 ? (
                                  <div style={{ fontSize: 12, color: '#64748b' }}>
                                    No running intervals found.
                                  </div>
                                ) : (
                                  <table style={{ background: '#fff', border: '1px solid #e2e8f0' }}>
                                    <thead>
                                      <tr>
                                        <th>Started At</th>
                                        <th>Stopped At</th>
                                        <th>Duration</th>
                                        <th>CPU ₹</th>
                                        <th>RAM ₹</th>
                                        <th>Period Total ₹</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {vm.periods.map((p, idx) => (
                                        <tr key={idx}>
                                          <td className="mono" style={{ fontSize: 11.5 }}>
                                            {new Date(p.startedAt).toLocaleString()}
                                          </td>
                                          <td className="mono" style={{ fontSize: 11.5 }}>
                                            {p.ongoing
                                              ? 'Still running (live)'
                                              : new Date(p.stoppedAt).toLocaleString()}
                                          </td>
                                          <td>{p.durationHours.toFixed(3)} h</td>
                                          <td>₹{p.cpuCostInr.toFixed(3)}</td>
                                          <td>₹{p.ramCostInr.toFixed(3)}</td>
                                          <td>
                                            <strong>₹{p.totalCostInr.toFixed(3)}</strong>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
