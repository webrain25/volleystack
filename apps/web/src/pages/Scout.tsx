import { useState, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import CourtZoneHeatmap from '../components/CourtZoneHeatmap';
import LiveScoutRecorder from '../components/LiveScoutRecorder';
import {
  Activity,
  Upload,
  Sparkles,
  Video,
  Swords,
  Trash2,
  Play,
  FileCode2,
  BarChart3,
  Users,
  X,
  AlertCircle,
  CheckCircle2,
  Film,
  Link as LinkIcon,
} from 'lucide-react';

interface ScoutSummary {
  id: string;
  title: string;
  matchDate?: string | null;
  homeTeam: string;
  awayTeam: string;
  ourSide: 'HOME' | 'AWAY' | 'OPPONENT_ONLY';
  finalScore?: string | null;
  setsSummary?: Array<{ set: number; homePoints: number; awayPoints: number }>;
  videoUrl?: string | null;
  videoOffsetSec: number;
  aiAnalysis?: string | null;
  createdAt: string;
}

function getYoutubeEmbedUrl(url?: string | null, startSeconds = 0): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (!match) return null;
  const startParam = startSeconds > 0 ? `&start=${Math.max(0, Math.floor(startSeconds))}` : '';
  return `https://www.youtube.com/embed/${match[1]}?autoplay=1${startParam}`;
}

export default function Scout() {
  const { user } = useAuthStore();
  const teamId = user?.memberships?.[0]?.teamId;
  const queryClient = useQueryClient();

  const [mainTab, setMainTab] = useState<'ARCHIVE' | 'LIVE_SCOUT' | 'COMPARE_AI' | 'VIDEO_AI'>('ARCHIVE');
  const [selectedScoutId, setSelectedScoutId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'OVERVIEW' | 'PLAYERS' | 'AI' | 'VIDEO_SYNC'>('OVERVIEW');
  const [activeSideView, setActiveSideView] = useState<'HOME' | 'AWAY'>('HOME');

  // Upload .dvw modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importTitle, setImportTitle] = useState('');
  const [importOurSide, setImportOurSide] = useState<'HOME' | 'AWAY' | 'OPPONENT_ONLY'>('HOME');
  const [importVideoUrl, setImportVideoUrl] = useState('');
  const [dvwContent, setDvwContent] = useState('');
  const [dvwFileName, setDvwFileName] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Action timeline filters & Video Sync state
  const [filterSet, setFilterSet] = useState<string>('ALL');
  const [filterSkill, setFilterSkill] = useState<string>('ALL');
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterSide, setFilterSide] = useState<string>('ALL');
  const [localVideoBlobUrl, setLocalVideoBlobUrl] = useState<string | null>(null);
  const [videoUrlInput, setVideoUrlInput] = useState<string>('');
  const [offsetInput, setOffsetInput] = useState<number>(0);
  const [ytSeekSeconds, setYtSeekSeconds] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Comparative AI state
  const [ourScoutIds, setOurScoutIds] = useState<string[]>([]);
  const [oppScoutSelections, setOppScoutSelections] = useState<Record<string, 'HOME' | 'AWAY'>>({});
  const [opponentNameInput, setOpponentNameInput] = useState('');
  const [compareReport, setCompareReport] = useState<string | null>(null);

  // Video Clip AI state
  const [clipFile, setClipFile] = useState<File | null>(null);
  const [clipFocusNote, setClipFocusNote] = useState('');
  const [clipAnalysis, setClipAnalysis] = useState<string | null>(null);

  const { data: listData, isLoading: listLoading } = useQuery<{
    canManage: boolean;
    scouts: ScoutSummary[];
  }>({
    queryKey: ['scouts', teamId],
    queryFn: async () => (await api.get(`/teams/${teamId}/scouts`)).data,
    enabled: !!teamId,
  });

  const activeId = selectedScoutId || listData?.scouts?.[0]?.id || null;

  const { data: scoutDetail, isLoading: detailLoading } = useQuery<any>({
    queryKey: ['scout-detail', teamId, activeId],
    queryFn: async () => (await api.get(`/teams/${teamId}/scouts/${activeId}`)).data,
    enabled: !!teamId && !!activeId,
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post(`/teams/${teamId}/scouts/import-dvw`, {
          title: importTitle || undefined,
          ourSide: importOurSide,
          dvwContent,
          videoUrl: importVideoUrl || null,
        })
      ).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['scouts', teamId] });
      setSelectedScoutId(created.id);
      setShowImportModal(false);
      setDvwContent('');
      setDvwFileName('');
      setImportTitle('');
      setImportVideoUrl('');
      setFeedback({ type: 'success', msg: `Scout "${created.title}" importato con successo!` });
    },
    onError: (err: any) => {
      setFeedback({
        type: 'error',
        msg: err.response?.data?.error || 'Errore durante l’importazione del file .dvw.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/teams/${teamId}/scouts/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scouts', teamId] });
      setSelectedScoutId(null);
      setFeedback({ type: 'success', msg: 'Scout eliminato.' });
    },
  });

  const analyzeSingleMutation = useMutation({
    mutationFn: async (id: string) =>
      (await api.post(`/teams/${teamId}/scouts/${id}/analyze`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scout-detail', teamId, activeId] });
      setDetailTab('AI');
    },
    onError: (err: any) => {
      setFeedback({
        type: 'error',
        msg: err.response?.data?.error || 'Impossibile generare l’analisi AI.',
      });
    },
  });

  const saveVideoSyncMutation = useMutation({
    mutationFn: async () =>
      (
        await api.patch(`/teams/${teamId}/scouts/${activeId}`, {
          videoUrl: videoUrlInput || null,
          videoOffsetSec: Number(offsetInput) || 0,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scout-detail', teamId, activeId] });
      setFeedback({ type: 'success', msg: 'Impostazioni video salvate.' });
    },
  });

  const compareAiMutation = useMutation({
    mutationFn: async () => {
      const opponentScouts = Object.entries(oppScoutSelections).map(([id, opponentSide]) => ({
        id,
        opponentSide,
      }));
      return (
        await api.post(`/teams/${teamId}/scouts/compare-ai`, {
          ourScoutIds,
          opponentScouts,
          opponentName: opponentNameInput || undefined,
        })
      ).data;
    },
    onSuccess: (res) => {
      setCompareReport(res.report);
    },
    onError: (err: any) => {
      setFeedback({
        type: 'error',
        msg: err.response?.data?.error || 'Errore durante il confronto AI.',
      });
    },
  });

  const videoClipMutation = useMutation({
    mutationFn: async () => {
      if (!clipFile) throw new Error('Seleziona una clip video.');
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(clipFile);
      });
      return (
        await api.post(`/teams/${teamId}/scouts/analyze-video-clip`, {
          base64Data,
          mimeType: clipFile.type || 'video/mp4',
          focusNote: clipFocusNote || undefined,
        })
      ).data;
    },
    onSuccess: (res) => {
      setClipAnalysis(res.analysis);
    },
    onError: (err: any) => {
      setFeedback({
        type: 'error',
        msg: err.response?.data?.error || 'Errore durante l’analisi della clip video.',
      });
    },
  });

  const handleDvwFileSelect = (file?: File) => {
    if (!file) return;
    setDvwFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setDvwContent(String(reader.result || ''));
    };
    reader.readAsText(file, 'ISO-8859-1');
  };

  const handleSeekToAction = (videoSeconds?: number | null) => {
    const targetSec = Math.max(0, (videoSeconds || 0) + (scoutDetail?.videoOffsetSec ?? offsetInput ?? 0));
    if (videoRef.current) {
      videoRef.current.currentTime = targetSec;
      videoRef.current.play().catch(() => {});
    }
    setYtSeekSeconds(targetSec);
  };

  const filteredActions = useMemo(() => {
    const list: any[] = scoutDetail?.actions || [];
    return list
      .filter((a) => {
        if (filterSet !== 'ALL' && String(a.set) !== filterSet) return false;
        if (filterSkill !== 'ALL' && a.skill !== filterSkill) return false;
        if (filterGrade !== 'ALL' && a.grade !== filterGrade) return false;
        if (filterSide !== 'ALL' && a.side !== filterSide) return false;
        return true;
      })
      .slice(0, 200);
  }, [scoutDetail?.actions, filterSet, filterSkill, filterGrade, filterSide]);

  if (!teamId) {
    return (
      <div className="p-8 text-center text-text-secondary">
        Unisciti prima a una squadra per accedere all’area Scoutman.
      </div>
    );
  }

  const homeStats = scoutDetail?.parsedStats?.home;
  const awayStats = scoutDetail?.parsedStats?.away;
  const activePlayerStats = activeSideView === 'HOME' ? homeStats : awayStats;

  const effectiveVideoUrl = localVideoBlobUrl || videoUrlInput || scoutDetail?.videoUrl;
  const ytEmbed = getYoutubeEmbedUrl(effectiveVideoUrl, ytSeekSeconds);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-text-primary flex items-center gap-2.5">
            <Activity className="w-7 h-7 text-[#38BDF8]" />
            Scoutman & Match Analysis
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Importa file DataVolley (<code className="text-[#38BDF8]">.dvw</code>), analizza rotazioni, confronta avversari con l’AI e sincronizza i video.
          </p>
        </div>

        <button
          onClick={() => setShowImportModal(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] font-black text-sm shadow-lg shadow-[#38BDF8]/20 transition-all cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          Importa File .dvw
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
          <button onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Module Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          onClick={() => setMainTab('ARCHIVE')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mainTab === 'ARCHIVE'
              ? 'bg-[#38BDF8] text-[#070B12]'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
          }`}
        >
          <FileCode2 className="w-4 h-4" />
          Scout .dvw & Video Sync
        </button>
        <button
          onClick={() => setMainTab('LIVE_SCOUT')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mainTab === 'LIVE_SCOUT'
              ? 'bg-[#38BDF8] text-[#070B12]'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
          }`}
        >
          <Play className="w-4 h-4" />
          Live Scout Recorder
        </button>
        <button
          onClick={() => setMainTab('COMPARE_AI')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mainTab === 'COMPARE_AI'
              ? 'bg-[#38BDF8] text-[#070B12]'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
          }`}
        >
          <Swords className="w-4 h-4" />
          Piano Gara AI (Nostra vs Avversari)
        </button>
        <button
          onClick={() => setMainTab('VIDEO_AI')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            mainTab === 'VIDEO_AI'
              ? 'bg-[#38BDF8] text-[#070B12]'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
          }`}
        >
          <Film className="w-4 h-4" />
          AI Video Clip Analyzer
        </button>
      </div>

      {/* TAB 1: ARCHIVE & .DVW MATCH ANALYSIS */}
      {mainTab === 'ARCHIVE' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Scout List */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-tertiary">
              Partite Scoutizzate ({listData?.scouts?.length || 0})
            </h2>

            {listLoading ? (
              <div className="p-6 text-center text-xs text-text-secondary">Caricamento...</div>
            ) : !listData?.scouts?.length ? (
              <div className="p-6 bg-surface/60 border border-border rounded-2xl text-center space-y-3">
                <FileCode2 className="w-8 h-8 text-[#38BDF8] mx-auto opacity-80" />
                <p className="text-sm font-bold text-text-primary">Nessuno scout caricato</p>
                <p className="text-xs text-text-secondary">
                  Carica il tuo primo file <code>.dvw</code> (DataVolley) per vedere tabellini, rotazioni e report AI.
                </p>
              </div>
            ) : (
              listData.scouts.map((s) => {
                const isSelected = s.id === activeId;
                return (
                  <div
                    key={s.id}
                    onClick={() => {
                      setSelectedScoutId(s.id);
                      setVideoUrlInput(s.videoUrl || '');
                      setOffsetInput(s.videoOffsetSec || 0);
                      setLocalVideoBlobUrl(null);
                    }}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#0A4059]/30 border-[#38BDF8] shadow-lg shadow-[#38BDF8]/10'
                        : 'bg-surface/80 border-border hover:border-[#38BDF8]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-text-primary truncate">{s.title}</p>
                        <p className="text-xs text-text-tertiary mt-0.5">
                          {s.homeTeam} vs {s.awayTeam}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-black/30 text-[#38BDF8] text-xs font-black shrink-0">
                        {s.finalScore || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-3">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-white/5 text-text-secondary">
                        {s.ourSide === 'OPPONENT_ONLY'
                          ? 'Scout Avversario'
                          : s.ourSide === 'HOME'
                          ? 'Noi: Casa'
                          : 'Noi: Ospite'}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm('Eliminare questo scout?')) deleteMutation.mutate(s.id);
                        }}
                        className="text-text-tertiary hover:text-red-400 p-1"
                        title="Elimina scout"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Right: Scout Detail */}
          <div className="lg:col-span-8">
            {!activeId ? (
              <div className="p-12 bg-surface/50 border border-border rounded-3xl text-center text-text-secondary text-sm">
                Seleziona o importa un file <code>.dvw</code> per iniziare l’analisi.
              </div>
            ) : detailLoading || !scoutDetail ? (
              <div className="p-12 text-center text-text-secondary text-sm">
                Elaborazione statistiche scout...
              </div>
            ) : (
              <div className="space-y-5">
                {/* Scoreboard */}
                <div className="bg-surface/80 backdrop-blur-md border border-border rounded-3xl p-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold uppercase text-[#38BDF8]">
                        {scoutDetail.ourSide === 'OPPONENT_ONLY' ? 'Analisi Avversario' : 'Match Analysis'}
                      </p>
                      <h2 className="text-xl font-black text-text-primary mt-0.5">
                        {scoutDetail.homeTeam} <span className="text-text-tertiary font-normal">vs</span>{' '}
                        {scoutDetail.awayTeam}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-2xl font-black text-[#38BDF8] px-3 py-1 rounded-xl bg-[#0A4059]/30 border border-[#2A7EA2]/40">
                        {scoutDetail.finalScore}
                      </span>
                      {(scoutDetail.setsSummary || []).map((st: any) => (
                        <span
                          key={st.set}
                          className="text-xs font-bold px-2.5 py-1 rounded-lg bg-black/25 text-text-secondary"
                        >
                          S{st.set}: {st.homePoints}-{st.awayPoints}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Detail Sub-tabs */}
                  <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-border">
                    {(
                      [
                        ['OVERVIEW', 'Squadre & Rotazioni', BarChart3],
                        ['PLAYERS', 'Tabellini Giocatori', Users],
                        ['AI', 'Report Tattico AI', Sparkles],
                        ['VIDEO_SYNC', 'Azioni & Video Sync', Video],
                      ] as const
                    ).map(([key, label, Icon]) => (
                      <button
                        key={key}
                        onClick={() => setDetailTab(key)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          detailTab === key
                            ? 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40'
                            : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* OVERVIEW & ROTATIONS */}
                {detailTab === 'OVERVIEW' && homeStats && awayStats && (
                  <div className="space-y-5">
                    {/* Team Comparison Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {[homeStats, awayStats].map((t, idx) => (
                        <div
                          key={idx}
                          className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3"
                        >
                          <h3 className="font-black text-base text-text-primary flex items-center justify-between">
                            <span>{t.name}</span>
                            <span className="text-xs font-bold text-[#38BDF8]">
                              {idx === 0 ? 'CASA' : 'OSPITE'}
                            </span>
                          </h3>
                          <div className="grid grid-cols-2 gap-2.5 text-xs">
                            <div className="p-2.5 rounded-xl bg-black/20">
                              <p className="text-text-tertiary">Ricezione Pos / Perf</p>
                              <p className="text-base font-black text-text-primary mt-0.5">
                                {t.reception.posPct}% <span className="text-xs text-[#38BDF8]">/ {t.reception.perfPct}%</span>
                              </p>
                              <p className="text-[11px] text-text-tertiary">
                                {t.reception.total} ric • {t.reception.error} err
                              </p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-black/20">
                              <p className="text-text-tertiary">Attacco Kill / Eff</p>
                              <p className="text-base font-black text-text-primary mt-0.5">
                                {t.attack.killPct}% <span className="text-xs text-emerald-400">({t.attack.effPct}%)</span>
                              </p>
                              <p className="text-[11px] text-text-tertiary">
                                {t.attack.kill}/{t.attack.total} • {t.attack.error} err • {t.attack.blocked} mur
                              </p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-black/20">
                              <p className="text-text-tertiary">Battuta</p>
                              <p className="text-base font-black text-text-primary mt-0.5">
                                {t.serve.ace} Ace <span className="text-xs text-red-400">/ {t.serve.error} Err</span>
                              </p>
                              <p className="text-[11px] text-text-tertiary">su {t.serve.total} battute</p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-black/20">
                              <p className="text-text-tertiary">Muri & Difese</p>
                              <p className="text-base font-black text-text-primary mt-0.5">
                                {t.block.kill} Muri <span className="text-xs text-text-secondary">/ {t.dig.total} Dif</span>
                              </p>
                              <p className="text-[11px] text-text-tertiary">{t.block.touch} tocchi muro</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Rotations P1-P6 */}
                    <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <h3 className="font-black text-sm text-text-primary">
                          Analisi Rotazioni (P1 – P6)
                        </h3>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => setActiveSideView('HOME')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                              activeSideView === 'HOME'
                                ? 'bg-[#38BDF8] text-[#070B12]'
                                : 'bg-black/20 text-text-secondary'
                            }`}
                          >
                            {homeStats.name}
                          </button>
                          <button
                            onClick={() => setActiveSideView('AWAY')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                              activeSideView === 'AWAY'
                                ? 'bg-[#38BDF8] text-[#070B12]'
                                : 'bg-black/20 text-text-secondary'
                            }`}
                          >
                            {awayStats.name}
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="text-text-tertiary border-b border-border">
                            <tr>
                              <th className="py-2 px-2">Rotazione</th>
                              <th className="py-2 px-2">Fatti</th>
                              <th className="py-2 px-2">Subiti</th>
                              <th className="py-2 px-2">Diff</th>
                              <th className="py-2 px-2">Ric Pos%</th>
                              <th className="py-2 px-2">Att Eff%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {(activePlayerStats?.rotations || []).map((r: any) => {
                              const diff = r.pointsFor - r.pointsAgainst;
                              return (
                                <tr key={r.rotation}>
                                  <td className="py-2 px-2 font-black text-[#38BDF8]">P{r.rotation}</td>
                                  <td className="py-2 px-2 font-bold">{r.pointsFor}</td>
                                  <td className="py-2 px-2">{r.pointsAgainst}</td>
                                  <td
                                    className={`py-2 px-2 font-bold ${
                                      diff > 0
                                        ? 'text-emerald-400'
                                        : diff < 0
                                        ? 'text-red-400'
                                        : 'text-text-secondary'
                                    }`}
                                  >
                                    {diff > 0 ? `+${diff}` : diff}
                                  </td>
                                  <td className="py-2 px-2">{r.recPosPct}% ({r.recTotal})</td>
                                  <td className="py-2 px-2">{r.attEffPct}% ({r.attTotal})</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Court Heatmaps (Serve & Attack Zones) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CourtZoneHeatmap
                        title={`Zone Battuta (${activePlayerStats?.name || ''})`}
                        zones={activePlayerStats?.serveZones || {}}
                        accentColor="cyan"
                      />
                      <CourtZoneHeatmap
                        title={`Zone Target Attacco (${activePlayerStats?.name || ''})`}
                        zones={activePlayerStats?.attackTargetZones || {}}
                        accentColor="amber"
                      />
                    </div>
                  </div>
                )}

                {/* PLAYERS BOX SCORE */}
                {detailTab === 'PLAYERS' && homeStats && awayStats && (
                  <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h3 className="font-black text-sm text-text-primary">Tabellino Giocatori</h3>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => setActiveSideView('HOME')}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            activeSideView === 'HOME'
                              ? 'bg-[#38BDF8] text-[#070B12]'
                              : 'bg-black/20 text-text-secondary'
                          }`}
                        >
                          {homeStats.name}
                        </button>
                        <button
                          onClick={() => setActiveSideView('AWAY')}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            activeSideView === 'AWAY'
                              ? 'bg-[#38BDF8] text-[#070B12]'
                              : 'bg-black/20 text-text-secondary'
                          }`}
                        >
                          {awayStats.name}
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-text-tertiary border-b border-border">
                          <tr>
                            <th className="py-2 px-2">#</th>
                            <th className="py-2 px-2">Giocatore</th>
                            <th className="py-2 px-2">Pt</th>
                            <th className="py-2 px-2">Batt (Ace/Err)</th>
                            <th className="py-2 px-2">Ric (Pos%/Perf%)</th>
                            <th className="py-2 px-2">Att (K/Tot • Eff%)</th>
                            <th className="py-2 px-2">Muri</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {(activePlayerStats?.players || []).map((p: any) => (
                            <tr key={p.number} className="hover:bg-white/5">
                              <td className="py-2 px-2 font-black text-[#38BDF8]">{p.number}</td>
                              <td className="py-2 px-2 font-bold text-text-primary">{p.name}</td>
                              <td className="py-2 px-2 font-black">{p.points}</td>
                              <td className="py-2 px-2">
                                {p.serve.total} ({p.serve.ace}/{p.serve.error})
                              </td>
                              <td className="py-2 px-2">
                                {p.reception.total > 0
                                  ? `${p.reception.total} (${p.reception.posPct}% / ${p.reception.perfPct}%)`
                                  : '—'}
                              </td>
                              <td className="py-2 px-2">
                                {p.attack.total > 0
                                  ? `${p.attack.kill}/${p.attack.total} (${p.attack.effPct}%)`
                                  : '—'}
                              </td>
                              <td className="py-2 px-2">{p.block.kill}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* AI REPORT */}
                {detailTab === 'AI' && (
                  <div className="bg-surface/80 border border-border rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                      <div>
                        <h3 className="font-black text-base text-text-primary flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-[#38BDF8]" />
                          Report Tattico Gemini AI
                        </h3>
                        <p className="text-xs text-text-secondary">
                          Analisi automatica di rotazioni, punti deboli e suggerimenti tecnici.
                        </p>
                      </div>
                      <button
                        onClick={() => analyzeSingleMutation.mutate(scoutDetail.id)}
                        disabled={analyzeSingleMutation.isPending}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-xs font-black cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {analyzeSingleMutation.isPending
                          ? 'Analisi in corso...'
                          : scoutDetail.aiAnalysis
                          ? 'Rigenera Analisi AI'
                          : 'Genera Analisi AI'}
                      </button>
                    </div>

                    {scoutDetail.aiAnalysis ? (
                      <div className="p-4 rounded-2xl bg-black/25 border border-white/10 text-sm text-text-primary whitespace-pre-wrap leading-relaxed">
                        {scoutDetail.aiAnalysis}
                      </div>
                    ) : (
                      <div className="p-8 text-center text-xs text-text-secondary">
                        Premi «Genera Analisi AI» per far leggere questo scout a Gemini.
                      </div>
                    )}
                  </div>
                )}

                {/* VIDEO SYNC & ACTIONS */}
                {detailTab === 'VIDEO_SYNC' && (
                  <div className="space-y-4">
                    {/* Video Config & Player */}
                    <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1 relative">
                          <LinkIcon className="w-4 h-4 text-text-tertiary absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={videoUrlInput}
                            onChange={(e) => setVideoUrlInput(e.target.value)}
                            placeholder="Link YouTube o URL MP4 diretto..."
                            className="w-full pl-9 pr-3 py-2 bg-black/25 border border-border rounded-xl text-xs text-text-primary"
                          />
                        </div>
                        <input
                          type="number"
                          value={offsetInput}
                          onChange={(e) => setOffsetInput(Number(e.target.value))}
                          className="w-24 px-3 py-2 bg-black/25 border border-border rounded-xl text-xs text-text-primary"
                          title="Offset secondi"
                          placeholder="Offset (s)"
                        />
                        <button
                          onClick={() => saveVideoSyncMutation.mutate()}
                          className="px-3 py-2 rounded-xl bg-[#0A4059]/50 border border-[#2A7EA2]/40 text-[#38BDF8] text-xs font-bold cursor-pointer"
                        >
                          Salva Sync
                        </button>
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-text-primary cursor-pointer">
                          <Video className="w-3.5 h-3.5" />
                          Video Locale PC
                          <input
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) setLocalVideoBlobUrl(URL.createObjectURL(f));
                            }}
                          />
                        </label>
                      </div>

                      {effectiveVideoUrl ? (
                        ytEmbed ? (
                          <iframe
                            src={ytEmbed}
                            className="w-full aspect-video rounded-xl border border-border"
                            allow="autoplay; encrypted-media"
                            allowFullScreen
                          />
                        ) : (
                          <video
                            ref={videoRef}
                            src={effectiveVideoUrl}
                            controls
                            className="w-full aspect-video rounded-xl bg-black border border-border"
                          />
                        )
                      ) : (
                        <div className="p-6 text-center text-xs text-text-tertiary border border-dashed border-border rounded-xl">
                          Incolla un link YouTube/MP4 o carica un file video dal PC per saltare al momento esatto di ogni azione.
                        </div>
                      )}
                    </div>

                    {/* Action Filters */}
                    <div className="bg-surface/80 border border-border rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={filterSet}
                          onChange={(e) => setFilterSet(e.target.value)}
                          className="px-2.5 py-1.5 bg-black/30 border border-border rounded-lg text-xs"
                        >
                          <option value="ALL">Tutti i Set</option>
                          {[1, 2, 3, 4, 5].map((s) => (
                            <option key={s} value={String(s)}>
                              Set {s}
                            </option>
                          ))}
                        </select>
                        <select
                          value={filterSide}
                          onChange={(e) => setFilterSide(e.target.value)}
                          className="px-2.5 py-1.5 bg-black/30 border border-border rounded-lg text-xs"
                        >
                          <option value="ALL">Entrambe le squadre</option>
                          <option value="HOME">{scoutDetail.homeTeam}</option>
                          <option value="AWAY">{scoutDetail.awayTeam}</option>
                        </select>
                        <select
                          value={filterSkill}
                          onChange={(e) => setFilterSkill(e.target.value)}
                          className="px-2.5 py-1.5 bg-black/30 border border-border rounded-lg text-xs"
                        >
                          <option value="ALL">Tutti i fondamentali</option>
                          <option value="S">Battuta (S)</option>
                          <option value="R">Ricezione (R)</option>
                          <option value="E">Alzata (E)</option>
                          <option value="A">Attacco (A)</option>
                          <option value="B">Muro (B)</option>
                          <option value="D">Difesa (D)</option>
                        </select>
                        <select
                          value={filterGrade}
                          onChange={(e) => setFilterGrade(e.target.value)}
                          className="px-2.5 py-1.5 bg-black/30 border border-border rounded-lg text-xs"
                        >
                          <option value="ALL">Tutte le valutazioni</option>
                          <option value="#"># (Punto / Perfetta)</option>
                          <option value="+">+ (Positiva)</option>
                          <option value="-">- (Negativa)</option>
                          <option value="/">/ (Murato / Slash)</option>
                          <option value="=">= (Errore)</option>
                        </select>
                      </div>

                      <div className="max-h-80 overflow-y-auto divide-y divide-border/50">
                        {filteredActions.map((a: any) => (
                          <div
                            key={a.idx}
                            onClick={() => handleSeekToAction(a.videoSeconds)}
                            className="py-2 px-2 flex items-center justify-between text-xs hover:bg-white/5 cursor-pointer rounded-lg"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="text-text-tertiary font-mono">
                                S{a.set} {a.homeScore}-{a.awayScore}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold ${
                                  a.side === 'HOME'
                                    ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                                    : 'bg-amber-500/15 text-amber-400'
                                }`}
                              >
                                #{a.playerNumber}
                              </span>
                              <span className="font-bold text-text-primary">{a.playerName}</span>
                              <span className="text-text-secondary">
                                {a.skill} ({a.grade}) • P{a.rotation}
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[#38BDF8] font-mono">
                              <Play className="w-3 h-3" />
                              {a.videoSeconds ? `${a.videoSeconds}s` : 'Vai'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: LIVE SCOUT RECORDER */}
      {mainTab === 'LIVE_SCOUT' && (
        <LiveScoutRecorder
          teamId={teamId}
          teamName={user?.memberships?.[0]?.team?.name || 'La Nostra Squadra'}
          onSaved={(id) => {
            setSelectedScoutId(id);
            setMainTab('ARCHIVE');
          }}
        />
      )}

      {/* TAB 2: COMPARATIVE AI GAME PLAN */}
      {mainTab === 'COMPARE_AI' && (
        <div className="bg-surface/80 border border-border rounded-3xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-black text-text-primary flex items-center gap-2">
              <Swords className="w-5 h-5 text-[#38BDF8]" />
              Piano Gara AI — Nostra Squadra vs Avversario
            </h2>
            <p className="text-xs text-text-secondary mt-1">
              Seleziona uno o più scout della tua squadra e uno o più scout dell’avversario per individuare lacune reciproche e strategia di gara.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase text-[#38BDF8]">1. Scout Nostra Squadra</p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(listData?.scouts || []).map((s) => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-black/20 border border-border cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={ourScoutIds.includes(s.id)}
                      onChange={(e) => {
                        setOurScoutIds((prev) =>
                          e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                        );
                      }}
                    />
                    <div className="text-xs">
                      <p className="font-bold text-text-primary">{s.title}</p>
                      <p className="text-text-tertiary">
                        {s.homeTeam} vs {s.awayTeam} ({s.finalScore})
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase text-amber-400">2. Scout Avversario</p>
              <input
                type="text"
                value={opponentNameInput}
                onChange={(e) => setOpponentNameInput(e.target.value)}
                placeholder="Nome squadra avversaria (opzionale)..."
                className="w-full px-3 py-2 bg-black/25 border border-border rounded-xl text-xs mb-2"
              />
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(listData?.scouts || []).map((s) => {
                  const checked = !!oppScoutSelections[s.id];
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-black/20 border border-border"
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setOppScoutSelections((prev) => {
                              const next = { ...prev };
                              if (e.target.checked) next[s.id] = 'AWAY';
                              else delete next[s.id];
                              return next;
                            });
                          }}
                        />
                        <div>
                          <p className="font-bold text-text-primary">{s.title}</p>
                          <p className="text-text-tertiary">
                            {s.homeTeam} vs {s.awayTeam}
                          </p>
                        </div>
                      </label>

                      {checked && (
                        <select
                          value={oppScoutSelections[s.id]}
                          onChange={(e) =>
                            setOppScoutSelections((prev) => ({
                              ...prev,
                              [s.id]: e.target.value as 'HOME' | 'AWAY',
                            }))
                          }
                          className="px-2 py-1 bg-black/40 border border-border rounded-lg text-[11px]"
                        >
                          <option value="HOME">Avv = {s.homeTeam}</option>
                          <option value="AWAY">Avv = {s.awayTeam}</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            onClick={() => compareAiMutation.mutate()}
            disabled={
              compareAiMutation.isPending ||
              ourScoutIds.length === 0 ||
              Object.keys(oppScoutSelections).length === 0
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-sm font-black cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {compareAiMutation.isPending ? 'Elaborazione Piano Gara...' : 'Genera Piano Gara AI'}
          </button>

          {compareReport && (
            <div className="p-5 rounded-2xl bg-black/30 border border-white/10 text-sm text-text-primary whitespace-pre-wrap leading-relaxed">
              {compareReport}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AI VIDEO CLIP ANALYZER */}
      {mainTab === 'VIDEO_AI' && (
        <div className="bg-surface/80 border border-border rounded-3xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-black text-text-primary flex items-center gap-2">
              <Film className="w-5 h-5 text-[#38BDF8]" />
              AI Video Clip Analyzer (Gemini Multimodal)
            </h2>
            <p className="text-xs text-text-secondary mt-1">
              Carica una breve clip di gioco (15–60 sec, max 18 MB): l’AI riconosce battuta, ricezione, scelta d’alzata, attacco, muro/difesa e suggerisce correzioni tecniche.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="p-6 border-2 border-dashed border-border hover:border-[#38BDF8] rounded-2xl flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-7 h-7 text-[#38BDF8]" />
              <span className="text-xs font-bold text-text-primary">
                {clipFile ? clipFile.name : 'Scegli una clip MP4 / MOV / WebM'}
              </span>
              <span className="text-[11px] text-text-tertiary">Consigliato: 10–60 secondi (max 18 MB)</span>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size > 18 * 1024 * 1024) {
                    setFeedback({
                      type: 'error',
                      msg: 'La clip supera i 18 MB. Taglia una clip più breve (15-45 secondi).',
                    });
                    return;
                  }
                  setClipFile(f || null);
                }}
              />
            </label>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-text-secondary">
                Focus richiesto all’AI (opzionale)
              </label>
              <textarea
                rows={3}
                value={clipFocusNote}
                onChange={(e) => setClipFocusNote(e.target.value)}
                placeholder="Es. Controlla il piazzamento del muro a 2 su palla veloce e la copertura..."
                className="w-full px-3 py-2 bg-black/25 border border-border rounded-xl text-xs text-text-primary"
              />
              <button
                onClick={() => videoClipMutation.mutate()}
                disabled={!clipFile || videoClipMutation.isPending}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-sm font-black cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {videoClipMutation.isPending ? 'Analisi Video AI in corso...' : 'Analizza Clip con AI'}
              </button>
            </div>
          </div>

          {clipAnalysis && (
            <div className="p-5 rounded-2xl bg-black/30 border border-white/10 text-sm text-text-primary whitespace-pre-wrap leading-relaxed">
              {clipAnalysis}
            </div>
          )}
        </div>
      )}

      {/* IMPORT .DVW MODAL */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0F1726] border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-white">Importa File Scout (.dvw)</h3>
              <button
                onClick={() => setShowImportModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <label className="block p-5 border-2 border-dashed border-white/15 hover:border-[#38BDF8] rounded-2xl text-center cursor-pointer transition-colors">
                <FileCode2 className="w-7 h-7 text-[#38BDF8] mx-auto mb-1.5" />
                <p className="text-xs font-bold text-white">
                  {dvwFileName || 'Seleziona file .dvw dal computer'}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Compatibile con DataVolley, VolleyStation e scout standard .dvw
                </p>
                <input
                  type="file"
                  accept=".dvw,.txt"
                  className="hidden"
                  onChange={(e) => handleDvwFileSelect(e.target.files?.[0])}
                />
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Titolo Partita (opzionale, auto-rilevato dal .dvw)
                </label>
                <input
                  type="text"
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                  placeholder="Es. Gara 5 vs Pallavolo Milano"
                  className="w-full px-3 py-2 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Ruolo della nostra squadra in questo scout
                </label>
                <select
                  value={importOurSide}
                  onChange={(e) => setImportOurSide(e.target.value as any)}
                  className="w-full px-3 py-2 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white"
                >
                  <option value="HOME">Siamo la Squadra di CASA</option>
                  <option value="AWAY">Siamo la Squadra OSPITE</option>
                  <option value="OPPONENT_ONLY">Scout solo di Squadre Avversarie</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Link Video Partita (opzionale: YouTube o MP4)
                </label>
                <input
                  type="url"
                  value={importVideoUrl}
                  onChange={(e) => setImportVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full px-3 py-2 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => setShowImportModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-white/15 text-slate-300 text-sm font-bold"
                >
                  Annulla
                </button>
                <button
                  onClick={() => importMutation.mutate()}
                  disabled={!dvwContent || importMutation.isPending}
                  className="flex-1 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-sm font-black disabled:opacity-50"
                >
                  {importMutation.isPending ? 'Elaborazione...' : 'Importa Scout'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
