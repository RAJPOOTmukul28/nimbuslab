import { useState } from 'react';
import { Sparkles, X, AlertCircle } from 'lucide-react';
import { api } from '../api';

export default function CreateVmModal({
  onClose,
  onCreated,
  osImages,
  tenants,
  isAdmin,
  defaultTenantId,
  activePolicy,
  billingRates,
}) {
  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState(defaultTenantId || tenants[0]?.id || '');
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImage, setOsImage] = useState(osImages[0]?.id || 'ubuntu-24.04');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Optional AI Bonus state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState(null);

  const hourlyCost = (
    Number(vcpu) * (billingRates?.vcpuPerHourInr ?? 3) +
    Number(ramGb) * (billingRates?.ramGbPerHourInr ?? 0.5)
  ).toFixed(2);

  async function handleAiSuggest() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setError('');
    try {
      const rec = await api.aiRecommend(aiPrompt);
      setName(rec.name);
      setVcpu(rec.vcpu);
      setRamGb(rec.ramGb);
      setOsImage(rec.osImage);
      setAiNote(rec);
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.createVm({
        name,
        tenantId: isAdmin ? tenantId : undefined,
        vcpu: Number(vcpu),
        ramGb: Number(ramGb),
        osImage,
      });
      onCreated(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Launch Virtual Machine</h2>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              Active placement policy: <strong>{activePolicy}</strong>
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Optional AI Bonus: Natural Language VM Sizing */}
        <div className="ai-box">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#3730a3', marginBottom: 6 }}>
            <Sparkles size={14} />
            AI Sizing Assistant (Optional Bonus)
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="form-control"
              style={{ flex: 1, fontSize: 12.5 }}
              placeholder='e.g. "a Linux machine for a Python lab of 40 students"'
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAiSuggest();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleAiSuggest}
              disabled={aiLoading || !aiPrompt.trim()}
            >
              {aiLoading ? 'Sizing…' : 'Suggest'}
            </button>
          </div>
          {aiNote && (
            <div style={{ fontSize: 11.5, color: '#4338ca', marginTop: 7 }}>
              <strong>{aiNote.provider === 'huggingface' ? 'Hugging Face AI' : 'Smart Heuristic'}:</strong>{' '}
              {aiNote.reasoning}
            </div>
          )}
        </div>

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{error}</div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>VM Name</label>
            <input
              className="form-control"
              placeholder="e.g. python-lab-section-b"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          {isAdmin && (
            <div className="form-group">
              <label>Tenant</label>
              <select
                className="form-control"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                required
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.department})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="form-row">
            <div className="form-group">
              <label>vCPU (1 – 24)</label>
              <input
                type="number"
                min={1}
                max={24}
                step={1}
                className="form-control"
                value={vcpu}
                onChange={(e) => setVcpu(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>RAM in GB (1 – 32)</label>
              <input
                type="number"
                min={1}
                max={32}
                step={1}
                className="form-control"
                value={ramGb}
                onChange={(e) => setRamGb(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label>OS Image (Catalogue of {osImages.length})</label>
            <select
              className="form-control"
              value={osImage}
              onChange={(e) => setOsImage(e.target.value)}
            >
              {osImages.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.name} ({img.family}) — {img.description}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '10px 12px',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12.5,
            }}
          >
            <span>Estimated running rate (simulated)</span>
            <strong style={{ color: '#0f172a' }}>₹{hourlyCost} / hour</strong>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Placing VM…' : 'Create & Place VM'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
