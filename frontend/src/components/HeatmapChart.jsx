function cellColor(pct) {
  if (pct <= 0) return { bg: '#f1f5f9', fg: '#64748b' };
  if (pct < 25) return { bg: '#dbeafe', fg: '#1e3a8a' };
  if (pct < 50) return { bg: '#93c5fd', fg: '#0f172a' };
  if (pct < 75) return { bg: '#fbbf24', fg: '#0f172a' };
  if (pct < 90) return { bg: '#f97316', fg: '#ffffff' };
  return { bg: '#dc2626', fg: '#ffffff' };
}

export default function HeatmapChart({ data, metric }) {
  const hosts = data?.hosts || [];
  const slots = data?.slots || [];

  if (hosts.length === 0 || slots.length === 0) {
    return (
      <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
        No utilisation snapshots recorded yet. Launch or modify a VM to capture metrics.
      </div>
    );
  }

  const colTemplate = `110px repeat(${slots.length}, minmax(54px, 1fr))`;

  return (
    <div className="heatmap-wrap">
      <div className="heatmap-grid" style={{ gridTemplateColumns: colTemplate }}>
        {/* Header row */}
        <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b' }}>HOST \ TIME</div>
        {slots.map((slot) => (
          <div
            key={slot.timestamp}
            style={{
              fontSize: 10.5,
              color: '#64748b',
              textAlign: 'center',
              whiteSpace: 'nowrap',
            }}
            title={new Date(slot.timestamp).toLocaleString()}
          >
            {new Date(slot.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
            {slot.isSimulated ? '*' : ''}
          </div>
        ))}

        {/* Host rows */}
        {hosts.map((host) => (
          <>
            <div key={`${host.id}-lbl`} style={{ fontWeight: 600, fontSize: 13 }}>
              {host.name}
            </div>
            {slots.map((slot) => {
              const point = slot.values?.[host.id];
              const pct = point
                ? metric === 'ram'
                  ? point.ramUtilPct
                  : point.cpuUtilPct
                : 0;
              const { bg, fg } = cellColor(pct);
              const tip = point
                ? `${host.name} at ${new Date(slot.timestamp).toLocaleString()}\nCPU: ${point.cpuUtilPct}% (${point.usedVcpu}/24 vCPU)\nRAM: ${point.ramUtilPct}% (${point.usedRamGb}/32 GB)${
                    point.isSimulated ? '\n(Initial seeded sample)' : ''
                  }`
                : `${host.name}: no sample`;

              return (
                <div
                  key={`${host.id}-${slot.timestamp}`}
                  className="heatmap-cell"
                  style={{ background: bg, color: fg }}
                  title={tip}
                >
                  {Math.round(pct)}%
                </div>
              );
            })}
          </>
        ))}
      </div>

      {/* Color legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginTop: 14,
          fontSize: 11.5,
          color: '#475569',
          flexWrap: 'wrap',
        }}
      >
        <span>Legend:</span>
        {[
          { label: '0%', pct: 0 },
          { label: '1–24%', pct: 15 },
          { label: '25–49%', pct: 40 },
          { label: '50–74%', pct: 60 },
          { label: '75–89%', pct: 80 },
          { label: '90–100%', pct: 95 },
        ].map((item) => {
          const { bg } = cellColor(item.pct);
          return (
            <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  background: bg,
                  border: '1px solid rgba(15,23,42,0.1)',
                }}
              />
              {item.label}
            </span>
          );
        })}
        <span style={{ color: '#94a3b8' }}>* Initial seeded sample</span>
      </div>
    </div>
  );
}
