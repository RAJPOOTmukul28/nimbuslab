import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function ToastContainer({ toasts, onDismiss }) {
  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type || 'info'}`}>
          {t.type === 'success' ? (
            <CheckCircle2 size={17} color="#34d399" style={{ flexShrink: 0, marginTop: 1 }} />
          ) : t.type === 'error' ? (
            <AlertCircle size={17} color="#fca5a5" style={{ flexShrink: 0, marginTop: 1 }} />
          ) : (
            <Info size={17} color="#93c5fd" style={{ flexShrink: 0, marginTop: 1 }} />
          )}
          <div style={{ flex: 1 }}>{t.message}</div>
          <button
            style={{ background: 'none', border: 'none', color: '#cbd5e1', cursor: 'pointer', padding: 0 }}
            onClick={() => onDismiss(t.id)}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
