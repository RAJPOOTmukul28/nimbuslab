-- NimbusLab Persistent Schema (PostgreSQL — Neon / Supabase Free)

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'CSE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'tenant')),
  tenant_id TEXT REFERENCES tenants(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL DEFAULT 'rack-a',
  physical_cores INTEGER NOT NULL,
  physical_ram_gb INTEGER NOT NULL,
  virtual_vcpu INTEGER NOT NULL,
  virtual_ram_gb INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'POWERED_OFF')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS autoscaling_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  min_vms INTEGER NOT NULL DEFAULT 1,
  max_vms INTEGER NOT NULL DEFAULT 5,
  cpu_threshold INTEGER NOT NULL DEFAULT 75,
  current_avg_cpu INTEGER NOT NULL DEFAULT 30,
  template_vcpu INTEGER NOT NULL,
  template_ram_gb INTEGER NOT NULL,
  template_os_image TEXT NOT NULL,
  last_scaled_at TIMESTAMPTZ,
  last_action TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  host_id TEXT NOT NULL REFERENCES hosts(id),
  vcpu INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  os_image TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RUNNING', 'STOPPED', 'TERMINATED')),
  autoscaling_group_id TEXT REFERENCES autoscaling_groups(id),
  created_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vm_events (
  id TEXT PRIMARY KEY,
  vm_id TEXT REFERENCES vms(id),
  tenant_id TEXT REFERENCES tenants(id),
  event_type TEXT NOT NULL,
  from_host_id TEXT,
  to_host_id TEXT,
  vcpu INTEGER,
  ram_gb INTEGER,
  reason TEXT,
  actor_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS host_metrics (
  id TEXT PRIMARY KEY,
  host_id TEXT NOT NULL REFERENCES hosts(id),
  used_vcpu INTEGER NOT NULL,
  used_ram_gb INTEGER NOT NULL,
  cpu_util_pct NUMERIC(5,2) NOT NULL,
  ram_util_pct NUMERIC(5,2) NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vms_tenant ON vms(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vms_host ON vms(host_id);
CREATE INDEX IF NOT EXISTS idx_vms_status ON vms(status);
CREATE INDEX IF NOT EXISTS idx_vm_events_vm ON vm_events(vm_id);
CREATE INDEX IF NOT EXISTS idx_vm_events_tenant ON vm_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vm_events_created ON vm_events(created_at);
CREATE INDEX IF NOT EXISTS idx_host_metrics_host_time ON host_metrics(host_id, recorded_at);
