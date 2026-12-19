import {
  Cloud,
  LayoutDashboard,
  Server,
  TrendingUp,
  Activity,
  ReceiptIndianRupee,
  ScrollText,
  Settings2,
  LogOut,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Host Dashboard', icon: LayoutDashboard },
  { id: 'vms', label: 'Virtual Machines', icon: Server },
  { id: 'autoscaling', label: 'Auto-Scaling', icon: TrendingUp },
  { id: 'heatmap', label: 'Utilisation Heatmap', icon: Activity },
  { id: 'billing', label: 'Metering & Billing', icon: ReceiptIndianRupee },
  { id: 'events', label: 'Event Log', icon: ScrollText },
  { id: 'system', label: 'System & API', icon: Settings2 },
];

export default function Sidebar({ activePage, onNavigate, user, onLogout }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">
          <Cloud size={19} />
        </div>
        <div>
          <div className="brand-title">NimbusLab</div>
          <div className="brand-sub">Mini IaaS Console</div>
        </div>
      </div>

      <nav className="nav-list">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-btn ${activePage === id ? 'active' : ''}`}
            onClick={() => onNavigate(id)}
          >
            <Icon size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="user-chip">
          <div className="user-chip-name">{user?.fullName || user?.email}</div>
          <div className="user-chip-meta">
            <span className={`role-pill ${user?.role === 'admin' ? 'admin' : ''}`}>
              {user?.role}
            </span>
            <span>{user?.tenantName || 'All Tenants'}</span>
          </div>
        </div>
        <button className="nav-btn" onClick={onLogout}>
          <LogOut size={16} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
