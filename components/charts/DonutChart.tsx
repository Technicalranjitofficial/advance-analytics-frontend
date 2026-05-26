'use client';

import { useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

const PALETTE = [
  '#8B5CF6', '#10B981', '#3B82F6', '#F59E0B',
  '#F43F5E', '#06B6D4', '#A78BFA', '#34D399',
];

function CustomTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0];
  return (
    <div style={{
      background: '#111827', border: '1px solid rgba(255,255,255,0.09)',
      borderRadius: 8, padding: '8px 12px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
      fontSize: 12,
    }}>
      <span style={{ color: '#E8EDF8', fontWeight: 700 }}>{d.name}</span>
      <span style={{ color: '#6B80A4', marginLeft: 8 }}>{d.value.toLocaleString()}</span>
    </div>
  );
}

export default function DonutChart({ title, data }: { title: string; data: { name: string; count: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + Number(d.count), 0);
  const items = data.map(d => ({ ...d, value: Number(d.count) })).slice(0, 8);

  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#6B80A4', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: 14 }}>
        {title}
      </div>

      {items.length === 0 ? (
        <div style={{ height: 130, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2E3D5A', fontSize: 12 }}>
          No data
        </div>
      ) : (
        <>
          <div style={{ position: 'relative' }}>
            <ResponsiveContainer width="100%" height={130}>
              <PieChart>
                <Pie
                  data={items}
                  cx="50%" cy="50%"
                  innerRadius={38} outerRadius={58}
                  paddingAngle={2}
                  dataKey="value"
                  onMouseEnter={(_, i) => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  strokeWidth={0}
                >
                  {items.map((_, i) => (
                    <Cell
                      key={i}
                      fill={PALETTE[i % PALETTE.length]}
                      opacity={hover === null || hover === i ? 1 : 0.35}
                      style={{ cursor: 'pointer', transition: 'opacity 0.15s' }}
                    />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>

            {/* Center label */}
            <div style={{
              position: 'absolute', top: '50%', left: '50%',
              transform: 'translate(-50%,-50%)',
              textAlign: 'center', pointerEvents: 'none',
            }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#E8EDF8', lineHeight: 1, letterSpacing: '-0.5px' }}>
                {hover !== null ? Math.round((items[hover].value / total) * 100) : total >= 1000 ? `${(total / 1000).toFixed(1)}k` : total}
              </div>
              <div style={{ fontSize: 9, color: '#374B6E', marginTop: 2, fontWeight: 500 }}>
                {hover !== null ? items[hover].name.slice(0, 8) : 'total'}
              </div>
            </div>
          </div>

          {/* Legend bars */}
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 5 }}>
            {items.slice(0, 6).map((d, i) => {
              const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
              const color = PALETTE[i % PALETTE.length];
              const isHovered = hover === i;
              return (
                <div
                  key={i}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  style={{
                    cursor: 'default',
                    opacity: hover !== null && !isHovered ? 0.45 : 1,
                    transition: 'opacity 0.15s',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
                      <div style={{ width: 6, height: 6, borderRadius: 2, background: color, flexShrink: 0 }} />
                      <span style={{ fontSize: 11, color: isHovered ? '#E8EDF8' : '#6B80A4', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 100, transition: 'color 0.15s' }}>{d.name}</span>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: isHovered ? '#E8EDF8' : '#6B80A4', marginLeft: 6, flexShrink: 0, transition: 'color 0.15s' }}>{pct}%</span>
                  </div>
                  <div style={{ height: 2, background: 'rgba(255,255,255,0.04)', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 2, transition: 'width 0.5s, opacity 0.15s' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
