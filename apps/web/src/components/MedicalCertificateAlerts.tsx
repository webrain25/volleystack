import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronRight, FileHeart, XCircle } from 'lucide-react';
import { api } from '../lib/api';

interface MedicalCertificateAlertsProps {
  teamId?: string;
}

export default function MedicalCertificateAlerts({ teamId }: MedicalCertificateAlertsProps) {
  const { data } = useQuery({
    queryKey: ['certificates', teamId],
    queryFn: async () => (await api.get(`/teams/${teamId}/certificates`)).data,
    enabled: !!teamId,
  });

  if (!data || !data.items) return null;

  const { summary, canViewAll, items } = data;
  const urgentCount = (summary?.expired || 0) + (summary?.expiringSoon || 0) + (summary?.missing || 0);

  if (urgentCount === 0) return null;

  const myItem = !canViewAll ? items[0] : null;
  const hasCritical = (summary?.expired || 0) > 0 || (summary?.missing || 0) > 0;

  return (
    <Link
      to="/certificates"
      className={`block rounded-2xl p-4 border transition-all hover:scale-[1.005] ${
        hasCritical
          ? 'bg-red-500/10 border-red-500/30 hover:border-red-500/50'
          : 'bg-amber-500/10 border-amber-500/30 hover:border-amber-500/50'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
              hasCritical ? 'bg-red-500/20 text-red-400' : 'bg-amber-500/20 text-amber-400'
            }`}
          >
            {hasCritical ? <XCircle className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-black text-text-primary flex items-center gap-1.5">
              <FileHeart className="w-4 h-4 text-[#38BDF8] shrink-0" />
              {canViewAll
                ? 'Situazione Certificati Medici Squadra'
                : myItem?.status === 'EXPIRED'
                ? 'Il tuo Certificato Medico è SCADUTO'
                : myItem?.status === 'MISSING'
                ? 'Certificato Medico mancante'
                : `Certificato Medico in scadenza (${myItem?.daysRemaining ?? 0} gg)`}
            </p>
            <p className="text-xs text-text-secondary mt-0.5 truncate">
              {canViewAll
                ? `${summary.expired} scaduti • ${summary.expiringSoon} in scadenza • ${summary.missing} mancanti`
                : 'Clicca qui per aggiornare i dati del tuo certificato medico.'}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-text-tertiary shrink-0" />
      </div>
    </Link>
  );
}
