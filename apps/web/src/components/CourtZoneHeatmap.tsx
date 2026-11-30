interface CourtZoneHeatmapProps {
  title: string;
  zones: Record<string, number>;
  accentColor?: 'cyan' | 'amber';
}

// Standard volleyball court 6-zone layout (viewed from net to backline, or standard top-down target court):
// Front row (near net): 4 (left), 3 (center), 2 (right)
// Back row: 5 (left), 6 (center), 1 (right)
// Extended DV zones 7, 8, 9 are mapped into back/mid if present, or shown in summary.
const COURT_GRID = [
  ['4', '3', '2'],
  ['5', '6', '1'],
];

export default function CourtZoneHeatmap({
  title,
  zones,
  accentColor = 'cyan',
}: CourtZoneHeatmapProps) {
  const counts: Record<string, number> = {
    '1': (zones['1'] || 0) + (zones['9'] || 0),
    '2': zones['2'] || 0,
    '3': zones['3'] || 0,
    '4': zones['4'] || 0,
    '5': (zones['5'] || 0) + (zones['7'] || 0),
    '6': (zones['6'] || 0) + (zones['8'] || 0),
  };

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...Object.values(counts));

  return (
    <div className="bg-black/20 border border-border rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-black uppercase tracking-wider text-text-secondary">
          {title}
        </h4>
        <span className="text-[11px] font-bold text-text-tertiary">
          {total} azioni con zona
        </span>
      </div>

      {/* Net indicator */}
      <div className="relative rounded-xl overflow-hidden border border-white/15 bg-[#070B12]/70">
        <div className="h-2 w-full bg-gradient-to-r from-white/20 via-[#38BDF8]/60 to-white/20 text-[9px] text-center leading-none" />
        <div className="text-[9px] font-bold uppercase tracking-widest text-center text-text-tertiary py-0.5 bg-white/5 border-b border-white/10">
          Rete
        </div>

        <div className="grid grid-rows-2 divide-y divide-white/10">
          {COURT_GRID.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-3 divide-x divide-white/10">
              {row.map((zone) => {
                const val = counts[zone] || 0;
                const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                const intensity = val / max;

                const bgStyle =
                  val === 0
                    ? 'transparent'
                    : accentColor === 'cyan'
                    ? `rgba(56, 189, 248, ${0.12 + intensity * 0.45})`
                    : `rgba(245, 158, 11, ${0.12 + intensity * 0.45})`;

                return (
                  <div
                    key={zone}
                    style={{ backgroundColor: bgStyle }}
                    className="p-3 flex flex-col items-center justify-center min-h-[64px] transition-colors"
                  >
                    <span className="text-[10px] font-bold text-text-tertiary">Z{zone}</span>
                    <span className="text-sm font-black text-text-primary mt-0.5">{pct}%</span>
                    <span className="text-[10px] text-text-secondary">({val})</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
