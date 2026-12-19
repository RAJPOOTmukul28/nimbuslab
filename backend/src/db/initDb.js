const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getPool } = require('./pool');
const {
  INITIAL_HOSTS,
  DEFAULT_PLACEMENT_POLICY,
} = require('../config/systemConfig');

function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

async function runSchema(client) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await client.query(sql);
}

async function seedIfEmpty(client) {
  // 1. Default placement policy
  await client.query(
    `INSERT INTO settings (key, value)
     VALUES ('placement_policy', $1)
     ON CONFLICT (key) DO NOTHING`,
    [DEFAULT_PLACEMENT_POLICY]
  );

  // 2. Seed the 4 physical hosts strictly from systemConfig.js
  for (const h of INITIAL_HOSTS) {
    await client.query(
      `INSERT INTO hosts (id, name, zone, physical_cores, physical_ram_gb, virtual_vcpu, virtual_ram_gb, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [
        h.id,
        h.name,
        h.zone,
        h.physicalCores,
        h.physicalRamGb,
        h.virtualVcpu,
        h.virtualRamGb,
      ]
    );
  }

  // 3. Seed demo tenants
  const tenants = [
    { id: 'cse-lab-a', name: 'CSE Lab A', department: 'CSE' },
    { id: 'aiml-proj-1', name: 'AIML Project Group 1', department: 'CSE AIML' },
    { id: 'ds-lab-b', name: 'DS Analytics Lab', department: 'CSE DS' },
  ];
  for (const t of tenants) {
    await client.query(
      `INSERT INTO tenants (id, name, department)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO NOTHING`,
      [t.id, t.name, t.department]
    );
  }

  // 4. Seed default demo users (credentials documented in README for evaluators)
  const adminHash = await bcrypt.hash('admin123', 10);
  const tenantHash = await bcrypt.hash('tenant123', 10);

  const users = [
    {
      id: 'user-admin',
      email: 'admin@nimbuslab.edu',
      passwordHash: adminHash,
      fullName: 'Lab Administrator',
      role: 'admin',
      tenantId: null,
    },
    {
      id: 'user-cse-lab-a',
      email: 'cselaba@nimbuslab.edu',
      passwordHash: tenantHash,
      fullName: 'CSE Lab A Faculty',
      role: 'tenant',
      tenantId: 'cse-lab-a',
    },
    {
      id: 'user-aiml-1',
      email: 'aiml1@nimbuslab.edu',
      passwordHash: tenantHash,
      fullName: 'AIML Project Lead',
      role: 'tenant',
      tenantId: 'aiml-proj-1',
    },
    {
      id: 'user-ds-lab-b',
      email: 'dslabb@nimbuslab.edu',
      passwordHash: tenantHash,
      fullName: 'Data Science Lab Lead',
      role: 'tenant',
      tenantId: 'ds-lab-b',
    },
  ];

  for (const u of users) {
    await client.query(
      `INSERT INTO users (id, email, password_hash, full_name, role, tenant_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO NOTHING`,
      [u.id, u.email, u.passwordHash, u.fullName, u.role, u.tenantId]
    );
  }

  // 5. Seed initial sample VMs & event log ONLY if the vms table is completely empty
  const vmCountRes = await client.query('SELECT COUNT(*)::int AS cnt FROM vms');
  const vmCount = Number(vmCountRes.rows[0].cnt);

  if (vmCount === 0) {
    const now = Date.now();
    const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();

    const sampleVms = [
      {
        id: 'vm-seed-py1',
        name: 'python-lab-batch1',
        tenantId: 'cse-lab-a',
        hostId: 'host-1',
        vcpu: 4,
        ramGb: 8,
        osImage: 'ubuntu-24.04',
        status: 'RUNNING',
        createdBy: 'user-cse-lab-a',
        events: [
          { type: 'CREATED', at: hoursAgo(4), reason: 'Initial lab VM placed via best-fit' },
        ],
      },
      {
        id: 'vm-seed-web1',
        name: 'webdev-sandbox',
        tenantId: 'cse-lab-a',
        hostId: 'host-1',
        vcpu: 2,
        ramGb: 4,
        osImage: 'debian-12',
        status: 'STOPPED',
        createdBy: 'user-cse-lab-a',
        events: [
          { type: 'CREATED', at: hoursAgo(6), reason: 'Initial sandbox placed via best-fit' },
          { type: 'STOPPED', at: hoursAgo(4), reason: 'Lab session ended; resources freed' },
          { type: 'STARTED', at: hoursAgo(2), reason: 'Evening practice restart' },
          { type: 'STOPPED', at: hoursAgo(1), reason: 'Paused after practice' },
        ],
      },
      {
        id: 'vm-seed-ml1',
        name: 'ml-notebook-node',
        tenantId: 'aiml-proj-1',
        hostId: 'host-2',
        vcpu: 8,
        ramGb: 16,
        osImage: 'ubuntu-24.04',
        status: 'RUNNING',
        createdBy: 'user-aiml-1',
        events: [
          { type: 'CREATED', at: hoursAgo(3), reason: 'AIML training workspace placed via best-fit' },
        ],
      },
      {
        id: 'vm-seed-ds1',
        name: 'postgres-analytics',
        tenantId: 'ds-lab-b',
        hostId: 'host-2',
        vcpu: 4,
        ramGb: 8,
        osImage: 'rocky-9',
        status: 'RUNNING',
        createdBy: 'user-ds-lab-b',
        events: [
          { type: 'CREATED', at: hoursAgo(2.5), reason: 'DS lab database node placed via best-fit' },
        ],
      },
    ];

    for (const vm of sampleVms) {
      await client.query(
        `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          vm.id,
          vm.name,
          vm.tenantId,
          vm.hostId,
          vm.vcpu,
          vm.ramGb,
          vm.osImage,
          vm.status,
          vm.createdBy,
          vm.events[0].at,
          vm.events[vm.events.length - 1].at,
        ]
      );

      for (const ev of vm.events) {
        await client.query(
          `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, vcpu, ram_gb, reason, actor_email, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            newId('evt'),
            vm.id,
            vm.tenantId,
            ev.type,
            vm.hostId,
            vm.vcpu,
            vm.ramGb,
            ev.reason,
            'system@nimbuslab.edu',
            ev.at,
          ]
        );
      }
    }

    // Seed one default auto-scaling group
    await client.query(
      `INSERT INTO autoscaling_groups
       (id, name, tenant_id, min_vms, max_vms, cpu_threshold, current_avg_cpu, template_vcpu, template_ram_gb, template_os_image, last_action)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO NOTHING`,
      [
        'asg-web-pool',
        'Web Lab Auto-Pool',
        'cse-lab-a',
        1,
        4,
        75,
        48,
        2,
        4,
        'alpine-3.20',
        'Healthy (below 75% CPU threshold)',
      ]
    );

    // Seed initial host metric snapshot points for immediate heatmap visibility
    for (let i = 5; i >= 0; i--) {
      const ts = hoursAgo(i * 0.5);
      const snapshots = [
        { id: 'host-1', vcpu: Math.min(24, 4 + (i % 2) * 2), ram: Math.min(32, 8 + (i % 2) * 4) },
        { id: 'host-2', vcpu: Math.min(24, 12 - (i === 5 ? 4 : 0)), ram: Math.min(32, 24 - (i === 5 ? 8 : 0)) },
        { id: 'host-3', vcpu: i % 3 === 0 ? 2 : 0, ram: i % 3 === 0 ? 4 : 0 },
        { id: 'host-4', vcpu: 0, ram: 0 },
      ];
      for (const s of snapshots) {
        await client.query(
          `INSERT INTO host_metrics (id, host_id, used_vcpu, used_ram_gb, cpu_util_pct, ram_util_pct, is_simulated, recorded_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            newId('met'),
            s.id,
            s.vcpu,
            s.ram,
            Number(((s.vcpu / 24) * 100).toFixed(2)),
            Number(((s.ram / 32) * 100).toFixed(2)),
            i > 0,
            ts,
          ]
        );
      }
    }
  }
}

async function initDb(options = { skipSeed: false }) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await runSchema(client);
    if (!options.skipSeed) {
      await seedIfEmpty(client);
    }
  } finally {
    client.release();
  }
}

if (require.main === module) {
  require('dotenv').config();
  initDb()
    .then(() => {
      console.log('[DB] Schema initialized and seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[DB] Initialization failed:', err);
      process.exit(1);
    });
}

module.exports = { initDb, runSchema, seedIfEmpty, newId };
