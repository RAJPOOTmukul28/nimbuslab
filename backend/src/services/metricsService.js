const { getHostsWithUsage } = require('./placementService');

function makeMetricId() {
  const crypto = require('crypto');
  return `met-${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Records current live host utilisation for all 4 physical hosts into host_metrics.
 */
async function recordHostSnapshots(client, isSimulated = false) {
  const hosts = await getHostsWithUsage(client);
  const recordedAt = new Date().toISOString();

  for (const h of hosts) {
    await client.query(
      `INSERT INTO host_metrics (id, host_id, used_vcpu, used_ram_gb, cpu_util_pct, ram_util_pct, is_simulated, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        makeMetricId(),
        h.id,
        h.usedVcpu,
        h.usedRamGb,
        h.cpuUtilPct,
        h.ramUtilPct,
        isSimulated,
        recordedAt,
      ]
    );
  }
  return recordedAt;
}

/**
 * Returns structured heatmap matrix data: ordered hosts × recent time slots.
 */
async function getHeatmapData(client, limitSlots = 16) {
  const hostsRes = await client.query(`SELECT id, name, status FROM hosts ORDER BY id ASC`);
  const metricsRes = await client.query(
    `SELECT host_id, used_vcpu, used_ram_gb, cpu_util_pct, ram_util_pct, is_simulated, recorded_at
     FROM host_metrics
     ORDER BY recorded_at DESC
     LIMIT $1`,
    [limitSlots * Math.max(1, hostsRes.rows.length) * 2]
  );

  // Group snapshots by rounded timestamp (to 1-second buckets so all 4 hosts align)
  const bucketMap = new Map();
  for (const row of metricsRes.rows) {
    const dt = new Date(row.recorded_at);
    const bucketKey = new Date(Math.floor(dt.getTime() / 1000) * 1000).toISOString();
    if (!bucketMap.has(bucketKey)) {
      bucketMap.set(bucketKey, {
        timestamp: bucketKey,
        isSimulated: Boolean(row.is_simulated),
        values: {},
      });
    }
    const bucket = bucketMap.get(bucketKey);
    bucket.values[row.host_id] = {
      usedVcpu: Number(row.used_vcpu),
      usedRamGb: Number(row.used_ram_gb),
      cpuUtilPct: Number(row.cpu_util_pct),
      ramUtilPct: Number(row.ram_util_pct),
      isSimulated: Boolean(row.is_simulated),
    };
  }

  // Sort chronologically and keep latest `limitSlots` buckets
  const slots = Array.from(bucketMap.values())
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-limitSlots);

  return {
    hosts: hostsRes.rows,
    slots,
  };
}

module.exports = { recordHostSnapshots, getHeatmapData };
