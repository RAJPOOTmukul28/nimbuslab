const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const TOKEN_KEY = 'nimbuslab_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed with status ${res.status}`);
    err.status = res.status;
    err.details = data?.details || null;
    throw err;
  }

  return data;
}

export const api = {
  health: () => apiRequest('/health'),
  login: (email, password) =>
    apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload) =>
    apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => apiRequest('/api/auth/me'),
  getConfig: () => apiRequest('/api/config'),
  setPlacementPolicy: (policy) =>
    apiRequest('/api/config/placement', {
      method: 'PATCH',
      body: JSON.stringify({ policy }),
    }),
  getHosts: () => apiRequest('/api/hosts'),
  consolidateHosts: () =>
    apiRequest('/api/hosts/consolidate', { method: 'POST' }),
  getVms: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/api/vms${qs ? `?${qs}` : ''}`);
  },
  getVmDetail: (id) => apiRequest(`/api/vms/${id}`),
  createVm: (payload) =>
    apiRequest('/api/vms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  vmAction: (id, action, targetHostId) =>
    apiRequest(`/api/vms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action, ...(targetHostId ? { targetHostId } : {}) }),
    }),
  getTenants: () => apiRequest('/api/tenants'),
  getTenantBill: (tenantId) => apiRequest(`/api/tenants/${tenantId}/bill`),
  getAllBills: () => apiRequest('/api/tenants/billing/summary'),
  getEvents: (eventType = '') =>
    apiRequest(`/api/events${eventType ? `?eventType=${encodeURIComponent(eventType)}` : ''}`),
  getAutoscalingGroups: () => apiRequest('/api/autoscaling'),
  createAutoscalingGroup: (payload) =>
    apiRequest('/api/autoscaling', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  evaluateAutoscalingGroup: (id, currentAvgCpu) =>
    apiRequest(`/api/autoscaling/${id}/evaluate`, {
      method: 'POST',
      body: JSON.stringify({ currentAvgCpu }),
    }),
  getHeatmap: (slots = 14) => apiRequest(`/api/metrics/heatmap?slots=${slots}`),
  recordSnapshot: () =>
    apiRequest('/api/metrics/snapshot', { method: 'POST' }),
  aiRecommend: (prompt) =>
    apiRequest('/api/ai/recommend', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
};
