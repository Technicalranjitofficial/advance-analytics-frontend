export default function StatsCard({
  label, value, icon, loading,
}: {
  label: string; value: string; icon: string; loading?: boolean;
}) {
  return (
    <div style={{
      background: '#111', border: '1px solid #1f2937', borderRadius: 12,
      padding: '18px 20px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
        <span style={{ fontSize: 18 }}>{icon}</span>
      </div>
      <div style={{ fontSize: 30, fontWeight: 800, color: loading ? '#374151' : '#f9fafb', letterSpacing: '-0.5px' }}>
        {loading ? '—' : value}
      </div>
    </div>
  );
}
