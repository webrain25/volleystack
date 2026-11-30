import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import {
  FileHeart,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Mail,
  Plus,
  Edit3,
  ExternalLink,
  Search,
  Send,
  X,
  Info,
  Sparkles,
  Upload,
  Loader2,
} from 'lucide-react';

type CertStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';

interface CertificateRecord {
  id: string;
  type: 'AGONISTIC' | 'NON_AGONISTIC';
  issuedAt?: string | null;
  expiresAt: string;
  documentUrl?: string | null;
  notes?: string | null;
  lastNotifiedAt?: string | null;
}

interface MemberCertificateItem {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  shirtNumber?: number | null;
  isPlayer: boolean;
  status: CertStatus;
  daysRemaining: number | null;
  certificate: CertificateRecord | null;
}

interface CertificatesResponse {
  emailConfigured: boolean;
  canManage: boolean;
  canViewAll: boolean;
  summary: {
    valid: number;
    expiringSoon: number;
    expired: number;
    missing: number;
  };
  items: MemberCertificateItem[];
}

function formatDateIt(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function toInputDate(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function Certificates() {
  const { user } = useAuthStore();
  const activeTeamId = user?.memberships?.[0]?.teamId;
  const myMemberId = user?.memberships?.[0]?.id;
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<'ALL' | 'DUE' | CertStatus>('ALL');
  const [search, setSearch] = useState('');
  const [editingItem, setEditingItem] = useState<MemberCertificateItem | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Form state
  const [certType, setCertType] = useState<'AGONISTIC' | 'NON_AGONISTIC'>('AGONISTIC');
  const [issuedAt, setIssuedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [aiScanning, setAiScanning] = useState(false);
  const [aiScanMsg, setAiScanMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const openDocument = async (url: string) => {
    if (!url.startsWith('data:')) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    const res = await fetch(url);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCertificateFileUpload = async (file?: File) => {
    if (!file) return;
    setAiScanning(true);
    setAiScanMsg(null);

    try {
      let dataUrl = '';
      let mimeType = file.type || 'image/jpeg';

      if (file.type.startsWith('image/')) {
        dataUrl = await new Promise<string>((resolve, reject) => {
          const img = new Image();
          const objUrl = URL.createObjectURL(file);
          img.onload = () => {
            const maxDim = 1200;
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              const ratio = Math.min(maxDim / width, maxDim / height);
              width = Math.round(width * ratio);
              height = Math.round(height * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Canvas non supportato'));
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(objUrl);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
          };
          img.onerror = () => {
            URL.revokeObjectURL(objUrl);
            reject(new Error('Impossibile leggere immagine'));
          };
          img.src = objUrl;
        });
        mimeType = 'image/jpeg';
      } else {
        if (file.size > 3 * 1024 * 1024) {
          throw new Error('Il PDF supera i 3 MB. Carica un PDF più leggero o una foto.');
        }
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      }

      const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setDocumentUrl(dataUrl);

      const res = await api.post(`/teams/${activeTeamId}/certificates/parse-ai`, {
        base64Data,
        mimeType,
      });

      if (res.data?.type) setCertType(res.data.type);
      if (res.data?.issuedAt) setIssuedAt(res.data.issuedAt);
      if (res.data?.expiresAt) setExpiresAt(res.data.expiresAt);

      setAiScanMsg({
        ok: true,
        text: `AI ha letto il certificato${res.data?.athleteName ? ` (${res.data.athleteName})` : ''}: ${res.data?.summary || 'verifica le date qui sotto e premi Salva.'}`,
      });
    } catch (err: any) {
      setAiScanMsg({
        ok: false,
        text: err.response?.data?.error || err.message || 'Lettura AI non riuscita: inserisci le date manualmente.',
      });
    } finally {
      setAiScanning(false);
    }
  };

  const { data, isLoading } = useQuery<CertificatesResponse>({
    queryKey: ['certificates', activeTeamId],
    queryFn: async () => (await api.get(`/teams/${activeTeamId}/certificates`)).data,
    enabled: !!activeTeamId,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      memberId: string;
      type: 'AGONISTIC' | 'NON_AGONISTIC';
      issuedAt?: string | null;
      expiresAt: string;
      documentUrl?: string | null;
      notes?: string | null;
    }) => {
      const { memberId, ...body } = payload;
      return (await api.put(`/teams/${activeTeamId}/certificates/${memberId}`, body)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['certificates', activeTeamId] });
      setEditingItem(null);
      setFeedback({ type: 'success', message: 'Certificato medico salvato correttamente.' });
    },
    onError: (err: any) => {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Errore durante il salvataggio del certificato.',
      });
    },
  });

  const notifyMutation = useMutation({
    mutationFn: async (payload: { mode: 'single' | 'all_due'; memberId?: string }) => {
      return (await api.post(`/teams/${activeTeamId}/certificates/notify`, payload)).data;
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['certificates', activeTeamId] });
      if (!res.emailConfigured) {
        setFeedback({
          type: 'info',
          message:
            'Invio email non ancora attivo sul server: imposta RESEND_API_KEY nelle variabili ambiente di Render per inviare email reali.',
        });
        return;
      }
      setFeedback({
        type: res.notifiedCount > 0 ? 'success' : 'info',
        message:
          res.notifiedCount > 0
            ? `Inviate ${res.notifiedCount} email di promemoria (${res.skippedCount} saltate).`
            : 'Nessuna email inviata (verifica gli indirizzi o le scadenze).',
      });
    },
    onError: (err: any) => {
      setFeedback({
        type: 'error',
        message: err.response?.data?.error || 'Errore durante l’invio delle email.',
      });
    },
  });

  const openEditModal = (item: MemberCertificateItem) => {
    setEditingItem(item);
    setCertType(item.certificate?.type || 'AGONISTIC');
    setIssuedAt(toInputDate(item.certificate?.issuedAt));
    setExpiresAt(toInputDate(item.certificate?.expiresAt));
    setDocumentUrl(item.certificate?.documentUrl || '');
    setNotes(item.certificate?.notes || '');
    setAiScanMsg(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !expiresAt) return;
    saveMutation.mutate({
      memberId: editingItem.memberId,
      type: certType,
      issuedAt: issuedAt || null,
      expiresAt,
      documentUrl: documentUrl || null,
      notes: notes || null,
    });
  };

  const filteredItems = useMemo(() => {
    const list = data?.items || [];
    return list.filter((item) => {
      if (filter === 'DUE' && item.status === 'VALID') return false;
      if (filter !== 'ALL' && filter !== 'DUE' && item.status !== filter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return item.name.toLowerCase().includes(q) || item.email.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data?.items, filter, search]);

  const statusBadge = (status: CertStatus, daysRemaining: number | null) => {
    if (status === 'VALID') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Valido ({daysRemaining} gg)
        </span>
      );
    }
    if (status === 'EXPIRING_SOON') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
          <AlertTriangle className="w-3.5 h-3.5" />
          {daysRemaining === 0 ? 'Scade oggi' : `Scade tra ${daysRemaining} gg`}
        </span>
      );
    }
    if (status === 'EXPIRED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-red-500/15 text-red-400 border border-red-500/30">
          <XCircle className="w-3.5 h-3.5" />
          Scaduto ({Math.abs(daysRemaining || 0)} gg fa)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-500/15 text-slate-400 border border-slate-500/30">
        <Clock className="w-3.5 h-3.5" />
        Mancante
      </span>
    );
  };

  if (!activeTeamId) {
    return (
      <div className="p-8 text-center text-text-secondary">
        Unisciti prima a una squadra per gestire i certificati medici.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-text-primary flex items-center gap-2.5">
            <FileHeart className="w-7 h-7 text-[#38BDF8]" />
            Certificati Medici
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Monitora idoneità agonistiche, scadenze e invia promemoria automatici via email.
          </p>
        </div>

        {data?.canManage && (
          <button
            onClick={() => notifyMutation.mutate({ mode: 'all_due' })}
            disabled={notifyMutation.isPending}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] font-bold text-sm shadow-lg shadow-[#38BDF8]/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {notifyMutation.isPending ? 'Invio in corso...' : 'Notifica Scadenze via Email'}
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border flex items-start justify-between gap-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : feedback.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Email Config Info */}
      {data?.canManage && data.emailConfigured === false && (
        <div className="p-3.5 rounded-2xl bg-surface/60 border border-border text-xs text-text-secondary flex items-center gap-2.5">
          <Mail className="w-4 h-4 text-[#38BDF8] shrink-0" />
          <span>
            Per attivare l’invio reale delle email ai giocatori, aggiungi{' '}
            <code className="px-1.5 py-0.5 rounded bg-black/30 text-[#38BDF8]">RESEND_API_KEY</code>{' '}
            su Render. Gli avvisi in-app in Dashboard sono già attivi!
          </span>
        </div>
      )}

      {/* KPI Summary Cards */}
      {data?.summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-surface/80 backdrop-blur-md border border-emerald-500/20 rounded-2xl p-4">
            <p className="text-xs font-semibold text-text-tertiary uppercase">Validi</p>
            <p className="text-2xl font-black text-emerald-400 mt-1">{data.summary.valid}</p>
          </div>
          <div className="bg-surface/80 backdrop-blur-md border border-amber-500/20 rounded-2xl p-4">
            <p className="text-xs font-semibold text-text-tertiary uppercase">In Scadenza (≤30gg)</p>
            <p className="text-2xl font-black text-amber-400 mt-1">{data.summary.expiringSoon}</p>
          </div>
          <div className="bg-surface/80 backdrop-blur-md border border-red-500/20 rounded-2xl p-4">
            <p className="text-xs font-semibold text-text-tertiary uppercase">Scaduti</p>
            <p className="text-2xl font-black text-red-400 mt-1">{data.summary.expired}</p>
          </div>
          <div className="bg-surface/80 backdrop-blur-md border border-border rounded-2xl p-4">
            <p className="text-xs font-semibold text-text-tertiary uppercase">Mancanti</p>
            <p className="text-2xl font-black text-text-secondary mt-1">{data.summary.missing}</p>
          </div>
        </div>
      )}

      {/* Filters & Search */}
      {data?.canViewAll && (
        <div className="flex flex-col sm:flex-row gap-3 justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', 'Tutti'],
                ['DUE', 'Da rinnovare'],
                ['EXPIRED', 'Scaduti'],
                ['EXPIRING_SOON', 'In scadenza'],
                ['MISSING', 'Mancanti'],
                ['VALID', 'Validi'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  filter === key
                    ? 'bg-[#38BDF8] text-[#070B12]'
                    : 'bg-surface border border-border text-text-secondary hover:text-text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-text-tertiary absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca atleta..."
              className="w-full pl-9 pr-3 py-2 bg-surface border border-border rounded-xl text-xs text-text-primary focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <div className="p-10 text-center text-text-secondary text-sm">Caricamento certificati...</div>
      ) : filteredItems.length === 0 ? (
        <div className="p-10 text-center bg-surface/60 border border-border rounded-2xl text-text-secondary text-sm">
          Nessun atleta corrisponde al filtro selezionato.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const canEditThis = data?.canManage || item.memberId === myMemberId;
            return (
              <div
                key={item.memberId}
                className="bg-surface/80 backdrop-blur-md border border-border rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-[#38BDF8]/30 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-11 w-11 rounded-full bg-[#0A4059]/30 border border-[#2A7EA2]/40 flex items-center justify-center text-sm font-black text-[#38BDF8] shrink-0">
                    {item.shirtNumber ? `#${item.shirtNumber}` : item.name[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-text-primary truncate">{item.name}</p>
                      {statusBadge(item.status, item.daysRemaining)}
                    </div>
                    <div className="text-xs text-text-tertiary mt-1 flex flex-wrap gap-x-3 gap-y-1">
                      <span>
                        Tipo:{' '}
                        <strong className="text-text-secondary">
                          {item.certificate
                            ? item.certificate.type === 'AGONISTIC'
                              ? 'Agonistico'
                              : 'Non Agonistico'
                            : 'Non registrato'}
                        </strong>
                      </span>
                      <span>
                        Scadenza:{' '}
                        <strong className="text-text-secondary">
                          {formatDateIt(item.certificate?.expiresAt)}
                        </strong>
                      </span>
                      {item.certificate?.lastNotifiedAt && (
                        <span>
                          Ultimo avviso: {formatDateIt(item.certificate.lastNotifiedAt)}
                        </span>
                      )}
                    </div>
                    {item.certificate?.notes && (
                      <p className="text-xs text-text-secondary mt-1 italic">
                        "{item.certificate.notes}"
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {item.certificate?.documentUrl && (
                    <button
                      type="button"
                      onClick={() => openDocument(item.certificate!.documentUrl!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-hover border border-border text-xs font-semibold text-text-primary hover:border-[#38BDF8] cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Documento
                    </button>
                  )}

                  {data?.canManage && item.status !== 'VALID' && (
                    <button
                      onClick={() =>
                        notifyMutation.mutate({ mode: 'single', memberId: item.memberId })
                      }
                      disabled={notifyMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 text-xs font-bold transition-colors cursor-pointer"
                      title="Invia promemoria email"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Avvisa
                    </button>
                  )}

                  {canEditThis && (
                    <button
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A4059]/40 hover:bg-[#0A4059]/60 border border-[#2A7EA2]/40 text-[#38BDF8] text-xs font-bold transition-colors cursor-pointer"
                    >
                      {item.certificate ? (
                        <>
                          <Edit3 className="w-3.5 h-3.5" /> Aggiorna
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" /> Aggiungi
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Add / Edit Certificate */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0F1726] border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-white">Certificato Medico</h3>
                <p className="text-xs text-slate-400">{editingItem.name}</p>
              </div>
              <button
                onClick={() => setEditingItem(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* AI Automatic Certificate Scan */}
              <div className="space-y-2">
                <label className="flex items-center justify-center gap-2.5 p-3.5 border-2 border-dashed border-[#38BDF8]/40 hover:border-[#38BDF8] rounded-2xl bg-[#38BDF8]/5 cursor-pointer transition-colors">
                  {aiScanning ? (
                    <>
                      <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin" />
                      <span className="text-xs font-bold text-[#38BDF8]">
                        Lettura automatica certificato con AI...
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-[#38BDF8]" />
                      <Upload className="w-4 h-4 text-slate-300" />
                      <span className="text-xs font-bold text-white">
                        Carica Foto o PDF (AI legge scadenza)
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    disabled={aiScanning}
                    className="hidden"
                    onChange={(e) => handleCertificateFileUpload(e.target.files?.[0])}
                  />
                </label>

                {aiScanMsg && (
                  <div
                    className={`p-2.5 rounded-xl text-[11px] flex items-start gap-2 ${
                      aiScanMsg.ok
                        ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                        : 'bg-amber-500/15 border border-amber-500/30 text-amber-300'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{aiScanMsg.text}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Tipologia</label>
                <select
                  value={certType}
                  onChange={(e) => setCertType(e.target.value as 'AGONISTIC' | 'NON_AGONISTIC')}
                  className="w-full px-3 py-2.5 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                >
                  <option value="AGONISTIC">Agonistico</option>
                  <option value="NON_AGONISTIC">Non Agonistico</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Data Rilascio (opzionale)
                  </label>
                  <input
                    type="date"
                    value={issuedAt}
                    onChange={(e) => setIssuedAt(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Data Scadenza *
                  </label>
                  <input
                    type="date"
                    required
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Documento Allegato o Link Drive (opzionale)
                </label>
                {documentUrl.startsWith('data:') ? (
                  <div className="flex items-center justify-between px-3 py-2.5 bg-[#070B12] border border-emerald-500/30 rounded-xl text-xs">
                    <span className="text-emerald-300 font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> File certificato allegato
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDocument(documentUrl)}
                        className="text-[#38BDF8] font-bold hover:underline cursor-pointer"
                      >
                        Apri
                      </button>
                      <button
                        type="button"
                        onClick={() => setDocumentUrl('')}
                        className="text-red-400 font-bold hover:underline cursor-pointer"
                      >
                        Rimuovi
                      </button>
                    </div>
                  </div>
                ) : (
                  <input
                    type="url"
                    value={documentUrl}
                    onChange={(e) => setDocumentUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2.5 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Note (opzionale)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Es. Visita prenotata per settimana prossima..."
                  className="w-full px-3 py-2 bg-[#070B12] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="flex-1 py-2.5 rounded-xl border border-white/15 text-slate-300 text-sm font-bold hover:bg-white/5"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="flex-1 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#070B12] text-sm font-black transition-colors disabled:opacity-50"
                >
                  {saveMutation.isPending ? 'Salvataggio...' : 'Salva Certificato'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
