const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { newDb } = require('pg-mem');

const { setPool } = require('../src/db/pool');
const { initDb } = require('../src/db/initDb');
const { createApp } = require('../src/app');
const { calculateVmBillingFromEvents } = require('../src/services/billingService');

let app;
let adminToken;
let cseToken;
let aimlToken;

test.before(async () => {
  process.env.ROLL_NO = '2300320100999';
  process.env.JWT_SECRET = 'test-secret-key-nimbuslab';
  process.env.CORS_ORIGIN = '*';

  // Use pg-mem ONLY inside the automated test suite (production always uses real PostgreSQL)
  const memDb = newDb();
  const pgAdapter = memDb.adapters.createPg();
  const testPool = new pgAdapter.Pool();
  setPool(testPool);

  await initDb({ skipSeed: false });
  app = createApp();

  // Authenticate demo accounts
  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@nimbuslab.edu', password: 'admin123' });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  const cseLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'cselaba@nimbuslab.edu', password: 'tenant123' });
  assert.equal(cseLogin.status, 200);
  cseToken = cseLogin.body.token;

  const aimlLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'aiml1@nimbuslab.edu', password: 'tenant123' });
  assert.equal(aimlLogin.status, 200);
  aimlToken = aimlLogin.body.token;
});

test('GET /health returns roll_no, problem=1, and commit', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.roll_no, '2300320100999');
  assert.equal(res.body.problem, 1);
  assert.equal(typeof res.body.commit, 'string');
  assert.ok(res.body.commit.length > 0);
  assert.equal(res.body.db, 'connected');
});

test('GET /api/config and /api/hosts match Page 1 system parameters exactly', async () => {
  const cfg = await request(app)
    .get('/api/config')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(cfg.status, 200);
  assert.equal(cfg.body.parameters.physicalHosts, 4);
  assert.equal(cfg.body.parameters.coresPerHost, 16);
  assert.equal(cfg.body.parameters.ramGbPerHost, 32);
  assert.equal(cfg.body.parameters.cpuOvercommitRatio, 1.5);
  assert.equal(cfg.body.parameters.vcpuPerHost, 24);
  assert.equal(cfg.body.parameters.ramOvercommitted, false);
  assert.equal(cfg.body.parameters.defaultPlacementPolicy, 'best-fit');
  assert.equal(cfg.body.parameters.billingRates.vcpuPerHourInr, 3);
  assert.equal(cfg.body.parameters.billingRates.ramGbPerHourInr, 0.5);
  assert.ok(cfg.body.osImages.length >= 4);

  const hostsRes = await request(app)
    .get('/api/hosts')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(hostsRes.status, 200);
  assert.equal(hostsRes.body.hosts.length, 4);
  assert.equal(hostsRes.body.totals.virtualVcpu, 96);
  assert.equal(hostsRes.body.totals.virtualRamGb, 128);
});

test('Tenant isolation blocks cross-tenant VM and bill access', async () => {
  // CSE tenant sees only CSE VMs
  const cseVms = await request(app)
    .get('/api/vms')
    .set('Authorization', `Bearer ${cseToken}`);
  assert.equal(cseVms.status, 200);
  assert.ok(cseVms.body.vms.length > 0);
  assert.ok(cseVms.body.vms.every((vm) => vm.tenantId === 'cse-lab-a'));

  // CSE tenant CANNOT view AIML bill
  const forbiddenBill = await request(app)
    .get('/api/tenants/aiml-proj-1/bill')
    .set('Authorization', `Bearer ${cseToken}`);
  assert.equal(forbiddenBill.status, 403);

  // CSE tenant CANNOT modify AIML VM
  const forbiddenPatch = await request(app)
    .patch('/api/vms/vm-seed-ml1')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({ action: 'stop' });
  assert.equal(forbiddenPatch.status, 403);

  // CSE tenant CAN view own bill
  const ownBill = await request(app)
    .get('/api/tenants/cse-lab-a/bill')
    .set('Authorization', `Bearer ${cseToken}`);
  assert.equal(ownBill.status, 200);
  assert.equal(ownBill.body.billingMethod, 'event-log');
  assert.equal(ownBill.body.tenant.id, 'cse-lab-a');
});

test('Placement uses Best-Fit by default and Admin can switch to First-Fit', async () => {
  // Current seeded running usage:
  // Host-1: 4 vCPU, 8 GB RAM used (24 GB free)
  // Host-2: 12 vCPU, 24 GB RAM used (8 GB free)
  // Host-3: 0 vCPU, 0 GB RAM used (32 GB free)
  // Host-4: 0 vCPU, 0 GB RAM used (32 GB free)
  // Requesting 2 vCPU, 8 GB RAM under BEST-FIT MUST pick Host-2 (leaves 0 GB RAM)!
  const createBestFit = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({
      name: 'best-fit-probe',
      vcpu: 2,
      ramGb: 8,
      osImage: 'ubuntu-24.04',
    });
  assert.equal(createBestFit.status, 201);
  assert.equal(createBestFit.body.placement.hostId, 'host-2');

  // Switch policy to FIRST-FIT (admin only)
  const tenantSwitch = await request(app)
    .patch('/api/config/placement')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({ policy: 'first-fit' });
  assert.equal(tenantSwitch.status, 403);

  const adminSwitch = await request(app)
    .patch('/api/config/placement')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ policy: 'first-fit' });
  assert.equal(adminSwitch.status, 200);
  assert.equal(adminSwitch.body.activePlacementPolicy, 'first-fit');

  // Now Host-2 has 0 GB free RAM; Host-1 is first with room -> picks Host-1
  const createFirstFit = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({
      name: 'first-fit-probe',
      vcpu: 2,
      ramGb: 4,
      osImage: 'debian-12',
    });
  assert.equal(createFirstFit.status, 201);
  assert.equal(createFirstFit.body.placement.hostId, 'host-1');

  // Cleanup probes & restore best-fit
  await request(app)
    .patch(`/api/vms/${createBestFit.body.vm.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'terminate' });
  await request(app)
    .patch(`/api/vms/${createFirstFit.body.vm.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'terminate' });
  await request(app)
    .patch('/api/config/placement')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ policy: 'best-fit' });
});

test('Rejects oversized VM request with exact human-readable reason', async () => {
  // Explicitly place 16 GB blockers onto host-3 and host-4 (host-1 is empty -> put blocker on host-1 too)
  const fill1 = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'fill-1', tenantId: 'cse-lab-a', vcpu: 4, ramGb: 16, osImage: 'ubuntu-24.04' });
  const fill2 = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'fill-2', tenantId: 'cse-lab-a', vcpu: 4, ramGb: 16, osImage: 'ubuntu-24.04' });
  const fill3 = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'fill-3', tenantId: 'cse-lab-a', vcpu: 4, ramGb: 16, osImage: 'ubuntu-24.04' });
  const fill4 = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'fill-4', tenantId: 'cse-lab-a', vcpu: 4, ramGb: 16, osImage: 'ubuntu-24.04' });

  // Force at least 16 GB used on every host that might still be empty
  const hostsNow = await request(app)
    .get('/api/hosts')
    .set('Authorization', `Bearer ${adminToken}`);
  const fillers = [fill1, fill2, fill3, fill4].map((r) => r.body.vm);
  const emptyHosts = hostsNow.body.hosts.filter((h) => h.freeRamGb >= 28);
  for (let i = 0; i < emptyHosts.length; i++) {
    const donor = fillers[i];
    await request(app)
      .patch(`/api/vms/${donor.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'migrate', targetHostId: emptyHosts[i].id });
  }

  const reject = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({ name: 'too-big-ram', vcpu: 2, ramGb: 28, osImage: 'ubuntu-24.04' });
  assert.equal(reject.status, 409);
  assert.match(reject.body.error, /No host has 28 GB free RAM/i);

  for (const f of fillers) {
    await request(app)
      .patch(`/api/vms/${f.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'terminate' });
  }
});

test('Live migration enforces admin role, checks capacity, and logs event', async () => {
  // Tenant cannot migrate
  const denied = await request(app)
    .patch('/api/vms/vm-seed-py1')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({ action: 'migrate', targetHostId: 'host-3' });
  assert.equal(denied.status, 403);

  // Admin migrates vm-seed-py1 (4 vCPU, 8 GB) to host-3
  const ok = await request(app)
    .patch('/api/vms/vm-seed-py1')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'migrate', targetHostId: 'host-3' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.vm.hostId, 'host-3');

  // Verify migration event exists
  const detail = await request(app)
    .get('/api/vms/vm-seed-py1')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.ok(detail.body.events.some((e) => e.eventType === 'MIGRATED'));
});

test('Stop frees resources while keeping host; restart auto-migrates if host is full', async () => {
  // Create VM on host-4
  const created = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'restart-test', tenantId: 'aiml-proj-1', vcpu: 4, ramGb: 12, osImage: 'fedora-40' });
  assert.equal(created.status, 201);
  const vmId = created.body.vm.id;
  const origHost = created.body.vm.hostId;

  // Move to host-4 explicitly if not already there
  if (origHost !== 'host-4') {
    const mig = await request(app)
      .patch(`/api/vms/${vmId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'migrate', targetHostId: 'host-4' });
    assert.equal(mig.status, 200, `Expected migrate to host-4 to succeed, got: ${JSON.stringify(mig.body)}`);
    assert.equal(mig.body.vm.hostId, 'host-4');
  }

  // Stop it — stays on host-4
  const stopped = await request(app)
    .patch(`/api/vms/${vmId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'stop' });
  assert.equal(stopped.status, 200);
  assert.equal(stopped.body.vm.status, 'STOPPED');
  assert.equal(stopped.body.vm.hostId, 'host-4');

  // Occupy host-4 with a 28 GB VM
  const blocker = await request(app)
    .post('/api/vms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'host4-blocker', tenantId: 'aiml-proj-1', vcpu: 4, ramGb: 28, osImage: 'ubuntu-24.04' });
  assert.equal(blocker.status, 201);
  if (blocker.body.vm.hostId !== 'host-4') {
    await request(app)
      .patch(`/api/vms/${blocker.body.vm.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'migrate', targetHostId: 'host-4' });
  }

  // Restart -> host-4 is full, should auto-migrate!
  const restarted = await request(app)
    .patch(`/api/vms/${vmId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'start' });
  assert.equal(restarted.status, 200);
  assert.equal(restarted.body.autoMigrated, true);
  assert.notEqual(restarted.body.vm.hostId, 'host-4');

  // Clean up
  await request(app)
    .patch(`/api/vms/${vmId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'terminate' });
  await request(app)
    .patch(`/api/vms/${blocker.body.vm.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'terminate' });
});

test('Billing calculates strictly from event log periods, NEVER time since creation', () => {
  const vm = {
    id: 'vm-bill-check',
    name: 'billing-unit',
    tenant_id: 'cse-lab-a',
    vcpu: 4,
    ram_gb: 8,
    os_image: 'ubuntu-24.04',
    status: 'STOPPED',
  };
  // Created 10 hours ago, stopped after 1 hour, restarted 30 mins later for 1 hour -> total = 2 hours ONLY!
  const base = Date.parse('2026-12-19T00:00:00.000Z');
  const events = [
    { event_type: 'CREATED', created_at: new Date(base).toISOString(), vcpu: 4, ram_gb: 8 },
    { event_type: 'STOPPED', created_at: new Date(base + 1 * 3600e3).toISOString(), vcpu: 4, ram_gb: 8 },
    { event_type: 'STARTED', created_at: new Date(base + 5 * 3600e3).toISOString(), vcpu: 4, ram_gb: 8 },
    { event_type: 'STOPPED', created_at: new Date(base + 6 * 3600e3).toISOString(), vcpu: 4, ram_gb: 8 },
  ];
  const nowMs = base + 10 * 3600e3;

  const bill = calculateVmBillingFromEvents(vm, events, nowMs);
  assert.equal(bill.periodCount, 2);
  assert.equal(bill.totalHours, 2);
  // CPU: 2h * 4 vCPU * ₹3 = ₹24; RAM: 2h * 8 GB * ₹0.50 = ₹8; Total = ₹32
  assert.equal(bill.cpuCostInr, 24);
  assert.equal(bill.ramCostInr, 8);
  assert.equal(bill.totalCostInr, 32);
});

test('Consolidation bonus packs VMs, powers off empty hosts, and reports energy saved', async () => {
  const res = await request(app)
    .post('/api/hosts/consolidate')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.poweredOffHostCount >= 1);
  assert.ok(res.body.energySaved.wattsSaved > 0);
  assert.ok(res.body.energySaved.kwhPerMonthSaved > 0);
});

test('Auto-scaling bonus launches a new VM when average CPU exceeds threshold', async () => {
  const groupsRes = await request(app)
    .get('/api/autoscaling')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(groupsRes.status, 200);
  const groupId = groupsRes.body.groups[0].id;

  const evalRes = await request(app)
    .post(`/api/autoscaling/${groupId}/evaluate`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ currentAvgCpu: 92 });
  assert.equal(evalRes.status, 200);
  assert.equal(evalRes.body.scaled, true);
  assert.ok(evalRes.body.launchedVm?.id);
});

test('AI sizing bonus returns valid structured VM recommendation', async () => {
  const aiRes = await request(app)
    .post('/api/ai/recommend')
    .set('Authorization', `Bearer ${cseToken}`)
    .send({ prompt: 'a Linux machine for a Python lab of 40 students' });
  assert.equal(aiRes.status, 200);
  assert.ok(aiRes.body.vcpu >= 2);
  assert.ok(aiRes.body.ramGb >= 4);
  assert.ok(aiRes.body.osImage);
  assert.ok(aiRes.body.reasoning);
});

test('Heatmap metrics endpoint returns host rows and time buckets', async () => {
  const res = await request(app)
    .get('/api/metrics/heatmap')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.hosts.length, 4);
  assert.ok(res.body.slots.length >= 1);
});
