/**
 * Lightweight transactional email sender for VolleyStack (uses Resend REST API when RESEND_API_KEY is set).
 */

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
}

export interface SendEmailResult {
  sent: boolean;
  configured: boolean;
  id?: string;
  error?: string;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      sent: false,
      configured: false,
      error: 'RESEND_API_KEY non configurata sul server.',
    };
  }

  const from = process.env.EMAIL_FROM || 'VolleyStack <onboarding@resend.dev>';

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
      }),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        configured: true,
        error: data?.message || `HTTP ${res.status}`,
      };
    }

    return {
      sent: true,
      configured: true,
      id: data?.id,
    };
  } catch (err: any) {
    return {
      sent: false,
      configured: true,
      error: err?.message || 'Errore di rete durante invio email.',
    };
  }
}

export function buildMedicalExpiryEmailHtml(params: {
  playerName: string;
  teamName: string;
  certTypeLabel: string;
  expiresAtFormatted: string;
  daysRemaining: number | null;
  appUrl: string;
}): string {
  const { playerName, teamName, certTypeLabel, expiresAtFormatted, daysRemaining, appUrl } = params;

  const isMissing = daysRemaining === null;
  const isExpired = daysRemaining !== null && daysRemaining < 0;

  const badgeBg = isMissing || isExpired ? '#EF4444' : '#F59E0B';
  const badgeText = isMissing
    ? 'CERTIFICATO MANCANTE'
    : isExpired
    ? `SCADUTO DA ${Math.abs(daysRemaining!)} GIORNI`
    : daysRemaining === 0
    ? 'SCADE OGGI'
    : `SCADE TRA ${daysRemaining} GIORNI`;

  const mainMessage = isMissing
    ? `Non risulta ancora registrato il tuo certificato medico per la squadra <strong>${teamName}</strong>. Per poter scendere in campo è necessario caricarne uno valido.`
    : isExpired
    ? `Il tuo certificato medico (<strong>${certTypeLabel}</strong>) per la squadra <strong>${teamName}</strong> è <strong>scaduto il ${expiresAtFormatted}</strong>. Rinnova subito la visita per poter partecipare ad allenamenti e gare.`
    : `Il tuo certificato medico (<strong>${certTypeLabel}</strong>) per la squadra <strong>${teamName}</strong> scadrà il <strong>${expiresAtFormatted}</strong>. Ti consigliamo di prenotare per tempo il rinnovo.`;

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0B132B; color: #F8FAFC; padding: 32px 16px;">
      <div style="max-width: 560px; margin: 0 auto; background: #111A36; border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 28px;">
        <div style="margin-bottom: 18px;">
          <span style="display: inline-block; background: ${badgeBg}; color: #FFFFFF; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; padding: 6px 12px; border-radius: 999px;">
            ${badgeText}
          </span>
        </div>
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #FFFFFF;">Ciao ${playerName},</h2>
        <p style="margin: 0 0 20px; font-size: 15px; line-height: 1.6; color: #CBD5E1;">
          ${mainMessage}
        </p>
        <div style="margin: 24px 0;">
          <a href="${appUrl}" style="display: inline-block; background: #38BDF8; color: #0B132B; font-weight: 800; text-decoration: none; padding: 12px 22px; border-radius: 12px; font-size: 14px;">
            Apri VolleyStack
          </a>
        </div>
        <hr style="border: none; border-top: 1px solid rgba(255,255,255,0.1); margin: 24px 0;" />
        <p style="margin: 0; font-size: 12px; color: #94A3B8;">
          Avviso automatico dello spogliatoio • ${teamName}
        </p>
      </div>
    </div>
  `;
}
