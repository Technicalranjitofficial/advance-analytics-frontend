'use client';

import {
  ResponsiveContainer, AreaChart, Area,
  XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
} from 'recharts';

/* ── Custom tooltip ─────────────────────────────── */
function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const d = new Date(label);
  const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <div style={{
      background: '#111827', border: '1px solid rgba(255,255,255,0.09)',
      borderRadius: 10, padding: '10px 14px', minWidth: 140,
      boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
    }}>
      <div style={{ fontSize: 11, color: '#6B80A4', marginBottom: 8, fontWeight: 600, letterSpacing: '0.03em' }}>{dateStr}</div>
      {payload.map((p: any, i: number) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 18, marginBottom: i < payload.length - 1 ? 5 : 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: p.color, flexShrink: 0 }} />
            <span style={{ fontSize: 11, color: '#6B80A4' }}>{p.name}</span>
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#E8EDF8', fontVariantNumeric: 'tabular-nums' }}>
            {Number(p.value).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── Empty state ─────────────────────────────────── */
function EmptyChart() {
  return (
    <div style={{ height: 240, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        <path d="M4 24L10 16L16 20L22 10L28 14" stroke="rgba(124,58,237,0.3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M4 24L10 16L16 20L22 10L28 14" stroke="rgba(124,58,237,0.08)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      <div style={{ fontSize: 12, color: '#2E3D5A', fontWeight: 500 }}>No data for this period</div>
    </div>
  );
}

/* ── Main chart ──────────────────────────────────── */
export default function VisitorsChart({ data }: { data: any[] }) {
  if (!data.length) return <EmptyChart />;

  const maxVal = Math.max(...data.map(d => Math.max(Number(d.visitors || 0), Number(d.pageviews || 0))));

  return (
    <div style={{ position: 'relative' }}>
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={data} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="gradVisitors" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#7C3AED" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#7C3AED" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gradPageviews" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#10B981" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="0"
            stroke="rgba(255,255,255,0.035)"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tick={{ fill: '#374B6E', fontSize: 10, fontFamily: 'var(--font)' }}
            tickFormatter={v => {
              const d = new Date(v);
              return `${d.getMonth() + 1}/${d.getDate()}`;
            }}
            interval="preserveStartEnd"
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: '#374B6E', fontSize: 10 }}
            tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
            domain={[0, maxVal * 1.2 || 10]}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ stroke: 'rgba(255,255,255,0.06)', strokeWidth: 1 }} />

          <Area
            type="monotoneX"
            dataKey="pageviews"
            name="Page Views"
            stroke="#10B981"
            strokeWidth={1.5}
            fill="url(#gradPageviews)"
            dot={false}
            activeDot={{ r: 4, fill: '#10B981', stroke: '#060810', strokeWidth: 2 }}
          />
          <Area
            type="monotoneX"
            dataKey="visitors"
            name="Visitors"
            stroke="#8B5CF6"
            strokeWidth={2}
            fill="url(#gradVisitors)"
            dot={false}
            activeDot={{ r: 5, fill: '#8B5CF6', stroke: '#060810', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 20, marginTop: 12 }}>
        {[
          { color: '#8B5CF6', label: 'Visitors' },
          { color: '#10B981', label: 'Page Views' },
        ].map(({ color, label }) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 20, height: 2, borderRadius: 2, background: color }} />
            <span style={{ fontSize: 10, color: '#6B80A4', fontWeight: 500, letterSpacing: '0.03em' }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
