import { Cpu, HardDrive, Power, Server } from 'lucide-react';

function meterClass(pct, base = '') {
  if (pct >= 85) return `meter-fill danger`;
  if (pct >= 65) return `meter-fill warn`;
  return `meter-fill ${base}`;
}

export default function HostCard({ host, isAdmin }) {
  const isOff = host.status === 'POWERED_OFF';

  return (
    <div className={`host-card ${isOff ? 'powered-off' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <Server size={18} color={isOff ? '#4338ca' : '#2563eb'} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{host.name}</div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
              Zone: {host.zone} · {host.id}
            </div>
          </div>
        </div>
        <span className={`badge ${isOff ? 'badge-off' : 'badge-running'}`}>
          {isOff ? <Power size={11} /> : <span className="badge-dot" />}
          {isOff ? 'POWERED OFF' : 'ACTIVE'}
        </span>
      </div>

      {/* Physical vs Virtual (After 1.5x CPU Overcommit) */}
      <div className="host-spec-box">
        <div>
          <div style={{ color: '#64748b', fontSize: 10.5, fontWeight: 600 }}>PHYSICAL</div>
          <div style={{ fontWeight: 600 }}>
            {host.physicalCores} cores · {host.physicalRamGb} GB
          </div>
        </div>
        <div>
          <div style={{ color: '#64748b', fontSize: 10.5, fontWeight: 600 }}>
            VIRTUAL (1.5× CPU)
          </div>
          <div style={{ fontWeight: 600 }}>
            {host.virtualVcpu} vCPU · {host.virtualRamGb} GB
          </div>
        </div>
      </div>

      {/* CPU Usage */}
      <div>
        <div className="host-cap-row">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <Cpu size={13} /> vCPU
          </span>
          <span>
            <strong>{host.usedVcpu}</strong> / {host.virtualVcpu} used ({host.freeVcpu} free)
          </span>
        </div>
        <div className="meter">
          <div
            className={meterClass(host.cpuUtilPct)}
            style={{ width: `${Math.min(100, host.cpuUtilPct)}%` }}
          />
        </div>
      </div>

      {/* RAM Usage (Never Overcommitted) */}
      <div>
        <div className="host-cap-row">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <HardDrive size={13} /> RAM
          </span>
          <span>
            <strong>{host.usedRamGb}</strong> / {host.virtualRamGb} GB ({host.freeRamGb} GB free)
          </span>
        </div>
        <div className="meter">
          <div
            className={meterClass(host.ramUtilPct, 'ram')}
            style={{ width: `${Math.min(100, host.ramUtilPct)}%` }}
          />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#475569' }}>
        <span>Running VMs: <strong>{host.runningVmCount}</strong></span>
        <span>Stopped VMs: <strong>{host.stoppedVmCount}</strong></span>
      </div>

      {isAdmin && host.vms && host.vms.length > 0 && (
        <div className="host-vm-chips">
          {host.vms.map((vm) => (
            <span
              key={vm.id}
              className={`vm-chip ${vm.status === 'STOPPED' ? 'stopped' : ''}`}
              title={`${vm.name} (${vm.vcpu} vCPU, ${vm.ramGb} GB) · ${vm.status}`}
            >
              {vm.name} · {vm.vcpu}c/{vm.ramGb}G
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
