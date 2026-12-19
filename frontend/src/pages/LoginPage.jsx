import { useState } from 'react';
import { Cloud, ShieldCheck, Cpu, ReceiptIndianRupee, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { label: 'Admin (Full cluster access)', email: 'admin@nimbuslab.edu', pass: 'admin123' },
  { label: 'Tenant · CSE Lab A', email: 'cselaba@nimbuslab.edu', pass: 'tenant123' },
  { label: 'Tenant · AIML Project 1', email: 'aiml1@nimbuslab.edu', pass: 'tenant123' },
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('admin@nimbuslab.edu');
  const [password, setPassword] = useState('admin123');
  const [fullName, setFullName] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ fullName, email, password, tenantName, department });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-shell">
        {/* Left brand panel */}
        <div className="login-hero">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
              <div className="brand-icon" style={{ width: 40, height: 40 }}>
                <Cloud size={22} />
              </div>
              <div>
                <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
                  NimbusLab
                </div>
                <div style={{ fontSize: 12, color: '#93c5fd' }}>
                  Cloud Hackathon 2026 · Problem 1
                </div>
              </div>
            </div>

            <h1 style={{ fontSize: 28, lineHeight: 1.2, margin: '0 0 14px', letterSpacing: '-0.03em' }}>
              A mini IaaS console for ABES lab workloads.
            </h1>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 28px' }}>
              Provision virtual machines on a simulated pool of 4 physical hosts with
              CPU overcommit, live migration, strict multi-tenant isolation, and
              event-log-based billing.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Cpu size={16} color="#60a5fa" />
                <span>4 hosts × 16 cores / 32 GB RAM (1.5× CPU → 24 vCPU)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShieldCheck size={16} color="#34d399" />
                <span>Best-Fit / First-Fit placement & tenant isolation</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ReceiptIndianRupee size={16} color="#fbbf24" />
                <span>₹3/vCPU-hr · ₹0.50/GB-hr from Running event log</span>
              </div>
            </div>
          </div>

          <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 28 }}>
            Simulated VMs & billing — no real money charged. Persistent cloud PostgreSQL backend.
          </div>
        </div>

        {/* Right form panel */}
        <div className="login-form-pane">
          <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
            <button
              className={`btn btn-sm ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => { setMode('login'); setError(''); }}
            >
              Sign In
            </button>
            <button
              className={`btn btn-sm ${mode === 'register' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => { setMode('register'); setError(''); }}
            >
              New Tenant
            </button>
          </div>

          <h2 style={{ margin: '0 0 6px', fontSize: 20 }}>
            {mode === 'login' ? 'Welcome back' : 'Create a tenant account'}
          </h2>
          <p style={{ margin: '0 0 18px', fontSize: 13, color: '#64748b' }}>
            {mode === 'login'
              ? 'Sign in with your admin or tenant credentials.'
              : 'Each tenant gets an isolated view of their own VMs and bill.'}
          </p>

          {error && (
            <div className="alert alert-error">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {mode === 'register' && (
              <>
                <div className="form-group">
                  <label>Full Name</label>
                  <input
                    className="form-control"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    required
                  />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Team / Lab Name</label>
                    <input
                      className="form-control"
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      placeholder="e.g. CSE Cloud Team"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Department</label>
                    <select
                      className="form-control"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    >
                      <option>CSE</option>
                      <option>CSE AIML</option>
                      <option>CSE DS</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 16px' }}
              disabled={submitting}
            >
              {submitting
                ? 'Please wait…'
                : mode === 'login'
                ? 'Enter Console'
                : 'Create Tenant & Enter'}
            </button>
          </form>

          {mode === 'login' && (
            <div style={{ marginTop: 22 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b', marginBottom: 8 }}>
                QUICK DEMO ACCOUNTS (click to fill)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    className="demo-cred-btn"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.pass);
                    }}
                  >
                    <strong>{acc.label}</strong>
                    <span className="mono" style={{ color: '#475569' }}>{acc.email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
