import { useState } from 'react';
import { Minimize2, Zap, Plus } from 'lucide-react';
import HostCard from '../components/HostCard';
import { api } from '../api';

export default function DashboardPage({
  hostsData,
  config,
  isAdmin,
  onPolicyChange,
  onConsolidated,
  onOpenCreateVm,
  notify,
}) {
  const [consolidating, setConsolidating] = useState(false);
  const [lastConsolidation, setLastConsolidation] = useState(null);

  if (!hostsData) {
    return <div className="card">Loading cluster hosts…</div>;
  }

  const { totals, hosts, placementPolicy, energySavingCurrent } = hostsData;

  async function handleConsolidate() {
    setConsolidating(true);
    try {
      const res = await api.consolidateHosts();
      setLastConsolidation(res);
      notify(
        `Consolidated cluster: ${res.migrationsCount} VM(s) moved, ${res.poweredOffHostCount} host(s) powered off, saving ${res.energySaved.wattsSaved}W (~₹${res.energySaved.costSavedPerMonthInr}/mo).`,
        'success'
      );
      onConsolidated();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setConsolidating(false);
    }
  }

  return (
    <div>
      {/* KPI Summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Active Physical Hosts</div>
          <div className="kpi-value">
            {totals.activeHosts} / {hosts.length}
          </div>
          <div className="kpi-sub">
            {totals.poweredOffHosts > 0
              ? `${totals.poweredOffHosts} powered off (saving ${energySavingCurrent.wattsSaved}W)`
              : `${totals.physicalCores} physical cores total`}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">vCPU Allocation (1.5× Overcommit)</div>
          <div className="kpi-value">
            {totals.usedVcpu} / {totals.virtualVcpu}
          </div>
          <div className="kpi-sub">{totals.freeVcpu} vCPU free across cluster</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">RAM Allocation (Never Overcommitted)</div>
          <div className="kpi-value">
            {totals.usedRamGb} / {totals.virtualRamGb} GB
          </div>
          <div className="kpi-sub">{totals.freeRamGb} GB free across cluster</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Workloads</div>
          <div className="kpi-value">{totals.runningVms} running</div>
          <div className="kpi-sub">{totals.stoppedVms} stopped (staying on hosts)</div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                PLACEMENT POLICY
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                {isAdmin ? (
                  <div className="segmented">
                    <button
                      className={placementPolicy === 'best-fit' ? 'active' : ''}
                      onClick={() => onPolicyChange('best-fit')}
                    >
                      Best-Fit
                    </button>
                    <button
                      className={placementPolicy === 'first-fit' ? 'active' : ''}
                      onClick={() => onPolicyChange('first-fit')}
                    >
                      First-Fit
                    </button>
                  </div>
                ) : (
                  <span className="badge badge-blue">{placementPolicy.toUpperCase()}</span>
                )}
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  {placementPolicy === 'best-fit'
                    ? 'Packs into host with least remaining RAM'
                    : 'Places on first host (Host-1 → Host-4) that fits'}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {isAdmin && (
              <button
                className="btn btn-emerald"
                onClick={handleConsolidate}
                disabled={consolidating}
              >
                <Minimize2 size={15} />
                {consolidating ? 'Consolidating…' : 'Consolidate Hosts'}
              </button>
            )}
            <button className="btn btn-primary" onClick={onOpenCreateVm}>
              <Plus size={15} /> Launch VM
            </button>
          </div>
        </div>
      </div>

      {/* Energy Saved Result Banner */}
      {(lastConsolidation || energySavingCurrent.wattsSaved > 0) && (
        <div className="alert alert-success">
          <Zap size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Energy Savings Active:</strong>{' '}
            {lastConsolidation ? (
              <>
                Packed VMs onto <strong>{lastConsolidation.activeHostCount}</strong> host(s)
                ({lastConsolidation.migrationsCount} migrated), powering off{' '}
                <strong>{lastConsolidation.poweredOffHostCount}</strong> empty host(s).
                Saving <strong>{lastConsolidation.energySaved.wattsSaved} W</strong> (
                <strong>{lastConsolidation.energySaved.kwhPerMonthSaved} kWh/month</strong>,{' '}
                <strong>₹{lastConsolidation.energySaved.costSavedPerMonthInr}/month</strong>,{' '}
                <strong>{lastConsolidation.energySaved.co2KgPerMonthSaved} kg CO₂/month</strong>).
              </>
            ) : (
              <>
                <strong>{totals.poweredOffHosts}</strong> empty host(s) currently powered off,
                saving <strong>{energySavingCurrent.wattsSaved} W</strong> (~
                <strong>{energySavingCurrent.kwhPerMonthSaved} kWh/month</strong>,{' '}
                <strong>₹{energySavingCurrent.costSavedPerMonthInr}/month</strong>).
              </>
            )}
          </div>
        </div>
      )}

      {/* 4 Physical Host Cards */}
      <div className="hosts-grid">
        {hosts.map((host) => (
          <HostCard key={host.id} host={host} isAdmin={isAdmin} />
        ))}
      </div>

      {config && (
        <div style={{ marginTop: 14, fontSize: 12, color: '#64748b' }}>
          Rates: <strong>₹{config.parameters.billingRates.vcpuPerHourInr}/vCPU-hr</strong> ·{' '}
          <strong>₹{config.parameters.billingRates.ramGbPerHourInr}/GB-hr RAM</strong> ·
          Config file: <code className="mono">{config.configFile}</code>
        </div>
      )}
    </div>
  );
}
