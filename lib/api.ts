const BASE = '/api/proxy';

async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined') {
      window.location.href = '/login';
    }
    throw new Error(`API ${path} failed: ${res.status}`);
  }
  return res.json();
}

export const api = {
  // Auth (handled by Next.js route handlers, not the proxy)
  login: (password: string) =>
    fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) }),
  logout: () =>
    fetch('/api/auth/logout', { method: 'POST' }),

  // Sites
  getSites: () => req<any[]>('/api/sites'),
  createSite: (name: string, domain: string) =>
    req<{ site: any; embedCode: string }>('/api/sites', { method: 'POST', body: JSON.stringify({ name, domain }) }),
  deleteSite: (id: string) => req(`/api/sites/${id}`, { method: 'DELETE' }),

  // Query
  overview: (siteId: string, from: string, to: string) =>
    req<any>(`/api/query/overview?siteId=${siteId}&from=${from}&to=${to}`),
  pages: (siteId: string, from: string, to: string) =>
    req<any[]>(`/api/query/pages?siteId=${siteId}&from=${from}&to=${to}`),
  sources: (siteId: string, from: string, to: string) =>
    req<any>(`/api/query/sources?siteId=${siteId}&from=${from}&to=${to}`),
  devices: (siteId: string, from: string, to: string) =>
    req<any>(`/api/query/devices?siteId=${siteId}&from=${from}&to=${to}`),
  events: (siteId: string, from: string, to: string) =>
    req<any[]>(`/api/query/events?siteId=${siteId}&from=${from}&to=${to}`),
  vitals: (siteId: string, from: string, to: string) =>
    req<any>(`/api/query/vitals?siteId=${siteId}&from=${from}&to=${to}`),
  realtime: (siteId: string) => req<any>(`/api/query/realtime?siteId=${siteId}`),
};

// Date helpers
export function today(): string {
  return new Date().toISOString().split('T')[0];
}

export function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86400000).toISOString().split('T')[0];
}

export function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}
