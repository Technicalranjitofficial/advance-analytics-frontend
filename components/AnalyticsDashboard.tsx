'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { io, Socket } from 'socket.io-client';

const VisitorsChart = dynamic(() => import('./charts/VisitorsChart'), { ssr: false });
const DonutChart    = dynamic(() => import('./charts/DonutChart'),    { ssr: false });

/* ═══ TYPES ════════════════════════════════════════════ */
interface Site { id: string; name: string; domain: string; api_key: string; }

/* ═══ UTILS ════════════════════════════════════════════ */
const today   = () => new Date().toISOString().split('T')[0];
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().split('T')[0];
const fmt = (n: number | string | undefined | null) => {
  const v = Number(n ?? 0);
  if (isNaN(v)) return '0';
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1) + 'M';
  if (v >= 1_000)     return (v / 1_000).toFixed(1) + 'K';
  return v.toLocaleString();
};
const relTime = (ts: number) => {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60)   return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
};
const pctChange = (curr: number, prev: number): number | undefined => {
  if (!prev || !curr) return undefined;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
};
const exportCSV = (filename: string, headers: string[], rows: (string | number)[][]) => {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
};

/* ═══ SVG ICONS ════════════════════════════════════════ */
const I = {
  overview: () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="1" y="1" width="5" height="5" rx="1.5" fill="currentColor" opacity=".55"/><rect x="8" y="1" width="5" height="5" rx="1.5" fill="currentColor"/><rect x="1" y="8" width="5" height="5" rx="1.5" fill="currentColor"/><rect x="8" y="8" width="5" height="5" rx="1.5" fill="currentColor" opacity=".55"/></svg>,
  realtime: () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="2.5" fill="currentColor"/><circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.2" opacity=".3"/><circle cx="7" cy="7" r="6.5" stroke="currentColor" strokeWidth="1" opacity=".12"/></svg>,
  pages:    () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="2" y="1" width="10" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><line x1="4.5" y1="4.5" x2="9.5" y2="4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="4.5" y1="7" x2="9.5" y2="7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="4.5" y1="9.5" x2="7" y2="9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  sources:  () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2.5 11.5L11.5 2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><path d="M6 2.5H11.5V8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  devices:  () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="1" y="3" width="8" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><path d="M9 6H12.5C12.78 6 13 6.22 13 6.5V10C13 10.28 12.78 10.5 12.5 10.5H9" stroke="currentColor" strokeWidth="1.3"/><line x1="3" y1="12" x2="7" y2="12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="5" y1="9" x2="5" y2="12" stroke="currentColor" strokeWidth="1.3"/></svg>,
  events:   () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M8 1.5L3.5 8H7.5L6 12.5L10.5 6H6.5L8 1.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>,
  vitals:   () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><polyline points="1,7.5 3.5,7.5 5,3.5 7,10.5 8.5,5 10,7.5 13,7.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  sites:    () => <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/><ellipse cx="7" cy="7" rx="2.5" ry="5.5" stroke="currentColor" strokeWidth="1.3"/><line x1="1.5" y1="5" x2="12.5" y2="5" stroke="currentColor" strokeWidth="1.3"/><line x1="1.5" y1="9" x2="12.5" y2="9" stroke="currentColor" strokeWidth="1.3"/></svg>,
  logout:   () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M5 2H3C2.45 2 2 2.45 2 3V10C2 10.55 2.45 11 3 11H5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M9 4.5L11.5 6.5L9 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><line x1="6.5" y1="6.5" x2="11.5" y2="6.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  copy:     () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><rect x="4" y="1" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M1 4H2.5V11H9.5V9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  check:    () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6.5L4.5 9L10 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  trash:    () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><line x1="1" y1="3" x2="11" y2="3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/><path d="M4 3V2C4 1.6 4.5 1 6 1C7.5 1 8 1.6 8 2V3" stroke="currentColor" strokeWidth="1.2"/><path d="M2 3L2.5 10C2.5 10.6 3 11 3.5 11H8.5C9 11 9.5 10.6 9.5 10L10 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  plus:     () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><line x1="6" y1="1.5" x2="6" y2="10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><line x1="1.5" y1="6" x2="10.5" y2="6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>,
  chevron:  () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M4 5L6 7L8 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  chevronR: () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M5 4L7 6L5 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  arrowUp:  () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 8.5V1.5M2 4l3-3 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  arrowDn:  () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 1.5V8.5M2 6l3 3 3-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  empty:    () => <svg width="36" height="36" viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="16" stroke="currentColor" strokeWidth="1.2" opacity=".12"/><path d="M11 18C11 14.13 14.13 11 18 11C21.87 11 25 14.13 25 18" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".3"/><circle cx="18" cy="23" r="1.5" fill="currentColor" opacity=".3"/></svg>,
  search:   () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.3"/><line x1="8.5" y1="8.5" x2="12" y2="12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>,
  globe:    () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.2"/><path d="M6 1.5C6 1.5 4 3.5 4 6C4 8.5 6 10.5 6 10.5" stroke="currentColor" strokeWidth="1.2"/><path d="M6 1.5C6 1.5 8 3.5 8 6C8 8.5 6 10.5 6 10.5" stroke="currentColor" strokeWidth="1.2"/><line x1="1.5" y1="4.5" x2="10.5" y2="4.5" stroke="currentColor" strokeWidth="1.2"/><line x1="1.5" y1="7.5" x2="10.5" y2="7.5" stroke="currentColor" strokeWidth="1.2"/></svg>,
  refresh:  () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M2 6.5C2 4.01 4.01 2 6.5 2C8.5 2 10.2 3.3 10.8 5.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M11 6.5C11 8.99 8.99 11 6.5 11C4.5 11 2.8 9.7 2.2 7.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M9 3L11 5L13 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  external: () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M5 2H2C1.45 2 1 2.45 1 3V9C1 9.55 1.45 10 2 10H8C8.55 10 9 9.55 9 9V6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/><path d="M6 1H10V5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/><line x1="5" y1="6" x2="10" y2="1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  download: () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M6.5 1.5V9M3.5 6.5L6.5 9L9.5 6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/><path d="M1.5 10.5H11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>,
  compare:  () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1.5 6.5H11.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2 2"/><path d="M3 3.5L6.5 1L10 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M3 9.5L6.5 12L10 9.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  calendar: () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1.5" y="2.5" width="10" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><line x1="1.5" y1="5.5" x2="11.5" y2="5.5" stroke="currentColor" strokeWidth="1.3"/><line x1="4.5" y1="1" x2="4.5" y2="4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><line x1="8.5" y1="1" x2="8.5" y2="4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>,
  sortAsc:  () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><line x1="2" y1="4" x2="10" y2="4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="2" y1="7" x2="7" y2="7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="2" y1="10" x2="5" y2="10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  funnel:   () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1.5 2.5H11.5L7.5 7V11L5.5 10V7L1.5 2.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>,
  bell:     () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M6.5 1.5C4.29 1.5 2.5 3.29 2.5 5.5V8.5L1 10H12L10.5 8.5V5.5C10.5 3.29 8.71 1.5 6.5 1.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M5 10C5 10.83 5.67 11.5 6.5 11.5C7.33 11.5 8 10.83 8 10" stroke="currentColor" strokeWidth="1.3"/></svg>,
  key:      () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="5" cy="6.5" r="3" stroke="currentColor" strokeWidth="1.3"/><path d="M7.5 6.5H12M10 5V8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  sun:      () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="2.3" stroke="currentColor" strokeWidth="1.3"/><line x1="6.5" y1="1" x2="6.5" y2="2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><line x1="6.5" y1="10.6" x2="6.5" y2="12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><line x1="1" y1="6.5" x2="2.4" y2="6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><line x1="10.6" y1="6.5" x2="12" y2="6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><line x1="2.9" y1="2.9" x2="3.9" y2="3.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="9.1" y1="9.1" x2="10.1" y2="10.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="10.1" y1="2.9" x2="9.1" y2="3.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><line x1="3.9" y1="9.1" x2="2.9" y2="10.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  moon:     () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M10.8 7.8C9.7 9.9 7.5 11 5.3 11C2.8 11 1 9 1 6.5C1 4.2 2.5 2.3 4.7 1.7C3.7 3.1 3.7 5.1 5 6.4C6.4 7.8 8.5 8.4 10.8 7.8Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/></svg>,
  link:     () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M5.5 7.5C5.9 8 6.5 8.3 7.1 8.3C7.7 8.3 8.3 8.05 8.65 7.6L10 6.1C10.35 5.7 10.45 5.15 10.3 4.65C10.15 4.15 9.8 3.75 9.3 3.55L8.3 3.15" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M7.5 5.5C7.1 5 6.5 4.7 5.9 4.7C5.3 4.7 4.7 4.95 4.35 5.4L3 6.9C2.65 7.3 2.55 7.85 2.7 8.35C2.85 8.85 3.2 9.25 3.7 9.45L4.7 9.85" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  drag:     () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="3.5" cy="3" r="1" fill="currentColor" opacity=".5"/><circle cx="7.5" cy="3" r="1" fill="currentColor" opacity=".5"/><circle cx="3.5" cy="6" r="1" fill="currentColor" opacity=".5"/><circle cx="7.5" cy="6" r="1" fill="currentColor" opacity=".5"/><circle cx="3.5" cy="9" r="1" fill="currentColor" opacity=".5"/><circle cx="7.5" cy="9" r="1" fill="currentColor" opacity=".5"/></svg>,
};

/* ═══ SKELETON ══════════════════════════════════════════ */
function Sk({ w = '100%', h = 14, r = 5 }: { w?: string | number; h?: number; r?: number }) {
  return <span className="sk" style={{ display: 'block', width: w, height: h, borderRadius: r }} />;
}

/* ═══ SPARKLINE ══════════════════════════════════════════ */
function Sparkline({ data, color = '#8B5CF6', w = 80, h = 28 }: { data: number[]; color?: string; w?: number; h?: number }) {
  if (!data.length) return <div style={{ width: w, height: h }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / Math.max(data.length - 1, 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`sg-${color.replace('#','')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25"/>
          <stop offset="100%" stopColor={color} stopOpacity="0"/>
        </linearGradient>
      </defs>
      <polyline points={pts} stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </svg>
  );
}

/* ═══ TOAST ═══════════════════════════════════════════════ */
function Toast({ msg, type }: { msg: string; type: 'success' | 'error' }) {
  return (
    <div style={{
      position: 'fixed', bottom: 24, right: 24, zIndex: 999,
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '10px 16px', borderRadius: 10,
      background: type === 'success' ? 'rgba(16,185,129,0.15)' : 'rgba(244,63,94,0.15)',
      border: `1px solid ${type === 'success' ? 'rgba(16,185,129,0.3)' : 'rgba(244,63,94,0.3)'}`,
      color: type === 'success' ? 'var(--green)' : 'var(--red)',
      fontSize: 12, fontWeight: 600,
      boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      animation: 'slideInRight 0.2s ease forwards',
    }}>
      {type === 'success' ? <I.check /> : null}
      {msg}
    </div>
  );
}

/* ═══ HEATMAP CALENDAR ════════════════════════════════ */
function HeatmapCalendar({ series, loading }: { series: Array<{date: string; visitors: number}>; loading: boolean }) {
  const DAYS = ['M','T','W','T','F','S','S'];
  const map: Record<string, number> = {};
  series.forEach(s => { map[s.date] = Number(s.visitors ?? 0); });
  const vals = Object.values(map).filter(v => v > 0);
  const peak = vals.length ? Math.max(...vals) : 1;
  const level = (v: number) => { if (!v) return 0; if (v < peak * 0.15) return 1; if (v < peak * 0.35) return 2; if (v < peak * 0.65) return 3; return 4; };

  const startDate = new Date(Date.now() - 90 * 86_400_000);
  const padDow = (startDate.getDay() + 6) % 7;
  const allCells: Array<{date: string; v: number; lv: number} | null> = Array(padDow).fill(null);
  for (let i = 0; i < 91; i++) {
    const d = new Date(startDate.getTime() + i * 86_400_000);
    const ds = d.toISOString().split('T')[0];
    const v = map[ds] ?? 0;
    allCells.push({ date: ds, v, lv: level(v) });
  }
  const weeks: Array<Array<{date: string; v: number; lv: number} | null>> = [];
  for (let i = 0; i < allCells.length; i += 7) {
    const w = allCells.slice(i, i + 7);
    while (w.length < 7) w.push(null);
    weeks.push(w);
  }
  const HEAT = ['rgba(255,255,255,0.04)','rgba(124,58,237,0.18)','rgba(124,58,237,0.4)','rgba(124,58,237,0.65)','#8B5CF6'];

  if (loading) return <div className="sk" style={{ height: 102, borderRadius: 8 }} />;
  return (
    <div>
      <div style={{ display:'flex', gap:3, alignItems:'flex-start' }}>
        <div style={{ display:'flex', flexDirection:'column', gap:3, marginRight:4, marginTop:2 }}>
          {DAYS.map((d,i) => <div key={i} style={{ height:12, fontSize:8, color:'var(--text-muted)', lineHeight:'12px', textAlign:'right', paddingRight:2 }}>{i%2===0?d:''}</div>)}
        </div>
        {weeks.map((week, wi) => (
          <div key={wi} style={{ display:'flex', flexDirection:'column', gap:3 }}>
            {week.map((cell, di) =>
              !cell
                ? <div key={di} style={{ width:12, height:12 }} />
                : <div key={di} title={`${cell.date}: ${fmt(cell.v)} visitors`}
                    style={{ width:12, height:12, borderRadius:3, background:HEAT[cell.lv], cursor:'default', transition:'transform 0.1s' }}
                    onMouseEnter={e=>(e.currentTarget.style.transform='scale(1.5)')}
                    onMouseLeave={e=>(e.currentTarget.style.transform='scale(1)')}
                  />
            )}
          </div>
        ))}
        <div style={{ display:'flex', flexDirection:'column', gap:3, marginLeft:10, marginTop:2 }}>
          <div style={{ fontSize:8, color:'var(--text-muted)', marginBottom:2 }}>Less</div>
          {HEAT.map((c,i)=><div key={i} style={{ width:12, height:12, borderRadius:3, background:c }} />)}
          <div style={{ fontSize:8, color:'var(--text-muted)', marginTop:2 }}>More</div>
        </div>
      </div>
    </div>
  );
}

/* ═══ INSIGHTS PANEL ═══════════════════════════════════ */
function InsightsPanel({ overview, pages, sources, devices, compare, range }: {
  overview: any; pages: any[]; sources: any; devices: any; compare: any; range: number;
}) {
  const ins: {icon: string; text: string; color?: string}[] = [];
  if (overview?.series?.length) {
    const s = overview.series;
    const peak = s.reduce((a: any, b: any) => Number(b.visitors) > Number(a.visitors) ? b : a, s[0]);
    if (peak) ins.push({ icon:'📈', text:`Traffic peaked on ${peak.date} with ${fmt(peak.visitors)} visitors` });
    const byDow: Record<number,number[]> = {};
    s.forEach((r: any) => { const d=(new Date(r.date).getDay()); if (!byDow[d]) byDow[d]=[]; byDow[d].push(Number(r.visitors)); });
    const best = Object.entries(byDow).map(([d,vs])=>({d:Number(d),avg:vs.reduce((a,b)=>a+b,0)/vs.length})).sort((a,b)=>b.avg-a.avg)[0];
    if (best) ins.push({ icon:'📅', text:`Best traffic day: ${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][best.d]} on average` });
  }
  if (overview?.bounce_rate) {
    const br = Number(overview.bounce_rate);
    if (br > 70) ins.push({ icon:'⚠️', text:`Bounce rate ${br.toFixed(0)}% is high — improve landing pages`, color:'var(--red)' });
    else if (br < 35) ins.push({ icon:'✅', text:`Excellent bounce rate ${br.toFixed(0)}% — visitors are engaged`, color:'var(--green)' });
    else ins.push({ icon:'📊', text:`Bounce rate ${br.toFixed(0)}% is near industry avg (~50%)` });
  }
  if (pages?.length) {
    const top = pages[0];
    const pct = overview?.pageviews > 0 ? ((Number(top.views)/Number(overview.pageviews))*100).toFixed(0) : '—';
    ins.push({ icon:'📄', text:`"${top.path}" accounts for ${pct}% of all pageviews` });
  }
  if (sources?.referrers?.length) {
    const top = sources.referrers[0];
    const pct = overview?.visitors > 0 ? ((Number(top.visitors)/Number(overview.visitors))*100).toFixed(0) : '—';
    ins.push({ icon:'🔗', text:`Top source "${top.source||'direct'}" drives ${pct}% of visitors` });
  }
  if (devices?.devices?.length) {
    const total = devices.devices.reduce((s: number,d: any)=>s+Number(d.visitors),0)||1;
    const mob = devices.devices.find((d: any)=>/mobile/i.test(d.device_type??''));
    if (mob) ins.push({ icon:'📱', text:`${((Number(mob.visitors)/total)*100).toFixed(0)}% of traffic comes from mobile` });
  }
  if (compare && overview) {
    const delta = pctChange(Number(overview.visitors), Number(compare.visitors));
    if (delta !== undefined) ins.push({ icon: delta>=0?'🚀':'📉', text:`Visitors ${delta>=0?'up':'down'} ${Math.abs(delta).toFixed(1)}% vs previous ${range}-day period`, color: delta>=0?'var(--green)':'var(--red)' });
  }
  if (!ins.length) return null;
  return (
    <div className="card" style={{ padding:'16px 18px' }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:14 }}>
        <div style={{ width:26, height:26, borderRadius:8, background:'linear-gradient(135deg,#7C3AED,#3B82F6)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:14 }}>✨</div>
        <span style={{ fontSize:12, fontWeight:700, color:'var(--text-primary)' }}>AI Insights</span>
        <span style={{ fontSize:10, color:'var(--text-muted)' }}>auto-computed from your data</span>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:8 }}>
        {ins.map((item,i) => (
          <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'10px 12px', borderRadius:8, background:'var(--bg-elevated)', border:'1px solid var(--border-dim)' }}>
            <span style={{ fontSize:16, lineHeight:1.2, flexShrink:0 }}>{item.icon}</span>
            <span style={{ fontSize:11, color:item.color??'var(--text-secondary)', lineHeight:1.55 }}>{item.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══ FILTER BAR ════════════════════════════════════════ */
function FilterBar({ countries, deviceTypes, browsers, filterCountry, filterDevice, filterBrowser, onCountry, onDevice, onBrowser }: {
  countries: string[]; deviceTypes: string[]; browsers: string[];
  filterCountry: string; filterDevice: string; filterBrowser: string;
  onCountry:(v:string)=>void; onDevice:(v:string)=>void; onBrowser:(v:string)=>void;
}) {
  const active = [filterCountry, filterDevice, filterBrowser].filter(Boolean);
  if (!countries.length && !deviceTypes.length && !browsers.length) return null;
  const selStyle = (v: string): React.CSSProperties => ({
    fontSize:11, padding:'4px 8px', borderRadius:7, cursor:'pointer', outline:'none',
    background: v ? 'rgba(124,58,237,0.15)' : 'var(--bg-elevated)',
    border: `1px solid ${v ? 'var(--violet)' : 'var(--border)'}`,
    color: v ? 'var(--violet-light)' : 'var(--text-secondary)',
  });
  return (
    <div style={{ padding:'7px 32px', borderBottom:'1px solid var(--border-dim)', display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', background:'var(--bg-card)' }}>
      <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'var(--text-muted)' }}>Filter:</span>
      {countries.length > 0 && <select value={filterCountry} onChange={e=>onCountry(e.target.value)} style={selStyle(filterCountry)}><option value="">All Countries</option>{countries.map(c=><option key={c} value={c}>{c}</option>)}</select>}
      {deviceTypes.length > 0 && <select value={filterDevice} onChange={e=>onDevice(e.target.value)} style={selStyle(filterDevice)}><option value="">All Devices</option>{deviceTypes.map(d=><option key={d} value={d}>{d}</option>)}</select>}
      {browsers.length > 0 && <select value={filterBrowser} onChange={e=>onBrowser(e.target.value)} style={selStyle(filterBrowser)}><option value="">All Browsers</option>{browsers.map(b=><option key={b} value={b}>{b}</option>)}</select>}
      {active.length > 0 && (
        <>
          <button onClick={()=>{onCountry('');onDevice('');onBrowser('');}} style={{ fontSize:11, padding:'4px 10px', borderRadius:7, background:'var(--red-dim)', border:'1px solid rgba(244,63,94,0.2)', color:'var(--red)', cursor:'pointer', fontWeight:600 }}>✕ Clear</button>
          <span style={{ fontSize:10, color:'var(--text-muted)' }}>{active.length} filter{active.length>1?'s':''} active</span>
        </>
      )}
    </div>
  );
}

/* ═══ RANGE BAR ═════════════════════════════════════════ */
const RANGES = [
  { label: '7D',  days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
];
function RangeBar({ range, onChange, customFrom, customTo, onCustom }: {
  range: number;
  onChange: (r: number) => void;
  customFrom?: string;
  customTo?: string;
  onCustom?: (from: string, to: string) => void;
}) {
  const [showCustom, setShowCustom] = useState(false);
  const [from, setFrom] = useState(customFrom || daysAgo(30));
  const [to,   setTo]   = useState(customTo   || today());
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div className="tab-bar">
        {RANGES.map(r => (
          <button key={r.days} className={`tab${range === r.days && !showCustom ? ' tab-active' : ''}`}
            onClick={() => { onChange(r.days); setShowCustom(false); }}>
            {r.label}
          </button>
        ))}
        {onCustom && (
          <button className={`tab${showCustom ? ' tab-active' : ''}`} onClick={() => setShowCustom(s => !s)}
            style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <I.calendar />{showCustom ? 'Custom' : 'Custom'}
          </button>
        )}
      </div>
      {showCustom && onCustom && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)}
            style={{ width: 128, padding: '4px 8px', fontSize: 11 }} />
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>–</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)}
            style={{ width: 128, padding: '4px 8px', fontSize: 11 }} />
          <button onClick={() => onCustom(from, to)}
            style={{ background: 'var(--violet)', color: '#fff', padding: '4px 12px', fontSize: 11, fontWeight: 600 }}>
            Apply
          </button>
        </div>
      )}
    </div>
  );
}

/* ═══ STAT CARD ══════════════════════════════════════════ */
interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  accent: string;
  trend?: number;          /* percent change vs previous period */
  sparkline?: number[];    /* mini chart data */
  loading: boolean;
  onClick?: () => void;
}
function StatCard({ label, value, sub, accent, trend, sparkline, loading, onClick }: StatCardProps) {
  return (
    <div
      className="card stat-card"
      onClick={onClick}
      style={{ padding: '20px 22px', overflow: 'hidden', cursor: onClick ? 'pointer' : 'default', minHeight: 110 }}
    >
      {/* Left accent strip */}
      <div style={{
        position: 'absolute', left: 0, top: '15%', bottom: '15%',
        width: 3, borderRadius: '0 3px 3px 0',
        background: `linear-gradient(180deg, ${accent}, ${accent}55)`,
      }} />

      <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', marginBottom: 12 }}>
        {loading ? <Sk w={56} h={8} /> : label}
      </div>

      {loading ? (
        <>
          <Sk h={34} w="55%" r={6} />
          <div style={{ marginTop: 10 }}><Sk w={80} h={9} /></div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <div className="count-up" style={{
              fontSize: 32, fontWeight: 800, letterSpacing: '-1.5px', lineHeight: 1,
              color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums',
            }}>
              {value}
            </div>
            {sparkline && sparkline.length > 1 && (
              <div style={{ opacity: 0.6, marginBottom: 2 }}>
                <Sparkline data={sparkline} color={accent} w={72} h={26} />
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 9 }}>
            {sub && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{sub}</span>}
            {trend !== undefined && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 3,
                fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
                background: trend >= 0 ? 'rgba(16,185,129,0.12)' : 'rgba(244,63,94,0.12)',
                color: trend >= 0 ? 'var(--green)' : 'var(--red)',
              }}>
                {trend >= 0 ? <I.arrowUp /> : <I.arrowDn />}
                {Math.abs(trend).toFixed(1)}%
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ═══ BAR ROW (expandable) ════════════════════════════════ */
interface BarRowProps {
  rank?: number;
  label: string;
  value: number;
  sub?: string;
  max: number;
  mono?: boolean;
  accent?: string;
  extra?: React.ReactNode;  /* rendered when expanded */
  href?: string;
}
function BarRow({ rank, label, value, sub, max, mono, accent = '#7C3AED', extra, href }: BarRowProps) {
  const [open, setOpen] = useState(false);
  const pct = max > 0 ? Math.max(1.5, Math.round((value / max) * 100)) : 0;

  return (
    <div>
      <div
        style={{ padding: '9px 16px', borderBottom: open ? 'none' : '1px solid var(--border-dim)', transition: 'background 0.1s', cursor: extra ? 'pointer' : 'default' }}
        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        onClick={() => extra && setOpen(o => !o)}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden', minWidth: 0 }}>
            {rank !== undefined && (
              <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, width: 16, textAlign: 'center', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{rank}</span>
            )}
            <div style={{ overflow: 'hidden', minWidth: 0 }}>
              <div style={{
                fontSize: 12, color: 'var(--text-secondary)',
                fontFamily: mono ? 'var(--mono)' : 'inherit',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {href
                  ? <a href={href} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'inherit' }} onClick={e => e.stopPropagation()}>
                      {label} <span style={{ opacity: 0.5 }}><I.external /></span>
                    </a>
                  : label}
              </div>
              {sub && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{sub}</div>}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, marginLeft: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{fmt(value)}</span>
            {extra && (
              <span style={{ color: 'var(--text-muted)', display: 'flex', transition: 'transform 0.15s', transform: open ? 'rotate(180deg)' : 'none' }}>
                <I.chevron />
              </span>
            )}
          </div>
        </div>
        <div className="bar-track">
          <div className="bar-fill bar-grow" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${accent}, ${accent}99)` }} />
        </div>
      </div>
      {open && extra && (
        <div className="detail-panel" style={{ padding: '12px 16px 12px 40px', borderBottom: '1px solid var(--border-dim)' }}>
          {extra}
        </div>
      )}
    </div>
  );
}

/* ═══ TABLE SKELETON ════════════════════════════════════ */
function TableSk({ rows = 7, cols = 3 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i}>
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} style={{ padding: '11px 16px' }}>
              <Sk w={j === 0 ? `${65 - i * 5}%` : '35%'} h={11} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/* ═══ SECTION CARD ══════════════════════════════════════ */
function SectionCard({ title, action, children, noPad }: { title?: string; action?: React.ReactNode; children: React.ReactNode; noPad?: boolean }) {
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      {title && (
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-dim)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{title}</span>
          {action}
        </div>
      )}
      {noPad ? children : <div>{children}</div>}
    </div>
  );
}

/* ═══ PAGE HEADER ════════════════════════════════════════ */
function PageHeader({ title, sub, range, onRange, onCustom, customFrom, customTo, action }: {
  title: string; sub?: string; range?: number; onRange?: (r: number) => void;
  onCustom?: (from: string, to: string) => void; customFrom?: string; customTo?: string;
  action?: React.ReactNode;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22, flexWrap: 'wrap', gap: 10 }}>
      <div>
        <h1 style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.6px', lineHeight: 1.2, color: 'var(--text-primary)' }}>{title}</h1>
        {sub && <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sub}</p>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {action}
        {onRange && range !== undefined && (
          <RangeBar range={range} onChange={onRange} onCustom={onCustom} customFrom={customFrom} customTo={customTo} />
        )}
      </div>
    </div>
  );
}

/* ═══ EMPTY STATE ════════════════════════════════════════ */
function Empty({ msg, sub }: { msg: string; sub?: string }) {
  return (
    <div style={{ padding: '48px 24px', textAlign: 'center' }}>
      <div style={{ color: 'var(--text-muted)', display: 'flex', justifyContent: 'center', marginBottom: 12 }}><I.empty /></div>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 3 }}>{msg}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sub}</div>}
    </div>
  );
}

function NoSite({ onGoToSites }: { onGoToSites: () => void }) {
  return (
    <div style={{ padding: '80px 40px', textAlign: 'center' }}>
      <div style={{ color: 'var(--text-muted)', display: 'flex', justifyContent: 'center', marginBottom: 18 }}><I.empty /></div>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 5 }}>No site selected</div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 22 }}>Add a site to start collecting analytics</div>
      <button onClick={onGoToSites} style={{ background: 'var(--violet)', color: '#fff', padding: '9px 18px', fontWeight: 600, fontSize: 12 }}>
        <I.plus /> Add your first site
      </button>
    </div>
  );
}

/* ═══ VITAL CARD ═════════════════════════════════════════ */
function VitalCard({ abbr, name, value, unit, thresholds, detail }: {
  abbr: string; name: string; value: number; unit: string;
  thresholds: [number, number]; detail?: string;
}) {
  const s = !value ? 'none' : value <= thresholds[0] ? 'good' : value <= thresholds[1] ? 'warn' : 'bad';
  const COLOR: Record<string, string> = { good: '#10B981', warn: '#F59E0B', bad: '#F43F5E', none: '#2E3D5A' };
  const BG:    Record<string, string> = { good: 'rgba(16,185,129,0.07)', warn: 'rgba(245,158,11,0.07)', bad: 'rgba(244,63,94,0.07)', none: 'transparent' };
  const LABEL: Record<string, string> = { good: 'Good', warn: 'Needs Work', bad: 'Poor', none: 'No data' };
  const BADGE: Record<string, string> = { good: 'badge badge-green', warn: 'badge badge-yellow', bad: 'badge badge-red', none: 'badge badge-muted' };
  const c   = COLOR[s];
  const pct = s !== 'none' ? Math.min(92, Math.round((value / thresholds[1]) * 68)) : 0;

  return (
    <div className="card" style={{ padding: '20px 22px', background: `color-mix(in srgb, var(--bg-card) 88%, ${BG[s]})`, cursor: 'default', transition: 'box-shadow 0.2s' }}
      onMouseEnter={e => (e.currentTarget.style.boxShadow = `0 0 0 1px ${c}22, 0 4px 20px ${c}18`)}
      onMouseLeave={e => (e.currentTarget.style.boxShadow = '')}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 2 }}>{abbr}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{name}</div>
        </div>
        <span className={BADGE[s]}>{LABEL[s]}</span>
      </div>

      <div style={{ fontSize: 38, fontWeight: 800, color: c, letterSpacing: '-2px', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
        {value ? (Math.round(value * 100) / 100).toLocaleString() : '—'}
        {value ? <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--text-muted)', marginLeft: 5 }}>{unit}</span> : null}
      </div>

      <div style={{ marginTop: 16, height: 3, background: 'rgba(255,255,255,0.04)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: c, borderRadius: 3, transition: 'width 0.7s cubic-bezier(0.34,1.56,0.64,1)' }} />
      </div>

      <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
        <span>0{unit}</span>
        <span style={{ color: '#F59E0B' }}>{thresholds[0].toLocaleString()}{unit}</span>
        <span style={{ color: '#F43F5E' }}>{thresholds[1].toLocaleString()}{unit}</span>
      </div>

      {detail && <div style={{ marginTop: 10, fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.5 }}>{detail}</div>}
    </div>
  );
}


/* ═══════════════════════════════════════════════════════
   MAIN DASHBOARD COMPONENT
════════════════════════════════════════════════════════ */
export default function AnalyticsDashboard() {
  const pathname = usePathname();
  const router   = useRouter();
  const view     = pathname.replace(/^\//, '') || 'overview';

  /* ── Site state */
  const [sites,       setSites]       = useState<Site[]>([]);
  const [activeSite,  setActiveSite]  = useState('');
  const [sitesLoaded, setSitesLoaded] = useState(false);

  /* ── Range */
  const [range, setRange] = useState(30);

  /* ── Data */
  const [overviewData, setOverviewData] = useState<any>(null);
  const [pagesData,    setPagesData]    = useState<any[]>([]);
  const [sourcesData,  setSourcesData]  = useState<any>(null);
  const [devicesData,  setDevicesData]  = useState<any>(null);
  const [eventsData,   setEventsData]   = useState<any[]>([]);
  const [vitalsData,   setVitalsData]   = useState<any>(null);
  const [loading,      setLoading]      = useState(false);

  /* ── Realtime */
  const [rtActive,    setRtActive]    = useState(0);
  const [rtPages,     setRtPages]     = useState<{ path: string; ts: number }[]>([]);
  const [rtConnected, setRtConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  /* ── Sites form */
  const [siteName,   setSiteName]   = useState('');
  const [siteDomain, setSiteDomain] = useState('');
  const [creating,   setCreating]   = useState(false);
  const [newEmbed,   setNewEmbed]   = useState('');
  const [copied,     setCopied]     = useState('');

  /* ── Pages search + tabs + sort */
  const [pageSearch, setPageSearch] = useState('');
  const [srcTab, setSrcTab] = useState<'referrers' | 'campaigns' | 'medium'>('referrers');
  const [pagesTab, setPagesTab]   = useState<'top' | 'entry' | 'exit'>('top');
  const [pagesSort, setPagesSort] = useState<'views' | 'visitors' | 'bounce'>('views');
  const filteredPages = useMemo(() => {
    let rows = pagesData;
    if (pageSearch) rows = rows.filter((r: any) => r.path?.toLowerCase().includes(pageSearch.toLowerCase()));
    if (pagesSort === 'visitors') rows = [...rows].sort((a: any, b: any) => (b.visitors ?? 0) - (a.visitors ?? 0));
    if (pagesSort === 'bounce')   rows = [...rows].sort((a: any, b: any) => (b.bounce_rate ?? 0) - (a.bounce_rate ?? 0));
    return rows;
  }, [pagesData, pageSearch, pagesSort]);

  /* ── Compare prev period */
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareData,    setCompareData]    = useState<any>(null);

  /* ── Custom date range */
  const [customFrom, setCustomFrom] = useState('');
  const [customTo,   setCustomTo]   = useState('');

  /* ── Toast */
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  }, []);

  /* ── Theme */
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  /* ── Global segment filters */
  const [filterCountry, setFilterCountry] = useState('');
  const [filterDevice,  setFilterDevice]  = useState('');
  const [filterBrowser, setFilterBrowser] = useState('');

  /* ── UTM builder */
  const [utmUrl,      setUtmUrl]      = useState('');
  const [utmSource,   setUtmSource]   = useState('');
  const [utmMedium,   setUtmMedium]   = useState('');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [utmTerm,     setUtmTerm]     = useState('');
  const [utmContent,  setUtmContent]  = useState('');
  const [utmSaved,    setUtmSaved]    = useState<{url:string;source:string;medium:string;campaign:string;ts:number}[]>([]);

  /* ── Funnel builder */
  const [funnelSteps, setFunnelSteps] = useState<string[]>([]);

  /* ── API helper */
  const apiFetch = useCallback(async (path: string, opts?: RequestInit) => {
    const r = await fetch(`/api/proxy${path}`, opts ?? {});
    if (r.status === 401) { router.push('/login'); throw new Error('401'); }
    if (!r.ok) throw new Error(`API ${r.status}`);
    return r.json();
  }, [router]);


  /* ── Load sites once */
  useEffect(() => {
    fetch('/api/proxy/sites')
      .then(r => { if (r.status === 401) { router.push('/login'); return []; } return r.ok ? r.json() : []; })
      .then((s: Site[]) => {
        setSites(s);
        const stored = localStorage.getItem('aa_active_site');
        const id = (stored && s.find(x => x.api_key === stored)) ? stored : (s[0]?.api_key ?? '');
        setActiveSite(id);
        if (id) localStorage.setItem('aa_active_site', id);
      })
      .catch(() => {})
      .finally(() => setSitesLoaded(true));
  }, []);

  /* ── Fetch data on view/range/site change */
  useEffect(() => {
    if (!activeSite || !sitesLoaded) return;
    if (view === 'sites' || view === 'realtime' || view === 'utm') return;
    const from = customFrom || daysAgo(range);
    const to   = customTo   || today();
    const fx: Record<string,string> = {};
    if (filterCountry) fx['country'] = filterCountry;
    if (filterDevice)  fx['device']  = filterDevice;
    if (filterBrowser) fx['browser'] = filterBrowser;
    const fqs = Object.keys(fx).length ? '&' + new URLSearchParams(fx).toString() : '';
    const qs = (extra='') => `/query/${extra}?siteId=${activeSite}&from=${from}&to=${to}${fqs}`;
    setLoading(true);
    const fetchers: Record<string, () => Promise<void>> = {
      overview: async () => setOverviewData(await apiFetch(qs('overview'))),
      pages:    async () => setPagesData(   await apiFetch(qs('pages'))),
      sources:  async () => setSourcesData( await apiFetch(qs('sources'))),
      devices:  async () => setDevicesData( await apiFetch(qs('devices'))),
      events:   async () => setEventsData(  await apiFetch(qs('events'))),
      vitals:   async () => setVitalsData(  await apiFetch(qs('vitals'))),
      funnel:   async () => {
        const [ev, pg] = await Promise.all([apiFetch(qs('events')), apiFetch(qs('pages'))]);
        setEventsData(ev); setPagesData(pg);
      },
    };
    (fetchers[view] ?? (() => Promise.resolve()))().catch(() => {}).finally(() => setLoading(false));
  }, [activeSite, range, view, sitesLoaded, apiFetch, customFrom, customTo, filterCountry, filterDevice, filterBrowser]);

  /* ── Reload sites list when on /sites */
  useEffect(() => {
    if (view !== 'sites' || !sitesLoaded) return;
    apiFetch('/sites').then(setSites).catch(() => {});
  }, [view, sitesLoaded, apiFetch]);

  /* ── Realtime socket */
  useEffect(() => {
    if (view !== 'realtime' || !activeSite) return;
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4100';
    const socket = io(`${apiUrl}/realtime`, { withCredentials: true, transports: ['websocket'] });
    socketRef.current = socket;
    socket.on('connect', () => { setRtConnected(true); socket.emit('subscribe', { siteId: activeSite }); });
    socket.on('visitors', (d: any) => {
      setRtActive(d.active || 0);
      setRtPages((d.pages || []).map((p: string) => {
        const [ts, ...parts] = p.split(':');
        return { path: parts.join(':') || '/', ts: Number(ts) };
      }));
    });
    socket.on('disconnect', () => setRtConnected(false));
    return () => { socket.emit('unsubscribe', { siteId: activeSite }); socket.disconnect(); setRtConnected(false); };
  }, [view, activeSite]);

  /* ── Compare previous period */
  useEffect(() => {
    if (!compareEnabled || !activeSite) { setCompareData(null); return; }
    // Fetch the equivalent prior period (2× range back → 1× range back)
    apiFetch(`/query/overview?siteId=${activeSite}&from=${daysAgo(range * 2)}&to=${daysAgo(range)}`)
      .then(d => setCompareData(d))
      .catch(() => setCompareData(null));
  }, [compareEnabled, activeSite, range, apiFetch]);

  /* ── Keyboard shortcuts (g+1..8) */
  useEffect(() => {
    const VIEWS = ['overview','pages','sources','devices','events','vitals','realtime','sites'];
    let g = false;
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'g') { g = true; setTimeout(() => { g = false; }, 1200); return; }
      if (g) {
        const idx = parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < VIEWS.length) { router.push('/' + (VIEWS[idx] === 'overview' ? '' : VIEWS[idx])); g = false; }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [router]);

  /* ── Theme */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('aa_theme', theme);
  }, [theme]);

  useEffect(() => {
    const saved = (localStorage.getItem('aa_theme') ?? 'dark') as 'dark' | 'light';
    setTheme(saved);
  }, []);

  /* ── Load saved UTMs */
  useEffect(() => {
    try { setUtmSaved(JSON.parse(localStorage.getItem('aa_utms') ?? '[]')); } catch {}
  }, []);

  /* ── Actions */
  const switchSite = (id: string) => { setActiveSite(id); localStorage.setItem('aa_active_site', id); };
  const logout = () => fetch('/api/auth/logout', { method: 'POST' }).finally(() => router.push('/login'));
  const copy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 2200);
  };

  const createSite = async (e: React.FormEvent) => {
    e.preventDefault(); setCreating(true);
    try {
      const res = await apiFetch('/sites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: siteName, domain: siteDomain }) });
      setSites(prev => [res.site, ...prev]);
      setNewEmbed(res.embedCode ?? '');
      setSiteName(''); setSiteDomain('');
      showToast('Site created!', 'success');
    } catch { showToast('Failed to create site', 'error'); } finally { setCreating(false); }
  };

  const deleteSite = async (id: string) => {
    if (!confirm('Delete this site? Analytics data in ClickHouse is preserved.')) return;
    const deleted = sites.find(s => s.id === id);
    await apiFetch(`/sites/${id}`, { method: 'DELETE' }).catch(() => {});
    setSites(prev => prev.filter(s => s.id !== id));
    showToast('Site deleted', 'success');
    if (deleted && activeSite === deleted.api_key) {
      const next = sites.find(s => s.id !== id);
      switchSite(next?.api_key ?? '');
    }
  };

  /* ══════════════════════════════════════════════════════
     VIEW: OVERVIEW
  ═══════════════════════════════════════════════════════ */
  const viewOverview = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;
    const d = overviewData;
    const c = compareData;
    const series = d?.series || [];
    const visitorsLine  = series.map((s: any) => Number(s.visitors  ?? 0));
    const pageviewsLine = series.map((s: any) => Number(s.pageviews ?? 0));

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader
          title="Overview"
          sub={customFrom && customTo ? `${customFrom} → ${customTo}` : `Analytics for the last ${range} days`}
          range={range}
          onRange={r => { setRange(r); setCustomFrom(''); setCustomTo(''); setOverviewData(null); }}
          onCustom={(f, t) => { setCustomFrom(f); setCustomTo(t); setOverviewData(null); }}
          customFrom={customFrom}
          customTo={customTo}
          action={
            <button
              onClick={() => setCompareEnabled(p => !p)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                background: compareEnabled ? 'rgba(124,58,237,0.18)' : 'var(--bg-elevated)',
                border: `1px solid ${compareEnabled ? 'var(--violet)' : 'var(--border)'}`,
                color: compareEnabled ? 'var(--violet-light)' : 'var(--text-secondary)',
                transition: 'all 0.15s',
              }}
            >
              <I.compare /> Compare period
            </button>
          }
        />

        {/* Stat cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 16 }} className="stagger">
          <StatCard label="Unique Visitors" value={fmt(d?.visitors)}  accent="#7C3AED" sub={`${range}d period`}            loading={loading} sparkline={visitorsLine}  trend={pctChange(d?.visitors,   c?.visitors)} />
          <StatCard label="Page Views"      value={fmt(d?.pageviews)} accent="#3B82F6" sub={`${fmt(Math.round((d?.pageviews ?? 0) / Math.max(d?.sessions ?? 1, 1)))} / session`} loading={loading} sparkline={pageviewsLine} trend={pctChange(d?.pageviews,  c?.pageviews)} />
          <StatCard label="Sessions"        value={fmt(d?.sessions)}  accent="#10B981" sub="sessions"                       loading={loading} trend={pctChange(d?.sessions,   c?.sessions)} />
          <StatCard label="Bounce Rate"     value={`${Number(d?.bounce_rate ?? 0).toFixed(1)}%`} accent="#F59E0B" sub="single-page visits" loading={loading} trend={pctChange(d?.bounce_rate, c?.bounce_rate)} />
        </div>

        {/* Chart */}
        <SectionCard title="Visitors & Page Views — daily" noPad>
          <div style={{ padding: '16px 18px 10px' }}>
            {loading
              ? <div className="sk" style={{ height: 272, borderRadius: 8 }} />
              : <VisitorsChart data={series} />
            }
          </div>
        </SectionCard>

        {/* Heatmap calendar + AI insights row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
          <SectionCard title="Traffic Heatmap — last 90 days">
            <div style={{ padding: '14px 16px' }}>
              <HeatmapCalendar series={series} loading={loading} />
            </div>
          </SectionCard>
          <InsightsPanel overview={d} pages={pagesData} sources={sourcesData} devices={devicesData} compare={compareData} range={range} />
        </div>

        {/* Quick breakdown row */}
        {!loading && d && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginTop: 12 }}>
            {[
              { label: 'Avg session duration', value: d.avg_duration ? `${Math.round(d.avg_duration)}s` : '—', prev: c?.avg_duration },
              { label: 'New visitors',          value: fmt(d.new_visitors), prev: c?.new_visitors },
              { label: 'Returning visitors',    value: fmt(d.returning),    prev: c?.returning },
            ].map((item, i) => (
              <div key={i} className="card" style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.label}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>{item.value}</span>
                  {compareEnabled && item.prev !== undefined && (() => {
                    const delta = pctChange(Number(item.value.replace(/[KM,]/g,'')) || 0, Number(item.prev));
                    if (delta === undefined) return null;
                    return (
                      <span style={{ fontSize: 10, fontWeight: 700, color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}>
                        {delta >= 0 ? '+' : ''}{delta.toFixed(1)}%
                      </span>
                    );
                  })()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: PAGES
  ═══════════════════════════════════════════════════════ */
  const viewPages = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;

    const filtered = filteredPages;
    const max = filtered[0]?.views || 1;

    const SortTh = ({ col, label }: { col: 'views' | 'visitors' | 'bounce'; label: string }) => (
      <th style={{ width: 110, cursor: 'pointer', userSelect: 'none' }} onClick={() => setPagesSort(col)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: pagesSort === col ? 'var(--violet-light)' : undefined }}>
          {label}
          {pagesSort === col && <I.sortAsc />}
        </span>
      </th>
    );

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader
          title="Pages"
          sub="Top pages by views — click headers to sort"
          range={range}
          onRange={r => { setRange(r); setPagesData([]); }}
          action={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                onClick={() => exportCSV(
                  `pages-${activeSite}-${today()}.csv`,
                  ['#', 'Page', 'Views', 'Visitors', 'Bounce %'],
                  filtered.map((row, i) => [i+1, row.path, row.views, row.visitors, row.bounce_rate ? `${Number(row.bounce_rate).toFixed(1)}%` : '—'])
                )}
                style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 11px', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer', background:'var(--bg-elevated)', border:'1px solid var(--border)', color:'var(--text-secondary)' }}
              >
                <I.download /> Export CSV
              </button>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none', display: 'flex' }}>
                  <I.search />
                </span>
                <input
                  className="search-input"
                  placeholder="Filter pages…"
                  value={pageSearch}
                  onChange={e => setPageSearch(e.target.value)}
                />
              </div>
            </div>
          }
        />

        {/* Tabs */}
        <div className="tab-bar" style={{ marginBottom: 12 }}>
          {(['top', 'entry', 'exit'] as const).map(t => (
            <button key={t} className={`tab${pagesTab === t ? ' tab-active' : ''}`} onClick={() => setPagesTab(t)}>
              {t === 'top' ? 'Top Pages' : t === 'entry' ? 'Entry Pages' : 'Exit Pages'}
            </button>
          ))}
          <span style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'center', marginLeft: 6 }}>
            {filtered.length} pages
          </span>
        </div>

        <SectionCard noPad>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ paddingLeft: 16, width: 28 }}>#</th>
                <th>Page</th>
                <SortTh col="views"    label="Views"    />
                <SortTh col="visitors" label="Visitors" />
                <SortTh col="bounce"   label="Bounce %"  />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSk rows={8} cols={5} />
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5}><Empty msg={pageSearch ? 'No matching pages' : 'No page data'} sub={pageSearch ? 'Try a different filter' : 'No pageviews in this period'} /></td></tr>
              ) : (
                filtered.map((row, i) => {
                  const pct = Math.round((Number(row.views) / max) * 100);
                  const bounce = row.bounce_rate ? `${Number(row.bounce_rate).toFixed(0)}%` : '—';
                  return (
                    <tr key={i}
                      style={{ cursor: 'pointer' }}
                      onClick={e => {
                        const next = (e.currentTarget as HTMLElement).nextElementSibling as HTMLElement | null;
                        if (next?.classList.contains('page-detail')) {
                          next.style.display = next.style.display === 'none' ? 'table-row' : 'none';
                        }
                      }}
                    >
                      <td style={{ padding: '9px 0 9px 16px', width: 28 }}>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700 }}>{i + 1}</span>
                      </td>
                      <td style={{ padding: '9px 16px 9px 8px', maxWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                          <div style={{ width: 22, height: 22, borderRadius: 5, background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <I.globe />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.path}</div>
                            <div style={{ height: 2, background: 'rgba(255,255,255,0.04)', borderRadius: 2, overflow: 'hidden', marginTop: 4 }}>
                              <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg,#7C3AED,#A78BFA)', borderRadius: 2 }} />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '9px 16px' }}>
                        <span style={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmt(Number(row.views))}</span>
                      </td>
                      <td style={{ padding: '9px 16px' }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{fmt(Number(row.visitors))}</span>
                      </td>
                      <td style={{ padding: '9px 16px' }}>
                        <span style={{
                          fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 5,
                          background: row.bounce_rate > 70 ? 'var(--red-dim)' : row.bounce_rate > 40 ? 'var(--yellow-dim)' : 'var(--green-dim)',
                          color:      row.bounce_rate > 70 ? 'var(--red)'    : row.bounce_rate > 40 ? 'var(--yellow)'    : 'var(--green)',
                        }}>{bounce}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </SectionCard>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: SOURCES
  ═══════════════════════════════════════════════════════ */
  const viewSources = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;

    const referrers = sourcesData?.referrers || [];
    const campaigns = sourcesData?.campaigns || [];
    const mediums   = sourcesData?.mediums   || [];

    const tabs: { key: 'referrers' | 'campaigns' | 'medium'; label: string; count: number }[] = [
      { key: 'referrers', label: 'Referrers',  count: referrers.length },
      { key: 'campaigns', label: 'Campaigns',  count: campaigns.length },
      { key: 'medium',    label: 'Mediums',    count: mediums.length   },
    ];

    const activeRows: any[] = srcTab === 'referrers' ? referrers : srcTab === 'campaigns' ? campaigns : mediums;
    const labelKey = srcTab === 'referrers' ? 'source' : srcTab === 'campaigns' ? 'utm_campaign' : 'utm_medium';
    const max = activeRows[0]?.visitors || 1;

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="Sources" sub="Where your traffic comes from" range={range} onRange={r => { setRange(r); setSourcesData(null); }}
          action={
            <button
              onClick={() => exportCSV(
                `sources-${srcTab}-${today()}.csv`,
                ['#', srcTab === 'referrers' ? 'Source' : srcTab === 'campaigns' ? 'Campaign' : 'Medium', 'Visitors', 'Pageviews', 'Bounce %'],
                activeRows.slice(0, 50).map((row, i) => [i+1, row[labelKey] || '(direct)', row.visitors, row.pageviews ?? '', row.bounce_rate ? `${Number(row.bounce_rate).toFixed(1)}%` : ''])
              )}
              style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 11px', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer', background:'var(--bg-elevated)', border:'1px solid var(--border)', color:'var(--text-secondary)' }}
            >
              <I.download /> Export CSV
            </button>
          }
        />

        <SectionCard
          title="Traffic breakdown"
          action={
            <div className="tab-bar" style={{ marginLeft: 'auto' }}>
              {tabs.map(t => (
                <button key={t.key} className={`tab${srcTab === t.key ? ' tab-active' : ''}`} onClick={() => setSrcTab(t.key)}>
                  {t.label}
                  {t.count > 0 && <span style={{ marginLeft: 5, fontSize: 9, background: 'rgba(255,255,255,0.07)', padding: '1px 5px', borderRadius: 10 }}>{t.count}</span>}
                </button>
              ))}
            </div>
          }
          noPad
        >
          {loading
            ? <div style={{ padding: 18 }}>{Array.from({ length: 7 }).map((_, i) => <div key={i} style={{ marginBottom: 12 }}><Sk w={`${80 - i * 8}%`} h={11} /></div>)}</div>
            : activeRows.length === 0
              ? <Empty msg="No data" sub="No traffic from this source in this period" />
              : activeRows.slice(0, 20).map((row, i) => (
                  <BarRow
                    key={i}
                    rank={i + 1}
                    label={row[labelKey] || '(direct)'}
                    value={Number(row.visitors)}
                    sub={row.source && srcTab !== 'referrers' ? row.source : undefined}
                    max={max}
                    href={srcTab === 'referrers' && row[labelKey] && row[labelKey] !== '(direct)' ? `https://${row[labelKey]}` : undefined}
                    extra={
                      <div style={{ display: 'flex', gap: 24, fontSize: 11, color: 'var(--text-muted)' }}>
                        <span><b style={{ color: 'var(--text-primary)' }}>{fmt(row.visitors)}</b> visitors</span>
                        {row.pageviews && <span><b style={{ color: 'var(--text-primary)' }}>{fmt(row.pageviews)}</b> pageviews</span>}
                        {row.bounce_rate != null && <span>Bounce <b style={{ color: 'var(--text-primary)' }}>{Number(row.bounce_rate).toFixed(0)}%</b></span>}
                      </div>
                    }
                  />
                ))
          }
        </SectionCard>
      </div>
    );
  };


  /* ══════════════════════════════════════════════════════
     VIEW: DEVICES
  ═══════════════════════════════════════════════════════ */
  const viewDevices = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;
    const countries = devicesData?.countries || [];

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="Devices" sub="Browser, OS, device type & geography" range={range} onRange={r => { setRange(r); setDevicesData(null); }} />

        {/* Donut trio */}
        {loading
          ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 12 }}>
              {[0,1,2].map(i => <div key={i} className="card sk" style={{ height: 280 }} />)}
            </div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 12 }}>
              <DonutChart title="Device Type" data={devicesData?.devices  || []} />
              <DonutChart title="Browsers"    data={(devicesData?.browsers || []).slice(0,8)} />
              <DonutChart title="OS"          data={(devicesData?.os       || []).slice(0,8)} />
            </div>
        }

        {/* Countries */}
        <SectionCard title="Countries" noPad>
          {loading
            ? <div style={{ padding: 18 }}>{Array.from({ length: 6 }).map((_, i) => <div key={i} style={{ marginBottom: 12 }}><Sk w={`${70 - i * 8}%`} h={11} /></div>)}</div>
            : countries.length === 0
              ? <Empty msg="No country data" sub="No geo data for this period" />
              : countries.map((row: any, i: number) => (
                  <BarRow
                    key={i}
                    rank={i + 1}
                    label={row.name || '—'}
                    value={Number(row.count)}
                    max={countries[0]?.count || 1}
                    accent="#3B82F6"
                    extra={
                      <div style={{ display: 'flex', gap: 24, fontSize: 11, color: 'var(--text-muted)' }}>
                        <span><b style={{ color: 'var(--text-primary)' }}>{fmt(row.count)}</b> visitors</span>
                        <span><b style={{ color: 'var(--text-primary)' }}>{Math.round((row.count / (countries.reduce((s: number, c: any) => s + Number(c.count), 0) || 1)) * 100)}%</b> of total</span>
                      </div>
                    }
                  />
                ))
          }
        </SectionCard>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: EVENTS
  ═══════════════════════════════════════════════════════ */
  const viewEvents = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;
    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="Custom Events" sub="window.analytics.track('EventName', props)" range={range} onRange={r => { setRange(r); setEventsData([]); }}
          action={eventsData.length > 0 ? (
            <button
              onClick={() => exportCSV(
                `events-${today()}.csv`,
                ['Event', 'Total', 'Unique Visitors', 'Conversion %'],
                eventsData.map(row => {
                  const conv = overviewData?.visitors > 0 ? ((Number(row.unique_visitors) / overviewData.visitors) * 100).toFixed(1) : '';
                  return [row.name, row.count, row.unique_visitors, conv ? `${conv}%` : ''];
                })
              )}
              style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 11px', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer', background:'var(--bg-elevated)', border:'1px solid var(--border)', color:'var(--text-secondary)' }}
            >
              <I.download /> Export CSV
            </button>
          ) : undefined}
        />

        <SectionCard noPad>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ paddingLeft: 16 }}>Event</th>
                <th style={{ width: 110 }}>Total</th>
                <th style={{ width: 130 }}>Unique Visitors</th>
                <th style={{ width: 110 }}>Conversion %</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSk rows={6} cols={4} />
              ) : eventsData.length === 0 ? (
                <tr><td colSpan={4}>
                  <Empty msg="No custom events yet" sub="Instrument your app with window.analytics.track()" />
                </td></tr>
              ) : (
                eventsData.map((row, i) => {
                  const totalVisitors = overviewData?.visitors || 0;
                  const conv = totalVisitors > 0 ? ((Number(row.unique_visitors) / totalVisitors) * 100).toFixed(1) : null;
                  return (
                    <tr key={i}>
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 26, height: 26, borderRadius: 6, background: 'var(--violet-dim)', border: '1px solid rgba(124,58,237,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <I.events />
                          </div>
                          <span style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--violet-light)', fontWeight: 600 }}>{row.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span style={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmt(Number(row.count))}</span>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{fmt(Number(row.unique_visitors))}</span>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        {conv ? (
                          <span className="badge badge-violet">{conv}%</span>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </SectionCard>

        <div style={{ marginTop: 12, padding: '12px 16px', borderRadius: 10, background: 'var(--violet-dim)', border: '1px solid rgba(124,58,237,0.14)', fontSize: 11, color: 'var(--violet-light)', lineHeight: 1.6 }}>
          <code style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>window.analytics.track('Purchase', {'{ value: 49.99, currency: "USD" }'})</code>
        </div>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: VITALS
  ═══════════════════════════════════════════════════════ */
  const viewVitals = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;
    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="Web Vitals" sub="Core Web Vitals — p75 averages, last 30 days" />

        {loading
          ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 12 }}>
              {[0,1,2,3].map(i => (
                <div key={i} className="card" style={{ padding: '20px 22px' }}>
                  <Sk w={120} h={8} /><div style={{ marginTop: 14 }}><Sk h={38} w="48%" /></div>
                  <div style={{ marginTop: 16 }}><Sk h={3} /></div>
                </div>
              ))}
            </div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 12 }} className="stagger">
              <VitalCard abbr="LCP"  name="Largest Contentful Paint" value={vitalsData?.avg_lcp}  unit="ms" thresholds={[2500, 4000]} detail="Measures loading performance. Should occur within 2.5s of page load start." />
              <VitalCard abbr="FID"  name="First Input Delay"        value={vitalsData?.avg_fid}  unit="ms" thresholds={[100, 300]}   detail="Measures interactivity. Pages should respond to user input in <100ms." />
              <VitalCard abbr="CLS"  name="Cumulative Layout Shift"  value={vitalsData?.avg_cls}  unit=""   thresholds={[0.1, 0.25]}  detail="Measures visual stability. A score of 0.1 or less is considered good." />
              <VitalCard abbr="TTFB" name="Time to First Byte"       value={vitalsData?.avg_ttfb} unit="ms" thresholds={[800, 1800]}  detail="Measures server response time. Should be below 800ms for good UX." />
            </div>
        }

        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
          {[
            { label: 'Good threshold', color: '#10B981', desc: 'Passes Core Web Vitals' },
            { label: 'Needs improvement', color: '#F59E0B', desc: 'Room for optimization' },
            { label: 'Poor', color: '#F43F5E', desc: 'Fails Core Web Vitals' },
          ].map((item, i) => (
            <div key={i} className="card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: item.color, flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: item.color }}>{item.label}</div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>{item.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: REALTIME
  ═══════════════════════════════════════════════════════ */
  const viewRealtime = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
          <h1 style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.6px' }}>Realtime</h1>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '3px 11px', borderRadius: 20,
            background: rtConnected ? 'var(--green-dim)' : 'rgba(107,114,128,0.08)',
            border: `1px solid ${rtConnected ? 'rgba(16,185,129,0.25)' : 'rgba(107,114,128,0.15)'}`,
            fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em',
            color: rtConnected ? 'var(--green)' : 'var(--text-muted)',
          }}>
            <span style={{
              position: 'relative', width: 7, height: 7, flexShrink: 0,
            }}>
              <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: rtConnected ? 'var(--green)' : 'var(--text-muted)', animation: rtConnected ? 'glow-green 2s ease-in-out infinite' : 'none' }} />
              {rtConnected && <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--green)', animation: 'ping 1.5s ease-out infinite', opacity: 0.6 }} />}
            </span>
            {rtConnected ? 'Live' : 'Connecting…'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 12 }}>
          {/* Big counter */}
          <div className="card" style={{
            padding: '36px 20px',
            textAlign: 'center',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            minHeight: 220,
          }}>
            <div style={{
              fontSize: 96, fontWeight: 900, lineHeight: 1, letterSpacing: '-6px',
              fontVariantNumeric: 'tabular-nums',
              background: rtActive > 0
                ? 'linear-gradient(135deg, var(--green-bright) 0%, #059669 100%)'
                : 'linear-gradient(135deg, var(--text-muted) 0%, #374B6E 100%)',
              WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text',
            }}>{rtActive}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 14, fontWeight: 500 }}>Active right now</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>visitors in the last 5 minutes</div>

            {rtActive > 0 && (
              <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', animation: 'pulse 1.5s infinite' }} />
                <span style={{ fontSize: 10, color: 'var(--green)', fontWeight: 600 }}>Traffic is live</span>
              </div>
            )}
          </div>

          {/* Active pages */}
          <SectionCard title="Active pages" noPad>
            {rtPages.length === 0 ? (
              <Empty
                msg={rtConnected ? 'No active visitors right now' : 'Connecting to live stream…'}
                sub={rtConnected ? 'Visitors appear here within seconds of a pageview' : undefined}
              />
            ) : (
              <div style={{ overflowY: 'auto', maxHeight: 420 }}>
                {rtPages.map((p, i) => (
                  <div key={i}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 16px', borderBottom: '1px solid var(--border-dim)', transition: 'background 0.1s' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
                      <div style={{ position: 'relative', width: 8, height: 8, flexShrink: 0 }}>
                        <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--green)' }} />
                        <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--green)', animation: 'ping 2s ease-out infinite' }} />
                      </div>
                      <span style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.path}</span>
                    </div>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0, marginLeft: 12 }}>{relTime(p.ts)}</span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: SITES
  ═══════════════════════════════════════════════════════ */
  const viewSites = () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4100';

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="Sites" sub="Manage tracked sites and embed codes" />

        {/* Add site form */}
        <SectionCard title="Add a new site" noPad>
          <div style={{ padding: '16px 18px' }}>
            <form onSubmit={createSite} style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 5 }}>Site Name</label>
                <input value={siteName} onChange={e => setSiteName(e.target.value)} placeholder="My App" required />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 5 }}>Domain</label>
                <input value={siteDomain} onChange={e => setSiteDomain(e.target.value)} placeholder="app.example.com" required />
              </div>
              <button
                type="submit"
                disabled={creating}
                style={{ background: 'var(--violet)', color: '#fff', padding: '9px 18px', fontWeight: 600, flexShrink: 0 }}
              >
                <I.plus /> {creating ? 'Creating…' : 'Add Site'}
              </button>
            </form>
          </div>
        </SectionCard>

        {/* Success embed banner */}
        {newEmbed && (
          <div style={{ margin: '12px 0', padding: '14px 18px', borderRadius: 10, background: 'var(--green-dim)', border: '1px solid rgba(16,185,129,0.18)' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--green)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 7 }}>
              <I.check /> Site created — paste this snippet into your &lt;head&gt;
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <code className="code-block" style={{ flex: 1 }}>{newEmbed}</code>
              <button
                onClick={() => copy(newEmbed, 'embed')}
                style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', padding: '7px 13px', flexShrink: 0, marginTop: 2 }}
              >
                {copied === 'embed' ? <><I.check /> Copied</> : <><I.copy /> Copy</>}
              </button>
            </div>
          </div>
        )}

        {/* Sites list */}
        <div className="card" style={{ overflow: 'hidden', marginTop: 12 }}>
          {sites.length === 0
            ? <Empty msg="No sites yet" sub="Add your first site above to get started" />
            : sites.map((site, i) => {
                const embed = `<script async src="${apiUrl}/t.js" data-site-id="${site.api_key}"></script>`;
                const isActive = activeSite === site.api_key;
                return (
                  <div
                    key={site.id}
                    style={{ padding: '13px 16px', borderBottom: i < sites.length - 1 ? '1px solid var(--border-dim)' : 'none', display: 'flex', alignItems: 'center', gap: 12, transition: 'background 0.1s' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    {/* Status dot */}
                    <div style={{ position: 'relative', width: 9, height: 9, flexShrink: 0 }}>
                      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: isActive ? 'var(--green)' : 'var(--text-muted)', boxShadow: isActive ? '0 0 7px rgba(16,185,129,0.7)' : 'none' }} />
                      {isActive && <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--green)', animation: 'ping 2.5s ease-out infinite', opacity: 0.5 }} />}
                    </div>

                    {/* Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{site.name}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>{site.domain}</span>
                        <span className="badge badge-muted" style={{ fontSize: 9 }}>{site.api_key.slice(0, 8)}…</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: 7, flexShrink: 0, alignItems: 'center' }}>
                      {!isActive && (
                        <button
                          onClick={() => switchSite(site.api_key)}
                          style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', padding: '5px 11px', fontSize: 11 }}
                        >
                          Switch
                        </button>
                      )}
                      {isActive && <span className="badge badge-green">Active</span>}
                      <button
                        onClick={() => copy(embed, site.id)}
                        style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', padding: '5px 11px', fontSize: 11 }}
                      >
                        {copied === site.id ? <><I.check /> Copied</> : <><I.copy /> Embed</>}
                      </button>
                      <button
                        onClick={() => deleteSite(site.id)}
                        style={{ background: 'var(--red-dim)', border: '1px solid rgba(244,63,94,0.18)', color: 'var(--red)', padding: '5px 11px', fontSize: 11 }}
                      >
                        <I.trash /> Delete
                      </button>
                    </div>
                  </div>
                );
              })
          }
        </div>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: FUNNEL BUILDER
  ═══════════════════════════════════════════════════════ */
  const viewFunnel = () => {
    if (!activeSite) return <NoSite onGoToSites={() => router.push('/sites')} />;
    const allOptions = [
      ...eventsData.map((e: any) => ({ type: 'event', label: e.name, key: `event:${e.name}`, value: Number(e.unique_visitors ?? 0) })),
      ...pagesData.slice(0, 15).map((p: any) => ({ type: 'page', label: p.path, key: `page:${p.path}`, value: Number(p.visitors ?? 0) })),
    ];
    const stepValues = funnelSteps.map(step => {
      const opt = allOptions.find(o => o.key === step);
      return { key: step, label: opt?.label ?? step.slice(step.indexOf(':')+1), value: opt?.value ?? 0, type: step.split(':')[0] };
    });
    const firstVal = stepValues[0]?.value || 1;

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="Funnel Builder" sub="Map conversion paths across events and pages" range={range} onRange={r=>{setRange(r);setEventsData([]);setPagesData([]);}} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 16 }}>
          {/* Step config panel */}
          <div>
            <SectionCard title="Add Steps">
              <div style={{ padding: '12px 16px' }}>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Select event or page</label>
                  <select style={{ width: '100%', fontSize: 12, padding: '8px 10px', borderRadius: 8 }}
                    onChange={e => { if (e.target.value && !funnelSteps.includes(e.target.value)) { setFunnelSteps(p => [...p, e.target.value]); } e.target.value = ''; }}>
                    <option value="">Choose a step…</option>
                    {eventsData.length > 0 && <optgroup label="Events">{eventsData.map((e:any) => <option key={`event:${e.name}`} value={`event:${e.name}`}>{e.name}</option>)}</optgroup>}
                    {pagesData.length > 0 && <optgroup label="Pages">{pagesData.slice(0,15).map((p:any) => <option key={`page:${p.path}`} value={`page:${p.path}`}>{p.path}</option>)}</optgroup>}
                  </select>
                </div>
                {funnelSteps.length > 0 && (
                  <>
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 8 }}>Steps ({funnelSteps.length})</div>
                    {funnelSteps.map((step, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', marginBottom: 6, borderRadius: 8, background: 'var(--bg-elevated)', border: '1px solid var(--border-dim)' }}>
                        <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--violet-dim)', color: 'var(--violet-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, flexShrink: 0 }}>{i+1}</span>
                        <span style={{ flex: 1, fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{step.split(':').slice(1).join(':')}</span>
                        <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: step.startsWith('event') ? 'var(--violet-dim)' : 'rgba(59,130,246,0.12)', color: step.startsWith('event') ? 'var(--violet-light)' : 'var(--blue)' }}>{step.startsWith('event') ? 'event' : 'page'}</span>
                        <button onClick={() => setFunnelSteps(p => p.filter((_,j)=>j!==i))} style={{ color: 'var(--red)', background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex' }}><I.trash /></button>
                      </div>
                    ))}
                    <button onClick={() => setFunnelSteps([])} style={{ width: '100%', marginTop: 8, padding: '7px', borderRadius: 8, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 11, cursor: 'pointer' }}>Clear all</button>
                  </>
                )}
                {funnelSteps.length === 0 && loading && (
                  <div style={{ padding: '16px 0' }}><Sk w="80%" h={11} /></div>
                )}
                {funnelSteps.length === 0 && !loading && allOptions.length === 0 && (
                  <Empty msg="No events or pages loaded" sub="Navigate to Events or Pages view first" />
                )}
              </div>
            </SectionCard>
          </div>

          {/* Funnel visualization */}
          <SectionCard title="Conversion Funnel">
            <div style={{ padding: '16px 20px' }}>
              {stepValues.length === 0 ? (
                <Empty msg="Add steps on the left" sub="Select events and pages to visualize your funnel" />
              ) : (
                <>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 16 }}>
                    ⚡ Values are independent unique counts — for session-based analysis, add cross-session query support to the backend.
                  </div>
                  {stepValues.map((step, i) => {
                    const fromFirst = firstVal > 0 ? ((step.value / firstVal) * 100) : 0;
                    const fromPrev  = i === 0 ? 100 : (stepValues[i-1].value > 0 ? (step.value / stepValues[i-1].value * 100) : 0);
                    const barW = Math.max(fromFirst, 2);
                    const dropColor = fromPrev < 30 ? 'var(--red)' : fromPrev < 60 ? 'var(--yellow)' : 'var(--green)';
                    return (
                      <div key={`${i}-${step.key}`} style={{ marginBottom: 22 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--violet-dim)', color: 'var(--violet-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, flexShrink: 0 }}>{i+1}</span>
                            <span style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--text-secondary)' }}>{step.label}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmt(step.value)}</span>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 5, background: fromFirst > 50 ? 'var(--green-dim)' : 'var(--yellow-dim)', color: fromFirst > 50 ? 'var(--green)' : 'var(--yellow)' }}>{fromFirst.toFixed(0)}%</span>
                          </div>
                        </div>
                        <div style={{ height: 28, background: 'var(--bg-elevated)', borderRadius: 7, overflow: 'hidden', position: 'relative' }}>
                          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${barW}%`, background: `linear-gradient(90deg, var(--violet), var(--violet-light))`, borderRadius: 7, transition: 'width 0.6s cubic-bezier(0.4,0,0.2,1)', display: 'flex', alignItems: 'center', paddingLeft: 10 }}>
                            {barW > 12 && <span style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{fromFirst.toFixed(0)}%</span>}
                          </div>
                        </div>
                        {i > 0 && (
                          <div style={{ fontSize: 10, marginTop: 5, color: dropColor }}>
                            ↓ {fromPrev.toFixed(0)}% from previous step
                            {fromPrev < 50 && <span style={{ marginLeft: 6, opacity: 0.7 }}>— significant drop-off</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {stepValues.length > 1 && (
                    <div className="card" style={{ padding: '12px 16px', marginTop: 8, background: 'var(--bg-elevated)' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>Overall Conversion</div>
                      <div style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-1px', color: stepValues[stepValues.length-1].value/firstVal > 0.5 ? 'var(--green)' : 'var(--yellow)' }}>
                        {((stepValues[stepValues.length-1].value / firstVal) * 100).toFixed(1)}%
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{fmt(stepValues[stepValues.length-1].value)} out of {fmt(firstVal)} completed the full funnel</div>
                    </div>
                  )}
                </>
              )}
            </div>
          </SectionCard>
        </div>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     VIEW: UTM BUILDER
  ═══════════════════════════════════════════════════════ */
  const viewUTM = () => {
    const params: Record<string,string> = {};
    if (utmSource)   params['utm_source']   = utmSource;
    if (utmMedium)   params['utm_medium']   = utmMedium;
    if (utmCampaign) params['utm_campaign'] = utmCampaign;
    if (utmTerm)     params['utm_term']     = utmTerm;
    if (utmContent)  params['utm_content']  = utmContent;
    const qs = new URLSearchParams(params).toString();
    const baseUrl = utmUrl.replace(/\?.*$/, '');
    const generated = baseUrl ? (qs ? `${baseUrl}?${qs}` : baseUrl) : '';

    const saveUtm = () => {
      if (!generated) return;
      const entry = { url: generated, source: utmSource, medium: utmMedium, campaign: utmCampaign, ts: Date.now() };
      const next = [entry, ...utmSaved].slice(0, 20);
      setUtmSaved(next);
      localStorage.setItem('aa_utms', JSON.stringify(next));
      showToast('UTM link saved!');
    };

    const FIELDS = [
      { label: 'Website URL *',   value: utmUrl,      setter: setUtmUrl,      placeholder: 'https://yoursite.com/landing',   hint: 'The page you are sending traffic to' },
      { label: 'Source *',        value: utmSource,   setter: setUtmSource,   placeholder: 'google, newsletter, twitter',     hint: 'Where the traffic is coming from' },
      { label: 'Medium',          value: utmMedium,   setter: setUtmMedium,   placeholder: 'cpc, email, social, organic',     hint: 'The marketing channel' },
      { label: 'Campaign',        value: utmCampaign, setter: setUtmCampaign, placeholder: 'spring_sale_2025, product_launch', hint: 'Specific campaign name or promo' },
      { label: 'Term (optional)', value: utmTerm,     setter: setUtmTerm,     placeholder: 'analytics dashboard',             hint: 'Paid keywords (for search ads)' },
      { label: 'Content (optional)', value: utmContent, setter: setUtmContent, placeholder: 'hero_cta, sidebar_link',          hint: 'Differentiate ads/links in A/B tests' },
    ];

    return (
      <div style={{ padding: '26px 32px' }} className="fade-up">
        <PageHeader title="UTM Builder" sub="Generate campaign tracking URLs for any marketing channel" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {/* Form */}
          <SectionCard title="Build Your Link">
            <div style={{ padding: '16px' }}>
              {FIELDS.map(f => (
                <div key={f.label} style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>{f.label}</label>
                  <input
                    value={f.value} onChange={e => f.setter(e.target.value)}
                    placeholder={f.placeholder}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px', borderRadius: 8, fontSize: 12, border: '1px solid var(--border)', background: 'var(--bg-elevated)', color: 'var(--text-primary)', fontFamily: 'var(--font)', outline: 'none', transition: 'border-color 0.15s' }}
                    onFocus={e => (e.target.style.borderColor = 'var(--border-focus)')}
                    onBlur={e => (e.target.style.borderColor = 'var(--border)')}
                  />
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>{f.hint}</div>
                </div>
              ))}
            </div>
          </SectionCard>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Generated URL */}
            <SectionCard title="Generated URL">
              <div style={{ padding: '16px' }}>
                {generated ? (
                  <>
                    <div className="code-block" style={{ wordBreak: 'break-all', fontSize: 11, lineHeight: 1.7, marginBottom: 14, maxHeight: 120, overflowY: 'auto' }}>
                      {generated}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={() => { navigator.clipboard.writeText(generated); showToast('Copied to clipboard!'); }}
                        style={{ flex: 1, padding: '9px 14px', borderRadius: 8, background: 'var(--violet)', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <I.copy /> Copy URL
                      </button>
                      <button onClick={saveUtm}
                        style={{ padding: '9px 14px', borderRadius: 8, background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer' }}>
                        Save
                      </button>
                    </div>
                  </>
                ) : (
                  <Empty msg="Fill URL + Source to generate" sub="Required fields marked with *" />
                )}
              </div>
            </SectionCard>

            {/* Saved UTMs */}
            {utmSaved.length > 0 && (
              <SectionCard title={`Saved Links (${utmSaved.length})`} noPad>
                <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                  {utmSaved.map((u, i) => (
                    <div key={i} style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-dim)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--violet-light)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.url}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>
                          {u.source && <span className="badge badge-violet" style={{ marginRight: 4 }}>{u.source}</span>}
                          {u.medium && <span className="badge badge-muted" style={{ marginRight: 4 }}>{u.medium}</span>}
                          {u.campaign && <span className="badge badge-muted">{u.campaign}</span>}
                        </div>
                      </div>
                      <button onClick={() => { navigator.clipboard.writeText(u.url); showToast('Copied!'); }}
                        style={{ padding: '4px 8px', borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 10, cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <I.copy /> Copy
                      </button>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}
          </div>
        </div>
      </div>
    );
  };

  /* ══════════════════════════════════════════════════════
     NAV CONFIG
  ═══════════════════════════════════════════════════════ */
  const NAV_ANALYTICS = [
    { href: '/overview', label: 'Overview',    Icon: I.overview },
    { href: '/realtime', label: 'Realtime',    Icon: I.realtime },
    { href: '/pages',    label: 'Pages',       Icon: I.pages    },
    { href: '/sources',  label: 'Sources',     Icon: I.sources  },
    { href: '/devices',  label: 'Devices',     Icon: I.devices  },
    { href: '/events',   label: 'Events',      Icon: I.events   },
    { href: '/vitals',   label: 'Web Vitals',  Icon: I.vitals   },
    { href: '/funnel',   label: 'Funnel',      Icon: I.funnel   },
  ];
  const NAV_MANAGE = [
    { href: '/sites', label: 'Sites',       Icon: I.sites },
    { href: '/utm',   label: 'UTM Builder', Icon: I.link  },
  ];

  const VIEWS: Record<string, () => React.ReactNode> = {
    overview: viewOverview,
    realtime: viewRealtime,
    pages:    viewPages,
    sources:  viewSources,
    devices:  viewDevices,
    events:   viewEvents,
    vitals:   viewVitals,
    funnel:   viewFunnel,
    utm:      viewUTM,
    sites:    viewSites,
  };

  const activeSiteName = sites.find(s => s.api_key === activeSite)?.name ?? '';
  const activeSiteDomain = sites.find(s => s.api_key === activeSite)?.domain ?? '';

  /* ══════════════════════════════════════════════════════
     RENDER
  ═══════════════════════════════════════════════════════ */
  return (
    <div style={{ display: 'flex', height: '100vh', background: 'var(--bg)', overflow: 'hidden' }} data-theme={theme}>

      {/* ─────────────────── SIDEBAR ─────────────────── */}
      <aside style={{
        width: 214, flexShrink: 0,
        background: 'var(--bg-card)',
        borderRight: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column',
        height: '100vh', overflowY: 'auto',
      }}>
        {/* Logo */}
        <div style={{ padding: '16px 14px 12px', borderBottom: '1px solid var(--border-dim)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div style={{
              width: 30, height: 30, borderRadius: 9,
              background: 'linear-gradient(135deg, #7C3AED 0%, #3B82F6 100%)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 14, fontWeight: 900, color: '#fff', flexShrink: 0,
              boxShadow: '0 2px 12px rgba(124,58,237,0.4)',
            }}>A</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '-0.4px', lineHeight: 1.2 }}>Advance</div>
              <div style={{ fontSize: 9, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: 1 }}>Analytics</div>
            </div>
          </div>
        </div>

        {/* Site selector */}
        {sites.length > 0 && (
          <div style={{ padding: '10px 10px 6px' }}>
            <div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', padding: '0 4px', marginBottom: 5 }}>Site</div>
            <select
              value={activeSite}
              onChange={e => switchSite(e.target.value)}
              style={{ fontSize: 11, padding: '6px 10px', borderRadius: 7, width: '100%' }}
            >
              {sites.map(s => <option key={s.id} value={s.api_key}>{s.name}</option>)}
            </select>
          </div>
        )}

        {/* Nav */}
        <nav style={{ flex: 1, padding: '6px 0' }}>
          <div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', padding: '10px 16px 5px' }}>Analytics</div>
          {NAV_ANALYTICS.map(n => (
            <Link
              key={n.href}
              href={n.href}
              className={`nav-link${view === n.href.slice(1) ? ' active' : ''}`}
            >
              <span className="nav-icon"><n.Icon /></span>
              {n.label}
              {n.href === '/realtime' && rtConnected && (
                <span style={{ marginLeft: 'auto', width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', animation: 'pulse 1.5s infinite', flexShrink: 0 }} />
              )}
            </Link>
          ))}

          <div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-muted)', padding: '12px 16px 5px' }}>Management</div>
          {NAV_MANAGE.map(n => (
            <Link
              key={n.href}
              href={n.href}
              className={`nav-link${view === n.href.slice(1) ? ' active' : ''}`}
            >
              <span className="nav-icon"><n.Icon /></span>
              {n.label}
              {sites.length > 0 && (
                <span style={{ marginLeft: 'auto', fontSize: 9, background: 'rgba(255,255,255,0.06)', padding: '1px 6px', borderRadius: 9, color: 'var(--text-muted)', flexShrink: 0 }}>
                  {sites.length}
                </span>
              )}
            </Link>
          ))}
        </nav>

        {/* Bottom: active site + logout */}
        <div style={{ padding: '10px', borderTop: '1px solid var(--border-dim)' }}>
          {activeSiteName && (
            <div style={{ padding: '8px 10px', marginBottom: 8, borderRadius: 8, background: 'var(--bg-elevated)', border: '1px solid var(--border-dim)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <div style={{ position: 'relative', width: 7, height: 7, flexShrink: 0 }}>
                  <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--green)', animation: 'glow-green 3s ease-in-out infinite' }} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeSiteName}</div>
                  {activeSiteDomain && <div style={{ fontSize: 9, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 1 }}>{activeSiteDomain}</div>}
                </div>
              </div>
            </div>
          )}
          <button
            onClick={logout}
            style={{ width: '100%', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', padding: '7px 12px', fontSize: 11, justifyContent: 'center' }}
          >
            <I.logout /> Sign out
          </button>

          {/* Theme toggle */}
          <button
            onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}
            style={{ width: '100%', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', padding: '7px 12px', fontSize: 11, justifyContent: 'center', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
          >
            {theme === 'dark' ? <I.sun /> : <I.moon />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>

          {/* Keyboard shortcuts hint */}
          <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-dim)' }}>
            <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 6 }}>Keyboard shortcuts</div>
            {[['g + 1', 'Overview'], ['g + 2', 'Pages'], ['g + 3', 'Sources'], ['g + 4', 'Devices'], ['g + 5', 'Events'], ['g + 6', 'Vitals']].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>{v}</span>
                <kbd style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-secondary)', fontFamily: 'var(--mono)' }}>{k}</kbd>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* ──────────────────── MAIN ───────────────────── */}
      <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
        {/* Global filter bar — only when devices data is loaded */}
        {!['sites', 'realtime', 'utm'].includes(view) && activeSite && (
          <FilterBar
            countries={(devicesData?.countries ?? []).map((c: any) => c.country || c.name || (typeof c === 'string' ? c : null)).filter(Boolean) as string[]}
            deviceTypes={(devicesData?.devices ?? []).map((d: any) => d.device_type || d.name || (typeof d === 'string' ? d : null)).filter(Boolean) as string[]}
            browsers={(devicesData?.browsers ?? []).slice(0, 10).map((b: any) => b.browser || b.name || (typeof b === 'string' ? b : null)).filter(Boolean) as string[]}
            filterCountry={filterCountry} filterDevice={filterDevice} filterBrowser={filterBrowser}
            onCountry={setFilterCountry} onDevice={setFilterDevice} onBrowser={setFilterBrowser}
          />
        )}
        <div style={{ flex: 1 }}>
          {(VIEWS[view] ?? VIEWS.overview)()}
        </div>
      </main>

      {/* ──────────────────── TOAST ──────────────────── */}
      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  );
}
