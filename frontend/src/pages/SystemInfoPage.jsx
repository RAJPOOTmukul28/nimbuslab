import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../api';

export default function SystemInfoPage({ config }) {
  const [health, setHealth] = useState(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  async function checkHealth() {
    setLoadingHealth(true);
    try {
      const res = await api.health();
      setHealth(res);
    } catch (err) {
      setHealth({ error: err.message });
    } finally {
      setLoadingHealth(false);
    }
  }

  useEffect(() => {
    checkHealth();
  }, []);

  if (!config) return <div className="card">Loading system config…</div>;
  const p = config.parameters;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Live /health output */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <CheckCircle2 size={16} color="#059669" /> Live Backend Health Endpoint (<code>GET /health</code>)
          </h3>
          <button className="btn btn-secondary btn-sm" onClick={checkHealth} disabled={loadingHealth}>
            <RefreshCw size={13} /> Ping /health
          </button>
        </div>
        <pre
          className="mono"
          style={{
            background: '#0f172a',
            color: '#e2e8f0',
            padding: 14,
            borderRadius: 10,
            fontSize: 12.5,
            overflowX: 'auto',
            margin: 0,
          }}
        >
          {JSON.stringify(health || { status: 'loading' }, null, 2)}
        </pre>
      </div>

      {/* Page 1 parameters */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            System Parameters (Source: <code className="mono">{config.configFile}</code>)
          </h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Physical Hosts</td><td><strong>{p.physicalHosts}</strong></td></tr>
              <tr><td>Physical Cores per Host</td><td><strong>{p.coresPerHost}</strong></td></tr>
              <tr><td>RAM per Host</td><td><strong>{p.ramGbPerHost} GB</strong> (never overcommitted)</td></tr>
              <tr><td>CPU Overcommit Ratio</td><td><strong>{p.cpuOvercommitRatio}×</strong> ({p.vcpuPerHost} vCPU per host)</td></tr>
              <tr><td>Default Placement Policy</td><td><strong>{p.defaultPlacementPolicy}</strong> (currently: {p.activePlacementPolicy})</td></tr>
              <tr><td>Billing Rate</td><td><strong>₹{p.billingRates.vcpuPerHourInr}/vCPU-hr</strong> and <strong>₹{p.billingRates.ramGbPerHourInr}/GB-hr RAM</strong></td></tr>
              <tr><td>AI Sizing Provider</td><td><strong>{config.aiConfigured ? 'Hugging Face Inference API' : 'Built-in Heuristic (set HF_API_KEY for HF LLM)'}</strong></td></tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* OS Image Catalogue */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">OS Image Catalogue ({config.osImages.length} images)</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Image ID</th>
                <th>Name</th>
                <th>Family</th>
                <th>Min Spec</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {config.osImages.map((img) => (
                <tr key={img.id}>
                  <td className="mono" style={{ fontSize: 12 }}>{img.id}</td>
                  <td><strong>{img.name}</strong></td>
                  <td><span className="badge badge-blue">{img.family}</span></td>
                  <td>{img.minVcpu} vCPU / {img.minRamGb} GB</td>
                  <td style={{ fontSize: 12.5 }}>{img.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* REST API quick reference */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Core REST API Endpoints</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Method & Path</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr><td className="mono">GET /health</td><td>Returns roll_no, problem, commit SHA, and DB connectivity</td></tr>
              <tr><td className="mono">GET /api/hosts</td><td>Host physical/virtual capacity, live used & free resources</td></tr>
              <tr><td className="mono">POST /api/vms</td><td>Create and place a VM using active policy (exact rejection reason if full)</td></tr>
              <tr><td className="mono">PATCH /api/vms/:id</td><td>Lifecycle actions: start, stop, terminate, migrate</td></tr>
              <tr><td className="mono">GET /api/tenants/:id/bill</td><td>Event-log billing breakdown (strict tenant isolation)</td></tr>
              <tr><td className="mono">PATCH /api/config/placement</td><td>Admin toggle between best-fit and first-fit</td></tr>
              <tr><td className="mono">POST /api/hosts/consolidate</td><td>Bonus: pack VMs onto fewer hosts & power off empty hosts</td></tr>
              <tr><td className="mono">POST /api/autoscaling/:id/evaluate</td><td>Bonus: auto-scale VM from template when avg CPU &gt; threshold</td></tr>
              <tr><td className="mono">GET /api/metrics/heatmap</td><td>Bonus: host utilisation heatmap matrix over time</td></tr>
              <tr><td className="mono">POST /api/ai/recommend</td><td>Optional AI bonus: natural-language VM sizing</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
