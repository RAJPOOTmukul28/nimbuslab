import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Plus } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { api } from './api';
import Sidebar from './components/Sidebar';
import ToastContainer from './components/Toast';
import CreateVmModal from './components/CreateVmModal';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import VmsPage from './pages/VmsPage';
import AutoscalingPage from './pages/AutoscalingPage';
import HeatmapPage from './pages/HeatmapPage';
import BillingPage from './pages/BillingPage';
import EventsPage from './pages/EventsPage';
import SystemInfoPage from './pages/SystemInfoPage';

const PAGE_TITLES = {
  dashboard: ['Host Dashboard', 'Live physical vs overcommitted capacity across all 4 servers'],
  vms: ['Virtual Machines', 'Create, start, stop, live-migrate, and terminate lab VMs'],
  autoscaling: ['Auto-Scaling Groups', 'Elasticity simulation when average CPU exceeds threshold'],
  heatmap: ['Utilisation Heatmap', 'Host CPU and RAM utilisation history recorded in PostgreSQL'],
  billing: ['Metering & Billing', 'Accurate event-log billing in ₹ (never time since creation)'],
  events: ['Event Log', 'Chronological audit trail of lifecycle, migration, and power events'],
  system: ['System & API', 'Single-file configuration, OS catalogue, and live /health status'],
};

export default function App() {
  const { user, loading, logout } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');
  const [config, setConfig] = useState(null);
  const [hostsData, setHostsData] = useState(null);
  const [vms, setVms] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [showCreateVm, setShowCreateVm] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      const [cfgRes, hostRes, vmRes, tenantRes] = await Promise.all([
        api.getConfig(),
        api.getHosts(),
        api.getVms(),
        api.getTenants(),
      ]);
      setConfig(cfgRes);
      setHostsData(hostRes);
      setVms(vmRes.vms);
      setTenants(tenantRes.tenants);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRefreshing(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (user) {
      refreshAll();
    }
  }, [user, refreshAll]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#475569' }}>
        Loading NimbusLab…
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const isAdmin = user.role === 'admin';
  const [title, subtitle] = PAGE_TITLES[activePage] || PAGE_TITLES.dashboard;

  async function handlePolicyChange(policy) {
    try {
      await api.setPlacementPolicy(policy);
      notify(`Placement policy switched to ${policy}.`, 'success');
      refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        user={user}
        onLogout={logout}
      />

      <div className="main-area">
        <header className="topbar">
          <div>
            <h1>{title}</h1>
            <div className="topbar-sub">{subtitle}</div>
          </div>
          <div className="topbar-actions">
            <button
              className="btn btn-secondary btn-sm"
              onClick={refreshAll}
              disabled={refreshing}
            >
              <RefreshCw size={14} /> {refreshing ? 'Syncing…' : 'Refresh'}
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => setShowCreateVm(true)}>
              <Plus size={14} /> Launch VM
            </button>
          </div>
        </header>

        <main className="page-content">
          {activePage === 'dashboard' && (
            <DashboardPage
              hostsData={hostsData}
              config={config}
              isAdmin={isAdmin}
              onPolicyChange={handlePolicyChange}
              onConsolidated={refreshAll}
              onOpenCreateVm={() => setShowCreateVm(true)}
              notify={notify}
            />
          )}

          {activePage === 'vms' && (
            <VmsPage
              vms={vms}
              hosts={hostsData?.hosts || []}
              isAdmin={isAdmin}
              onRefresh={refreshAll}
              onOpenCreateVm={() => setShowCreateVm(true)}
              notify={notify}
            />
          )}

          {activePage === 'autoscaling' && (
            <AutoscalingPage
              osImages={config?.osImages || []}
              tenants={tenants}
              isAdmin={isAdmin}
              userTenantId={user.tenantId}
              onScaled={refreshAll}
              notify={notify}
            />
          )}

          {activePage === 'heatmap' && (
            <HeatmapPage isAdmin={isAdmin} notify={notify} />
          )}

          {activePage === 'billing' && (
            <BillingPage
              isAdmin={isAdmin}
              userTenantId={user.tenantId}
              tenants={tenants}
              notify={notify}
            />
          )}

          {activePage === 'events' && <EventsPage notify={notify} />}

          {activePage === 'system' && <SystemInfoPage config={config} />}
        </main>
      </div>

      {showCreateVm && config && (
        <CreateVmModal
          onClose={() => setShowCreateVm(false)}
          onCreated={(res) => {
            setShowCreateVm(false);
            notify(
              `VM "${res.vm.name}" placed on ${res.placement.hostName} (${res.placement.policy}${
                res.placement.wokeUpHost ? ', woke powered-off host' : ''
              }).`,
              'success'
            );
            refreshAll();
          }}
          osImages={config.osImages}
          tenants={tenants}
          isAdmin={isAdmin}
          defaultTenantId={user.tenantId}
          activePolicy={hostsData?.placementPolicy || config.parameters.activePlacementPolicy}
          billingRates={config.parameters.billingRates}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
