import { useState, useRef, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import {
  Film,
  Upload,
  Sparkles,
  Scissors,
  Clock,
  Users,
  AlertCircle,
  Loader2,
  Square,
  Download,
  Save,
  CheckCircle2,
} from 'lucide-react';

interface VideoMatchAnalyzerProps {
  teamId: string;
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function VideoMatchAnalyzer({ teamId }: VideoMatchAnalyzerProps) {
  const queryClient = useQueryClient();
  const { data: members } = useQuery<any[]>({
    queryKey: ['team', teamId, 'members'],
    queryFn: async () => (await api.get(`/teams/${teamId}/members`)).data,
    enabled: !!teamId,
  });

  const [mode, setMode] = useState<'SINGLE' | 'RANGE'>('SINGLE');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [durationSec, setDurationSec] = useState<number>(20);

  // Range / Set mode state
  const [rangeStartSec, setRangeStartSec] = useState<number>(0);
  const [rangeEndSec, setRangeEndSec] = useState<number>(300);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const abortBatchRef = useRef(false);

  const [jerseyColor, setJerseyColor] = useState<string>('');
  const [focusNote, setFocusNote] = useState<string>('');
  const [captureProgress, setCaptureProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [analyses, setAnalyses] = useState<
    Array<{ id: number; timeLabel: string; text: string }>
  >([]);
  const [batchResult, setBatchResult] = useState<{
    rangeLabel: string;
    report: string;
    scoutCodes: string[];
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const playerRef = useRef<HTMLVideoElement>(null);

  const rosterContext = useMemo(() => {
    const players = (members || [])
      .filter((m) => m.isPlayer)
      .map((m) => {
        const name = [m.user?.name, m.user?.lastName].filter(Boolean).join(' ') || 'Atleta';
        return m.shirtNumber ? `#${m.shirtNumber} ${name}` : name;
      });
    const colorPart = jerseyColor.trim() ? `Colore nostra maglia: ${jerseyColor.trim()}. ` : '';
    return players.length > 0 ? `${colorPart}${players.join(', ')}` : colorPart;
  }, [members, jerseyColor]);

  const handleFileChange = (file?: File) => {
    if (!file) return;
    if (videoBlobUrl) URL.revokeObjectURL(videoBlobUrl);
    setVideoFile(file);
    setVideoBlobUrl(URL.createObjectURL(file));
    setErrorMsg(null);
    setCurrentTime(0);
    setRangeStartSec(0);
  };

  /**
   * Captures a lightweight WebM segment directly from the loaded playerRef video
   * using a canvas at 2x or 3x speed, zero server upload of the full 2GB+ file.
   */
  const extractSegmentBase64 = async (
    startSec: number,
    clipLengthSec: number,
    speed = 2
  ): Promise<{ base64Data: string; mimeType: string }> => {
    const videoEl = playerRef.current;
    if (!videoEl) {
      throw new Error('Player video non pronto.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas non supportato dal browser.');
    }

    const wasMuted = videoEl.muted;
    const prevRate = videoEl.playbackRate || 1;
    videoEl.muted = true;

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        videoEl.pause();
        videoEl.muted = wasMuted;
        videoEl.playbackRate = prevRate;
      };

      const startRecording = () => {
        const stream = canvas.captureStream(10);
        const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

        const recorder = new MediaRecorder(
          stream,
          preferredMime
            ? { mimeType: preferredMime, videoBitsPerSecond: 800_000 }
            : { videoBitsPerSecond: 800_000 }
        );
        const outMime = preferredMime ? 'video/webm' : recorder.mimeType || 'video/webm';
        const chunks: BlobPart[] = [];

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          cleanup();
          const blob = new Blob(chunks, { type: outMime });
          if (blob.size < 100) {
            reject(new Error('Clip catturata vuota: riprova con il video pronto.'));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            const base64Data = res.includes(',') ? res.split(',')[1] : res;
            resolve({ base64Data, mimeType: outMime });
          };
          reader.onerror = () => reject(new Error('Errore lettura clip estratta.'));
          reader.readAsDataURL(blob);
        };

        videoEl.playbackRate = speed;
        recorder.start(250);
        videoEl.play().catch((err) => {
          cleanup();
          reject(err);
        });

        const wallDurationMs = (clipLengthSec / speed) * 1000;
        const startedAt = Date.now();

        const drawInterval = window.setInterval(() => {
          if (!videoEl.paused && !videoEl.ended) {
            ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
          }
          const elapsed = Date.now() - startedAt;
          setCaptureProgress(Math.min(99, Math.round((elapsed / wallDurationMs) * 100)));

          if (elapsed >= wallDurationMs || videoEl.ended || abortBatchRef.current) {
            window.clearInterval(drawInterval);
            if (recorder.state !== 'inactive') recorder.stop();
          }
        }, 80);
      };

      if (Math.abs(videoEl.currentTime - startSec) < 0.5 && videoEl.readyState >= 2) {
        startRecording();
      } else {
        const onSeeked = () => {
          videoEl.removeEventListener('seeked', onSeeked);
          startRecording();
        };
        videoEl.addEventListener('seeked', onSeeked);
        videoEl.currentTime = startSec;
      }
    });
  };

  // Single rally analysis
  const analyzeMutation = useMutation({
    mutationFn: async () => {
      if (!videoFile || !videoBlobUrl) {
        throw new Error('Seleziona prima il video della partita.');
      }
      setErrorMsg(null);

      if (videoFile.size <= 15 * 1024 * 1024 && currentTime === 0) {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            resolve(res.includes(',') ? res.split(',')[1] : res);
          };
          reader.onerror = reject;
          reader.readAsDataURL(videoFile);
        });
        return (
          await api.post(`/teams/${teamId}/scouts/analyze-video-clip`, {
            base64Data,
            mimeType: videoFile.type || 'video/mp4',
            focusNote: focusNote || undefined,
            rosterContext: rosterContext || undefined,
          })
        ).data;
      }

      setCaptureProgress(1);
      const { base64Data, mimeType } = await extractSegmentBase64(currentTime, durationSec, 2);
      setCaptureProgress(null);

      return (
        await api.post(`/teams/${teamId}/scouts/analyze-video-clip`, {
          base64Data,
          mimeType,
          focusNote: focusNote || undefined,
          rosterContext: rosterContext || undefined,
        })
      ).data;
    },
    onSuccess: (res) => {
      setCaptureProgress(null);
      const label = `${formatSeconds(currentTime)} – ${formatSeconds(currentTime + durationSec)}`;
      setAnalyses((prev) => [{ id: Date.now(), timeLabel: label, text: res.analysis }, ...prev]);
    },
    onError: (err: any) => {
      setCaptureProgress(null);
      setErrorMsg(err.response?.data?.error || err.message || 'Errore durante l’analisi AI.');
    },
  });

  // Full / Half-Set batch auto-scout
  const runRangeAutoScout = async () => {
    if (!videoFile || !videoBlobUrl) {
      setErrorMsg('Seleziona prima il video della partita.');
      return;
    }
    if (rangeEndSec <= rangeStartSec + 5) {
      setErrorMsg('L’orario di fine deve essere successivo all’inizio (almeno 10 secondi).');
      return;
    }

    setErrorMsg(null);
    setBatchResult(null);
    setSavedNotice(null);
    setBatchRunning(true);
    abortBatchRef.current = false;

    const chunkLength = 60; // 60s chunks captured at 3x speed (~20s per chunk)
    const chunks: Array<{ start: number; len: number }> = [];
    for (let t = rangeStartSec; t < rangeEndSec; t += chunkLength) {
      chunks.push({ start: t, len: Math.min(chunkLength, rangeEndSec - t) });
    }

    const collected: Array<{ timeLabel: string; analysis: string }> = [];

    try {
      for (let i = 0; i < chunks.length; i++) {
        if (abortBatchRef.current) break;

        const c = chunks[i];
        const label = `${formatSeconds(c.start)} – ${formatSeconds(c.start + c.len)}`;
        setBatchStatus(`Blocco ${i + 1}/${chunks.length} (${label}): estrazione video...`);
        setCaptureProgress(1);

        const { base64Data, mimeType } = await extractSegmentBase64(c.start, c.len, 3);
        setCaptureProgress(null);

        if (abortBatchRef.current) break;

        setBatchStatus(`Blocco ${i + 1}/${chunks.length} (${label}): analisi tecnica AI...`);
        const res = await api.post(`/teams/${teamId}/scouts/analyze-video-clip`, {
          base64Data,
          mimeType,
          focusNote: focusNote || undefined,
          rosterContext: rosterContext || undefined,
        });

        collected.push({ timeLabel: label, analysis: res.data.analysis });
        setAnalyses((prev) => [
          { id: Date.now() + i, timeLabel: `Blocco ${label}`, text: res.data.analysis },
          ...prev,
        ]);

        // Brief cooldown between chunks to stay safe with Gemini free tier limits
        if (i < chunks.length - 1 && !abortBatchRef.current) {
          await new Promise((r) => setTimeout(r, 1200));
        }
      }

      if (collected.length > 0) {
        setBatchStatus('Unione di tutti i blocchi nel Report Finale & Bozza .dvw...');
        const rangeLabel = `${formatSeconds(rangeStartSec)} → ${formatSeconds(
          chunks[collected.length - 1].start + chunks[collected.length - 1].len
        )}`;
        const synth = await api.post(`/teams/${teamId}/scouts/synthesize-batch`, {
          rangeLabel,
          rosterContext: rosterContext || undefined,
          chunkResults: collected,
        });
        setBatchResult({
          rangeLabel,
          report: synth.data.report,
          scoutCodes: synth.data.scoutCodes || [],
        });
      }
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || err.message || 'Errore durante l’Auto-Scout.');
    } finally {
      setCaptureProgress(null);
      setBatchStatus(null);
      setBatchRunning(false);
    }
  };

  const buildDraftDvwFromCodes = (codes: string[]) => {
    const today = new Date();
    const dateStr = `${String(today.getDate()).padStart(2, '0')}/${String(
      today.getMonth() + 1
    ).padStart(2, '0')}/${today.getFullYear()}`;
    const playersLines = (members || [])
      .filter((m) => m.isPlayer)
      .map((m, i) => {
        const num = m.shirtNumber || i + 1;
        const first = m.user?.name || 'Atleta';
        const last = m.user?.lastName || '';
        return `0;${String(num).padStart(2, '0')};${num};;;;;;;${last};${first};`;
      });

    return [
      '[3MATCH]',
      `${dateStr};20:00:00;VolleyStack;AutoScoutAI`,
      '[3TEAMS]',
      'HOM;La Nostra Squadra;0',
      'AWY;Avversario;0',
      '[3PLAYERS-H]',
      ...playersLines,
      '[3SCOUT]',
      '**1set',
      '*z1',
      'az1',
      ...codes.map((c) => `${c};;;;;;;;`),
    ].join('\n');
  };

  const downloadDraftDvw = () => {
    if (!batchResult) return;
    const content = buildDraftDvwFromCodes(batchResult.scoutCodes);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AutoScout_${batchResult.rangeLabel.replace(/[^0-9a-zA-Z]+/g, '_')}.dvw`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveDraftToArchive = async () => {
    if (!batchResult) return;
    try {
      const dvwContent = buildDraftDvwFromCodes(batchResult.scoutCodes);
      await api.post(`/teams/${teamId}/scouts/import-dvw`, {
        title: `Auto-Scout Video (${batchResult.rangeLabel})`,
        ourSide: 'HOME',
        dvwContent,
      });
      queryClient.invalidateQueries({ queryKey: ['scouts', teamId] });
      setSavedNotice('Bozza salvata nell’Archivio Scout .dvw!');
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error || 'Impossibile salvare la bozza.');
    }
  };

  return (
    <div className="bg-surface/80 border border-border rounded-3xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-text-primary flex items-center gap-2">
            <Film className="w-5 h-5 text-[#38BDF8]" />
            Match Video AI (Supporta Partite Intere 2GB+)
          </h2>
          <p className="text-xs text-text-secondary mt-1">
            Analizza uno scambio singolo oppure segna Inizio e Fine (es. mezzo set o tutto il set) per far elaborare i blocchi in automatico!
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-xs font-black cursor-pointer shrink-0">
          <Upload className="w-4 h-4" />
          {videoFile ? 'Cambia Video' : 'Carica Partita da PC (2GB+)'}
          <input
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
        </label>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!videoBlobUrl ? (
        <label className="p-10 border-2 border-dashed border-border hover:border-[#38BDF8] rounded-2xl flex flex-col items-center justify-center gap-2.5 cursor-pointer transition-colors text-center">
          <Film className="w-9 h-9 text-[#38BDF8]" />
          <p className="text-sm font-bold text-text-primary">
            Seleziona il file della partita (MP4 / MOV / MKV, anche 2 GB o più)
          </p>
          <p className="text-xs text-text-tertiary max-w-md">
            Il file resta sul tuo computer: nessun upload da 2 GB sul server.
          </p>
          <input
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
        </label>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Video Player */}
          <div className="lg:col-span-7 space-y-3">
            <video
              ref={playerRef}
              src={videoBlobUrl}
              controls
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              className="w-full aspect-video rounded-2xl bg-black border border-border"
            />
            <div className="flex items-center justify-between text-xs text-text-secondary px-1">
              <span className="truncate font-semibold">{videoFile?.name}</span>
              <span className="font-mono text-[#38BDF8] shrink-0">
                Posizione attuale: {formatSeconds(currentTime)}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-5 space-y-3.5 bg-black/25 border border-border rounded-2xl p-4">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10">
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => setMode('SINGLE')}
                className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  mode === 'SINGLE' ? 'bg-[#38BDF8] text-[#070B12]' : 'text-text-secondary'
                }`}
              >
                Scambio Singolo
              </button>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => setMode('RANGE')}
                className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  mode === 'RANGE' ? 'bg-[#38BDF8] text-[#070B12]' : 'text-text-secondary'
                }`}
              >
                Intervallo / Set
              </button>
            </div>

            {mode === 'SINGLE' ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-[#38BDF8] flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5" />
                    Spezzone Rapido
                  </span>
                  <span className="text-xs font-mono text-text-secondary">
                    {formatSeconds(currentTime)} → {formatSeconds(currentTime + durationSec)}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-text-tertiary mb-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Durata da questo punto
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[15, 25, 40].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSec(sec)}
                        className={`py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                          durationSec === sec
                            ? 'bg-[#38BDF8] text-[#070B12]'
                            : 'bg-black/30 border border-border text-text-secondary'
                        }`}
                      >
                        {sec} sec
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2.5 p-3 rounded-xl bg-[#0A4059]/20 border border-[#2A7EA2]/30">
                <p className="text-xs font-black text-[#38BDF8]">
                  Auto-Scout Mezzo Set / Set Intero
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={() => setRangeStartSec(Math.floor(currentTime))}
                    className="py-2 px-2 rounded-xl bg-black/40 border border-white/15 hover:border-[#38BDF8] text-xs font-bold text-white cursor-pointer"
                  >
                    Segna Inizio: <span className="text-[#38BDF8] font-mono">{formatSeconds(rangeStartSec)}</span>
                  </button>
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={() => setRangeEndSec(Math.floor(currentTime))}
                    className="py-2 px-2 rounded-xl bg-black/40 border border-white/15 hover:border-[#38BDF8] text-xs font-bold text-white cursor-pointer"
                  >
                    Segna Fine: <span className="text-[#38BDF8] font-mono">{formatSeconds(rangeEndSec)}</span>
                  </button>
                </div>
                <p className="text-[11px] text-text-tertiary">
                  Posiziona il video sul 1° punto e premi «Segna Inizio», poi spostati a metà/fine set e premi «Segna Fine». Elabora in blocchi da 60s a 3x.
                </p>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-text-tertiary mb-1">
                Colore nostra maglia
              </label>
              <input
                type="text"
                value={jerseyColor}
                onChange={(e) => setJerseyColor(e.target.value)}
                placeholder="Es. Maglia rossa nel campo vicino"
                className="w-full px-3 py-2 bg-black/30 border border-border rounded-xl text-xs text-text-primary"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-text-tertiary mb-1">
                Focus specifico (opzionale)
              </label>
              <textarea
                rows={2}
                value={focusNote}
                onChange={(e) => setFocusNote(e.target.value)}
                placeholder="Es. Ricezione su jump float e copertura posto 4..."
                className="w-full px-3 py-2 bg-black/30 border border-border rounded-xl text-xs text-text-primary"
              />
            </div>

            {rosterContext && (
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-text-secondary flex items-start gap-2">
                <Users className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                <span className="line-clamp-2">
                  <strong>Rosa inviata all’AI:</strong> {rosterContext}
                </span>
              </div>
            )}

            {mode === 'SINGLE' ? (
              <button
                onClick={() => analyzeMutation.mutate()}
                disabled={analyzeMutation.isPending}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-sm font-black cursor-pointer disabled:opacity-50"
              >
                {captureProgress !== null ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Estrazione spezzone ({captureProgress}%)...
                  </>
                ) : analyzeMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Analisi Allenatore AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Analizza questi {durationSec}s con AI
                  </>
                )}
              </button>
            ) : batchRunning ? (
              <div className="space-y-2">
                <div className="p-2.5 rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-xs text-[#38BDF8] flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>
                    {batchStatus} {captureProgress !== null ? `(${captureProgress}%)` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    abortBatchRef.current = true;
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-black cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Ferma e Genera Report dai Blocchi Completati
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={runRangeAutoScout}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-sm font-black cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Avvia Auto-Scout ({formatSeconds(rangeStartSec)} → {formatSeconds(rangeEndSec)})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Synthesized Batch Result */}
      {batchResult && (
        <div className="p-5 rounded-2xl bg-[#0A4059]/25 border border-[#38BDF8]/40 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-black uppercase text-[#38BDF8]">
                Report Unificato & Bozza Scout ({batchResult.rangeLabel})
              </span>
              <p className="text-xs text-text-secondary">
                Codici scout riconosciuti: <strong>{batchResult.scoutCodes.length}</strong>
              </p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button
                type="button"
                onClick={downloadDraftDvw}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Scarica Bozza .dvw
              </button>
              <button
                type="button"
                onClick={saveDraftToArchive}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-xs font-black text-[#070B12] cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Salva in Archivio Scout
              </button>
            </div>
          </div>

          {savedNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="p-4 rounded-xl bg-black/35 text-sm text-text-primary whitespace-pre-wrap leading-relaxed">
            {batchResult.report}
          </div>
        </div>
      )}

      {/* Per-block / Single History */}
      {analyses.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-text-tertiary">
            Dettaglio Analisi ({analyses.length})
          </h3>
          {analyses.map((a) => (
            <div
              key={a.id}
              className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-[#38BDF8] font-mono">
                  Intervallo {a.timeLabel}
                </span>
              </div>
              <div className="text-sm text-text-primary whitespace-pre-wrap leading-relaxed">
                {a.text}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
