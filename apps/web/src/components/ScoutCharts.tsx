import { BarChart3, Target, TrendingUp, Layers } from 'lucide-react';

interface ScoutChartsProps {
  teamStats: any;
}

export default function ScoutCharts({ teamStats }: ScoutChartsProps) {
  if (!teamStats) return null;

  const rec = teamStats.reception || { total: 0, perf: 0, pos: 0, error: 0 };
  const att = teamStats.attack || { total: 0, kill: 0, error: 0, blocked: 0 };

  const recOnlyPos = Math.max(0, (rec.pos || 0) - (rec.perf || 0));
  const recNeutralOrNeg = Math.max(0, (rec.total || 0) - (rec.pos || 0) - (rec.error || 0));
  const attInPlay = Math.max(
    0,
    (att.total || 0) - (att.kill || 0) - (att.error || 0) - (att.blocked || 0)
  );

  const pct = (part: number, total: number) =>
    total > 0 ? Math.round((part / total) * 1000) / 10 : 0;

  const dist: any[] = teamStats.attackDistribution || [];
  const sets: any[] = teamStats.setBreakdown || [];
  const rotations: any[] = teamStats.rotations || [];

  const maxRotAbs = Math.max(
    1,
    ...rotations.map((r) => Math.abs((r.pointsFor || 0) - (r.pointsAgainst || 0)))
  );

  return (
    <div className="space-y-4">
      {/* 1. Stacked Quality Bars: Reception & Attack */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Reception Breakdown */}
        <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
              Qualità Ricezione ({rec.total})
            </h4>
            <span className="text-xs font-black text-[#38BDF8]">
              {rec.posPct || 0}% Pos
            </span>
          </div>

          {rec.total > 0 ? (
            <>
              <div className="h-4 w-full rounded-full overflow-hidden flex bg-black/30">
                <div
                  style={{ width: `${pct(rec.perf, rec.total)}%` }}
                  className="bg-emerald-400 h-full"
                  title={`Perfetta (#): ${rec.perf}`}
                />
                <div
                  style={{ width: `${pct(recOnlyPos, rec.total)}%` }}
                  className="bg-[#38BDF8] h-full"
                  title={`Positiva (+): ${recOnlyPos}`}
                />
                <div
                  style={{ width: `${pct(recNeutralOrNeg, rec.total)}%` }}
                  className="bg-amber-400/80 h-full"
                  title={`Neutra/Neg (!/-): ${recNeutralOrNeg}`}
                />
                <div
                  style={{ width: `${pct(rec.error, rec.total)}%` }}
                  className="bg-red-500 h-full"
                  title={`Errore (=): ${rec.error}`}
                />
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-text-secondary">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
                  # Perf: <strong>{rec.perf}</strong> ({pct(rec.perf, rec.total)}%)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8]" />
                  + Pos: <strong>{recOnlyPos}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/80" />
                  !/- Neg: <strong>{recNeutralOrNeg}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                  = Err: <strong>{rec.error}</strong>
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-text-tertiary">Nessuna ricezione rilevata in questo scout.</p>
          )}
        </div>

        {/* Attack Breakdown */}
        <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              Esito Attacchi ({att.total})
            </h4>
            <span className="text-xs font-black text-emerald-400">
              {att.effPct || 0}% Eff
            </span>
          </div>

          {att.total > 0 ? (
            <>
              <div className="h-4 w-full rounded-full overflow-hidden flex bg-black/30">
                <div
                  style={{ width: `${pct(att.kill, att.total)}%` }}
                  className="bg-emerald-400 h-full"
                  title={`Punto (#): ${att.kill}`}
                />
                <div
                  style={{ width: `${pct(attInPlay, att.total)}%` }}
                  className="bg-slate-400/60 h-full"
                  title={`Difeso / In gioco: ${attInPlay}`}
                />
                <div
                  style={{ width: `${pct(att.blocked, att.total)}%` }}
                  className="bg-amber-500 h-full"
                  title={`Murato (/): ${att.blocked}`}
                />
                <div
                  style={{ width: `${pct(att.error, att.total)}%` }}
                  className="bg-red-500 h-full"
                  title={`Errore (=): ${att.error}`}
                />
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-text-secondary">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
                  # Punti: <strong>{att.kill}</strong> ({pct(att.kill, att.total)}%)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-400/60" />
                  In gioco: <strong>{attInPlay}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                  / Murati: <strong>{att.blocked}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                  = Err: <strong>{att.error}</strong>
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-text-tertiary">Nessun attacco rilevato in questo scout.</p>
          )}
        </div>
      </div>

      {/* 2. Attack Distribution & Efficiency by Zone + Set-by-Set Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Setter / Attack Distribution */}
        <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-[#38BDF8]" />
            Distribuzione Attacchi & Efficienza
          </h4>

          {dist.some((d) => d.total > 0) ? (
            <div className="space-y-3">
              {dist.map((d) => (
                <div key={d.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-text-primary">{d.label}</span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="text-text-secondary">
                        <strong>{d.pct}%</strong> ({d.total} att)
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          d.effPct >= 30
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : d.effPct >= 10
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-red-500/15 text-red-400'
                        }`}
                      >
                        Eff {d.effPct}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-black/30 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(2, d.pct)}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#0EA5E9] to-[#38BDF8]"
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-text-tertiary py-4">
              Zone di partenza attacco non presenti in questo file.
            </p>
          )}
        </div>

        {/* Efficiency by Set */}
        <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            Andamento Efficienza per Set
          </h4>

          {sets.length > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-5 gap-2 items-end h-36 pt-4 px-1">
                {sets.map((s) => (
                  <div key={s.set} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <div className="flex items-end gap-1 h-24 w-full justify-center">
                      <div
                        style={{ height: `${Math.max(6, Math.min(100, s.recPosPct))}%` }}
                        className="w-3 rounded-t bg-[#38BDF8]"
                        title={`Set ${s.set} Ric Pos: ${s.recPosPct}%`}
                      />
                      <div
                        style={{ height: `${Math.max(6, Math.min(100, s.attKillPct))}%` }}
                        className="w-3 rounded-t bg-emerald-400"
                        title={`Set ${s.set} Att Kill: ${s.attKillPct}%`}
                      />
                      <div
                        style={{ height: `${Math.max(6, Math.min(100, Math.max(0, s.attEffPct)))}%` }}
                        className="w-3 rounded-t bg-amber-400"
                        title={`Set ${s.set} Att Eff: ${s.attEffPct}%`}
                      />
                    </div>
                    <span className="text-[11px] font-black text-text-secondary">S{s.set}</span>
                    <span className="text-[10px] text-text-tertiary">
                      {s.attEffPct}%
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-text-secondary border-t border-border pt-2">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8]" /> Ric Pos%
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Att Kill%
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Att Eff%
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-text-tertiary py-4">Dati per set non disponibili.</p>
          )}
        </div>
      </div>

      {/* 3. Visual Rotation +/- Chart */}
      {rotations.length > 0 && (
        <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-[#38BDF8]" />
            Bilancio Punti per Rotazione (P1 – P6)
          </h4>
          <div className="grid grid-cols-6 gap-2">
            {rotations.map((r) => {
              const diff = (r.pointsFor || 0) - (r.pointsAgainst || 0);
              const barPct = Math.round((Math.abs(diff) / maxRotAbs) * 100);
              return (
                <div
                  key={r.rotation}
                  className="p-2.5 rounded-xl bg-black/20 border border-border/60 flex flex-col items-center gap-1.5"
                >
                  <span className="text-xs font-black text-[#38BDF8]">P{r.rotation}</span>
                  <span
                    className={`text-sm font-black ${
                      diff > 0
                        ? 'text-emerald-400'
                        : diff < 0
                        ? 'text-red-400'
                        : 'text-text-secondary'
                    }`}
                  >
                    {diff > 0 ? `+${diff}` : diff}
                  </span>
                  <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(10, barPct)}%` }}
                      className={`h-full rounded-full ${
                        diff >= 0 ? 'bg-emerald-400' : 'bg-red-400'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] text-text-tertiary">
                    Ric {r.recPosPct}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
