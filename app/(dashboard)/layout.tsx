import AnalyticsDashboard from '@/components/AnalyticsDashboard';

/**
 * Persistent layout for all dashboard routes.
 *
 * Next.js does NOT re-mount layouts when navigating between routes in the same
 * group — only the page component changes. By rendering <AnalyticsDashboard />
 * here instead of in every page.tsx, the sidebar state, active site, date range,
 * WebSocket connections, and all cached view data survive route changes without
 * any flash or re-fetch.
 *
 * Pages return null — AnalyticsDashboard reads usePathname() and renders
 * the correct view internally.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  void children; // pages return null; Dashboard owns the full render
  return <AnalyticsDashboard />;
}

