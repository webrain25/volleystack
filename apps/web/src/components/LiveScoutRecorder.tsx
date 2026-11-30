import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import {
  Play,
  RotateCcw,
  Save,
  Download,
  Plus,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface LiveScoutRecorderProps {
  teamId: string;
  teamName?: string;
  onSaved?: (scoutId: string) => void;
}

type SkillCode = 'S' | 'R' | 'E' | 'A' | 'B' | 'D';
type GradeCode = '#' | '+' | '!' | '-' | '/' | '=';

interface LiveAction {
  id: number;
  set: number;
  homeScore: number;
  awayScore: number;
  side: 'HOME' | 'AWAY';
  playerNumber: number;
  skill: SkillCode;
  grade: GradeCode;
  zone?: string;
  homeRot: number;
  awayRot: number;
  timestampSec: number;
}

const SKILLS: Array<{ code: SkillCode; label: string }> = [
  { code: 'S', label: 'Battuta (S)' },
  { code: 'R', label: 'Ricezione (R)' },
  { code: 'E', label: 'Alzata (E)' },
  { code: 'A', label: 'Attacco (A)' },
  { code: 'B', label: 'Muro (B)' },
  { code: 'D', label: 'Difesa (D)' },
];

const GRADES: Array<{ code: GradeCode; label: string; color: string }> = [
  { code: '#', label: '# Punto/Perf', color: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' },
  { code: '+', label: '+ Positiva', color: 'bg-[#38BDF8]/20 border-[#38BDF8]/40 text-[#38BDF8]' },
  { code: '!', label: '! Neutra', color: 'bg-slate-500/20 border-slate-500/40 text-slate-300' },
  { code: '-', label: '- Negativa', color: 'bg-amber-500/20 border-amber-500/40 text-amber-300' },
  { code: '/', label: '/ Murato/Slash', color: 'bg-orange-500/20 border-orange-500/40 text-orange-300' },
  { code: '=', label: '= Errore', color: 'bg-red-500/20 border-red-500/40 text-red-300' },
];

export default function LiveScoutRecorder({
  teamId,
  teamName = 'La Nostra Squadra',
  onSaved,
}: LiveScoutRecorderProps) {
  const queryClient = useQueryClient();

  const { data: members } = useQuery<any[]>({
    queryKey: ['team', teamId, 'members'],
    queryFn: async () => (await api.get(`/teams/${teamId}/members`)).data,
    enabled: !!teamId,
  });

  const [homeName, setHomeName] = useState(teamName);
  const [awayName, setAwayName] = useState('Avversario');
  const [ourSide, setOurSide] = useState<'HOME' | 'AWAY'>('HOME');

  const [currentSet, setCurrentSet] = useState(1);
  const [setsScore, setSetsScore] = useState<Array<{ h: number; a: number }>>([
    { h: 0, a: 0 },
  ]);
  const [homeRot, setHomeRot] = useState(1);
  const [awayRot, setAwayRot] = useState(1);

  const [activeSide, setActiveSide] = useState<'HOME' | 'AWAY'>('HOME');
  const [selectedPlayer, setSelectedPlayer] = useState<number>(1);
  const [selectedSkill, setSelectedSkill] = useState<SkillCode>('A');
  const [selectedZone, setSelectedZone] = useState<string>('');
  const [actions, setActions] = useState<LiveAction[]>([]);
  const [startTimeMs] = useState<number>(() => Date.now());
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const currentScore = setsScore[currentSet - 1] || { h: 0, a: 0 };

  const ourPlayers = (members || [])
    .filter((m) => m.isPlayer)
    .map((m, i) => ({
      number: m.shirtNumber || i + 1,
      name: [m.user?.name, m.user?.lastName].filter(Boolean).join(' ') || `#${i + 1}`,
    }));

  const oppPlayers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({
    number: n,
    name: `Avv #${n}`,
  }));

  const activeRoster =
    activeSide === ourSide && ourPlayers.length > 0 ? ourPlayers : oppPlayers;

  const updateCurrentSetScore = (side: 'HOME' | 'AWAY', delta: number) => {
    setSetsScore((prev) =>
      prev.map((s, idx) =>
        idx === currentSet - 1
          ? {
              h: side === 'HOME' ? Math.max(0, s.h + delta) : s.h,
              a: side === 'AWAY' ? Math.max(0, s.a + delta) : s.a,
            }
          : s
      )
    );
  };

  const recordAction = (grade: GradeCode) => {
    const elapsedSec = Math.max(1, Math.round((Date.now() - startTimeMs) / 1000));
    let nextH = currentScore.h;
    let nextA = currentScore.a;

    // Auto-increment score on direct point (# on S, A, B) or direct error (=)
    if (grade === '#' && (selectedSkill === 'S' || selectedSkill === 'A' || selectedSkill === 'B')) {
      if (activeSide === 'HOME') nextH += 1;
      else nextA += 1;
      updateCurrentSetScore(activeSide, 1);
    } else if (grade === '=') {
      const pointTo = activeSide === 'HOME' ? 'AWAY' : 'HOME';
      if (pointTo === 'HOME') nextH += 1;
      else nextA += 1;
      updateCurrentSetScore(pointTo, 1);
    }

    const act: LiveAction = {
      id: Date.now() + Math.random(),
      set: currentSet,
      homeScore: nextH,
      awayScore: nextA,
      side: activeSide,
      playerNumber: selectedPlayer,
      skill: selectedSkill,
      grade,
      zone: selectedZone || undefined,
      homeRot,
      awayRot,
      timestampSec: elapsedSec,
    };

    setActions((prev) => [act, ...prev]);
  };

  const undoLast = () => {
    setActions((prev) => prev.slice(1));
  };

  const startNextSet = () => {
    if (currentSet >= 5) return;
    const next = currentSet + 1;
    setCurrentSet(next);
    setSetsScore((prev) => (prev[next - 1] ? prev : [...prev, { h: 0, a: 0 }]));
  };

  const buildDvwString = (): string => {
    const today = new Date();
    const dateStr = `${String(today.getDate()).padStart(2, '0')}/${String(
      today.getMonth() + 1
    ).padStart(2, '0')}/${today.getFullYear()}`;

    let homeSetsWon = 0;
    let awaySetsWon = 0;
    for (const s of setsScore) {
      if (s.h > s.a) homeSetsWon += 1;
      else if (s.a > s.h) awaySetsWon += 1;
    }

    const lines: string[] = [];
    lines.push('[3MATCH]');
    lines.push(`${dateStr};20:00:00;VolleyStack;Live`);
    lines.push('[3TEAMS]');
    lines.push(`HOM;${homeName};${homeSetsWon}`);
    lines.push(`AWY;${awayName};${awaySetsWon}`);
    lines.push('[3SET]');
    setsScore.forEach((s) => {
      lines.push(`True;${s.h}-${s.a};`);
    });

    lines.push('[3PLAYERS-H]');
    (ourSide === 'HOME' && ourPlayers.length > 0 ? ourPlayers : oppPlayers).forEach((p) => {
      const parts = p.name.split(' ');
      const first = parts[0] || '';
      const last = parts.slice(1).join(' ') || parts[0] || '';
      lines.push(`0;${String(p.number).padStart(2, '0')};${p.number};;;;;;;${last};${first};`);
    });

    lines.push('[3PLAYERS-V]');
    (ourSide === 'AWAY' && ourPlayers.length > 0 ? ourPlayers : oppPlayers).forEach((p) => {
      const parts = p.name.split(' ');
      const first = parts[0] || '';
      const last = parts.slice(1).join(' ') || parts[0] || '';
      lines.push(`1;${String(p.number).padStart(2, '0')};${p.number};;;;;;;${last};${first};`);
    });

    lines.push('[3SCOUT]');
    const chronological = [...actions].reverse();
    let lastSet = 0;
    let lastHomeRot = 0;
    let lastAwayRot = 0;

    for (const a of chronological) {
      if (a.set !== lastSet) {
        lines.push(`**${a.set}set`);
        lastSet = a.set;
        lastHomeRot = 0;
        lastAwayRot = 0;
      }
      if (a.homeRot !== lastHomeRot) {
        lines.push(`*z${a.homeRot}`);
        lastHomeRot = a.homeRot;
      }
      if (a.awayRot !== lastAwayRot) {
        lines.push(`az${a.awayRot}`);
        lastAwayRot = a.awayRot;
      }

      const prefix = a.side === 'HOME' ? '*' : 'a';
      const num = String(a.playerNumber).padStart(2, '0');
      const zonePart = a.zone ? `~~${a.zone}${a.zone}` : '';
      lines.push(`${prefix}${num}${a.skill}H${a.grade}${zonePart};;;;;;;;${a.timestampSec}`);
    }

    return lines.join('\n');
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const dvwContent = buildDvwString();
      return (
        await api.post(`/teams/${teamId}/scouts/import-dvw`, {
          title: `${homeName} vs ${awayName}`,
          ourSide,
          dvwContent,
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['scouts', teamId] });
      setStatusMsg({ type: 'ok', text: `Scout salvato in archivio (${actions.length} azioni)!` });
      if (onSaved) onSaved(created.id);
    },
    onError: (err: any) => {
      setStatusMsg({
        type: 'err',
        text: err.response?.data?.error || 'Errore durante il salvataggio.',
      });
    },
  });

  const downloadDvw = () => {
    const content = buildDvwString();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${homeName}_vs_${awayName}.dvw`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-surface/80 border border-border rounded-3xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-text-primary flex items-center gap-2">
            <Play className="w-5 h-5 text-[#38BDF8]" />
            Live Scout Recorder (Stile DataVolley / VolleyCode)
          </h2>
          <p className="text-xs text-text-secondary">
            Rileva azioni in tempo reale da tablet o PC, salva nello storico o esporta il file <code>.dvw</code>.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={downloadDvw}
            disabled={actions.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-text-primary disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Scarica .dvw
          </button>
          <button
            onClick={() => saveMutation.mutate()}
            disabled={actions.length === 0 || saveMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-xs font-black disabled:opacity-40 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saveMutation.isPending ? 'Salvataggio...' : 'Salva in Archivio'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-red-500/15 text-red-300 border border-red-500/30'
          }`}
        >
          {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Teams & Scoreboard */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-black/25 p-4 rounded-2xl border border-border">
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-[#38BDF8] uppercase">Squadra Casa</label>
          <input
            value={homeName}
            onChange={(e) => setHomeName(e.target.value)}
            className="w-full px-3 py-1.5 bg-black/30 border border-border rounded-lg text-sm font-bold"
          />
          <div className="flex items-center gap-2 pt-1">
            <span className="text-xs text-text-tertiary">Rotazione:</span>
            <select
              value={homeRot}
              onChange={(e) => setHomeRot(Number(e.target.value))}
              className="px-2 py-1 bg-black/40 border border-border rounded-lg text-xs font-bold text-[#38BDF8]"
            >
              {[1, 2, 3, 4, 5, 6].map((r) => (
                <option key={r} value={r}>P{r}</option>
              ))}
            </select>
            <button
              onClick={() => updateCurrentSetScore('HOME', 1)}
              className="ml-auto px-2.5 py-1 rounded-lg bg-[#38BDF8]/20 text-[#38BDF8] text-xs font-black cursor-pointer"
            >
              +1 Pt
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center text-center space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase text-text-tertiary">Set {currentSet}</span>
            {currentSet < 5 && (
              <button
                onClick={startNextSet}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-[11px] font-bold hover:bg-white/15 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Prossimo Set
              </button>
            )}
          </div>
          <div className="text-3xl font-black text-white tracking-wider">
            {currentScore.h} <span className="text-text-tertiary">-</span> {currentScore.a}
          </div>
          <select
            value={ourSide}
            onChange={(e) => setOurSide(e.target.value as 'HOME' | 'AWAY')}
            className="px-2.5 py-1 bg-black/40 border border-border rounded-lg text-[11px]"
          >
            <option value="HOME">Noi siamo Casa</option>
            <option value="AWAY">Noi siamo Ospite</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-amber-400 uppercase">Squadra Ospite</label>
          <input
            value={awayName}
            onChange={(e) => setAwayName(e.target.value)}
            className="w-full px-3 py-1.5 bg-black/30 border border-border rounded-lg text-sm font-bold"
          />
          <div className="flex items-center gap-2 pt-1">
            <span className="text-xs text-text-tertiary">Rotazione:</span>
            <select
              value={awayRot}
              onChange={(e) => setAwayRot(Number(e.target.value))}
              className="px-2 py-1 bg-black/40 border border-border rounded-lg text-xs font-bold text-amber-400"
            >
              {[1, 2, 3, 4, 5, 6].map((r) => (
                <option key={r} value={r}>P{r}</option>
              ))}
            </select>
            <button
              onClick={() => updateCurrentSetScore('AWAY', 1)}
              className="ml-auto px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-400 text-xs font-black cursor-pointer"
            >
              +1 Pt
            </button>
          </div>
        </div>
      </div>

      {/* Quick-Tap Scout Pad */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-4">
          {/* Team & Player */}
          <div className="space-y-2">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveSide('HOME')}
                className={`flex-1 py-2 rounded-xl text-xs font-black cursor-pointer ${
                  activeSide === 'HOME'
                    ? 'bg-[#38BDF8] text-[#070B12]'
                    : 'bg-black/25 text-text-secondary border border-border'
                }`}
              >
                {homeName}
              </button>
              <button
                onClick={() => setActiveSide('AWAY')}
                className={`flex-1 py-2 rounded-xl text-xs font-black cursor-pointer ${
                  activeSide === 'AWAY'
                    ? 'bg-amber-400 text-[#070B12]'
                    : 'bg-black/25 text-text-secondary border border-border'
                }`}
              >
                {awayName}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {activeRoster.map((p) => (
                <button
                  key={p.number}
                  onClick={() => setSelectedPlayer(p.number)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                    selectedPlayer === p.number
                      ? 'bg-[#38BDF8] text-[#070B12]'
                      : 'bg-black/25 border border-border text-text-secondary hover:text-text-primary'
                  }`}
                >
                  #{p.number} {p.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Skill & Zone */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {SKILLS.map((sk) => (
              <button
                key={sk.code}
                onClick={() => setSelectedSkill(sk.code)}
                className={`py-2 px-2 rounded-xl text-xs font-bold cursor-pointer ${
                  selectedSkill === sk.code
                    ? 'bg-[#38BDF8]/25 border border-[#38BDF8] text-[#38BDF8]'
                    : 'bg-black/25 border border-border text-text-secondary'
                }`}
              >
                {sk.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-text-tertiary">Zona Target:</span>
            {['', '1', '2', '3', '4', '5', '6'].map((z) => (
              <button
                key={z || 'none'}
                onClick={() => setSelectedZone(z)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  selectedZone === z
                    ? 'bg-[#38BDF8] text-[#070B12]'
                    : 'bg-black/25 border border-border text-text-secondary'
                }`}
              >
                {z ? `Z${z}` : 'Nessuna'}
              </button>
            ))}
          </div>

          {/* Grade Triggers (1 tap records the action!) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {GRADES.map((g) => (
              <button
                key={g.code}
                onClick={() => recordAction(g.code)}
                className={`py-3 px-3 rounded-xl border text-xs font-black cursor-pointer hover:scale-[1.02] active:scale-[0.98] transition-all ${g.color}`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Action Feed */}
        <div className="lg:col-span-4 bg-black/25 border border-border rounded-2xl p-3 flex flex-col">
          <div className="flex items-center justify-between pb-2 border-b border-border">
            <span className="text-xs font-bold text-text-secondary">
              Azioni ({actions.length})
            </span>
            <button
              onClick={undoLast}
              disabled={actions.length === 0}
              className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Annulla
            </button>
          </div>
          <div className="flex-1 max-h-64 overflow-y-auto divide-y divide-border/40 mt-2">
            {actions.length === 0 ? (
              <p className="text-xs text-text-tertiary text-center py-8">
                Tocca una valutazione per registrare la prima azione.
              </p>
            ) : (
              actions.map((a) => (
                <div key={a.id} className="py-1.5 text-xs flex items-center justify-between">
                  <span>
                    <strong className={a.side === 'HOME' ? 'text-[#38BDF8]' : 'text-amber-400'}>
                      #{a.playerNumber}
                    </strong>{' '}
                    {a.skill}({a.grade}) {a.zone ? `Z${a.zone}` : ''}
                  </span>
                  <span className="text-[11px] font-mono text-text-tertiary">
                    S{a.set} {a.homeScore}-{a.awayScore}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
