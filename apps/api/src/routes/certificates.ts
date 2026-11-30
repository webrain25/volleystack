import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { hasPermission } from '../lib/permissions';
import { buildMedicalExpiryEmailHtml, isEmailConfigured, sendEmail } from '../lib/email';
import { extractMedicalCertificateWithGemini } from '../lib/gemini';

export type CertificateHealthStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';

const EXPIRING_THRESHOLD_DAYS = 30;

function computeCertificateStatus(expiresAt?: Date | null): {
  status: CertificateHealthStatus;
  daysRemaining: number | null;
} {
  if (!expiresAt) {
    return { status: 'MISSING', daysRemaining: null };
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const expiryDay = new Date(expiresAt.getFullYear(), expiresAt.getMonth(), expiresAt.getDate());
  const daysRemaining = Math.round((expiryDay.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return { status: 'EXPIRED', daysRemaining };
  }
  if (daysRemaining <= EXPIRING_THRESHOLD_DAYS) {
    return { status: 'EXPIRING_SOON', daysRemaining };
  }
  return { status: 'VALID', daysRemaining };
}

function formatDateIt(date: Date): string {
  return date.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default async function certificateRoutes(fastify: FastifyInstance) {
  // List medical certificates for the team (or self if regular player)
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId } = request.params as { teamId: string };

    const requester = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
      include: { roles: true },
    });

    if (!requester) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const roles = requester.roles.map((r) => r.role);
    const canViewAll = hasPermission(roles, 'MEDICAL_VIEW_ALL');
    const canManage = hasPermission(roles, 'MEDICAL_MANAGE');

    const members = await prisma.teamMember.findMany({
      where: canViewAll ? { teamId } : { id: requester.id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            lastName: true,
            email: true,
            avatarUrl: true,
          },
        },
        roles: true,
        medicalCertificates: {
          orderBy: { expiresAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ shirtNumber: 'asc' }, { joinedAt: 'asc' }],
    });

    const summary = { valid: 0, expiringSoon: 0, expired: 0, missing: 0 };

    const items = members.map((m) => {
      const latest = m.medicalCertificates[0] || null;
      const { status, daysRemaining } = computeCertificateStatus(latest?.expiresAt);

      if (status === 'VALID') summary.valid += 1;
      else if (status === 'EXPIRING_SOON') summary.expiringSoon += 1;
      else if (status === 'EXPIRED') summary.expired += 1;
      else summary.missing += 1;

      const fullName = [m.user.name, m.user.lastName].filter(Boolean).join(' ') || m.user.email;

      return {
        memberId: m.id,
        userId: m.userId,
        name: fullName,
        email: m.user.email,
        avatarUrl: m.user.avatarUrl,
        shirtNumber: m.shirtNumber,
        isPlayer: m.isPlayer,
        status,
        daysRemaining,
        certificate: latest,
      };
    });

    // Sort: EXPIRED -> MISSING -> EXPIRING_SOON -> VALID
    const priority: Record<CertificateHealthStatus, number> = {
      EXPIRED: 0,
      MISSING: 1,
      EXPIRING_SOON: 2,
      VALID: 3,
    };
    items.sort((a, b) => priority[a.status] - priority[b.status]);

    return reply.send({
      emailConfigured: isEmailConfigured(),
      canManage,
      canViewAll,
      summary,
      items,
    });
  });

  // Upsert medical certificate for a team member (staff or the member themselves)
  fastify.put('/:memberId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId, memberId } = request.params as { teamId: string; memberId: string };

    const requester = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
      include: { roles: true },
    });

    if (!requester) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const roles = requester.roles.map((r) => r.role);
    const canManage = hasPermission(roles, 'MEDICAL_MANAGE');

    if (!canManage && requester.id !== memberId) {
      return reply.status(403).send({ error: 'Non hai i permessi per modificare questo certificato.' });
    }

    const targetMember = await prisma.teamMember.findFirst({
      where: { id: memberId, teamId },
    });

    if (!targetMember) {
      return reply.status(404).send({ error: 'Membro non trovato in questa squadra.' });
    }

    const schema = z.object({
      type: z.enum(['AGONISTIC', 'NON_AGONISTIC']).default('AGONISTIC'),
      issuedAt: z.string().optional().nullable(),
      expiresAt: z.string().min(1, 'La data di scadenza è obbligatoria'),
      documentUrl: z.string().optional().nullable(),
      notes: z.string().max(500).optional().nullable(),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message || 'Dati non validi' });
    }

    const expiresDate = new Date(parsed.data.expiresAt);
    if (isNaN(expiresDate.getTime())) {
      return reply.status(400).send({ error: 'Data di scadenza non valida.' });
    }

    let issuedDate: Date | null = null;
    if (parsed.data.issuedAt) {
      const d = new Date(parsed.data.issuedAt);
      if (!isNaN(d.getTime())) issuedDate = d;
    }

    const existing = await prisma.medicalCertificate.findFirst({
      where: { teamMemberId: memberId },
      orderBy: { expiresAt: 'desc' },
    });

    const dataPayload = {
      type: parsed.data.type,
      issuedAt: issuedDate,
      expiresAt: expiresDate,
      documentUrl: parsed.data.documentUrl?.trim() || null,
      notes: parsed.data.notes?.trim() || null,
    };

    const certificate = existing
      ? await prisma.medicalCertificate.update({
          where: { id: existing.id },
          data: dataPayload,
        })
      : await prisma.medicalCertificate.create({
          data: {
            teamMemberId: memberId,
            ...dataPayload,
          },
        });

    const { status, daysRemaining } = computeCertificateStatus(certificate.expiresAt);

    return reply.send({ certificate, status, daysRemaining });
  });

  // Delete a certificate record
  fastify.delete(
    '/:certificateId',
    { preHandler: [fastify.authorize('MEDICAL_MANAGE')] },
    async (request, reply) => {
      const { teamId, certificateId } = request.params as { teamId: string; certificateId: string };

      const existing = await prisma.medicalCertificate.findFirst({
        where: { id: certificateId, teamMember: { teamId } },
      });

      if (!existing) {
        return reply.status(404).send({ error: 'Certificato non trovato.' });
      }

      await prisma.medicalCertificate.delete({ where: { id: certificateId } });
      return reply.send({ deleted: true });
    }
  );

  // Send email notifications for expiring / expired / missing certificates
  fastify.post(
    '/notify',
    { preHandler: [fastify.authorize('MEDICAL_MANAGE')] },
    async (request, reply) => {
      const { teamId } = request.params as { teamId: string };

      const schema = z.object({
        mode: z.enum(['single', 'all_due']).default('all_due'),
        memberId: z.string().optional(),
      });

      const parsed = schema.safeParse(request.body || {});
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Parametri notifica non validi.' });
      }

      const team = await prisma.team.findUnique({ where: { id: teamId } });
      if (!team) {
        return reply.status(404).send({ error: 'Squadra non trovata.' });
      }

      const members = await prisma.teamMember.findMany({
        where:
          parsed.data.mode === 'single' && parsed.data.memberId
            ? { teamId, id: parsed.data.memberId }
            : { teamId },
        include: {
          user: { select: { name: true, lastName: true, email: true } },
          medicalCertificates: { orderBy: { expiresAt: 'desc' }, take: 1 },
        },
      });

      const appUrl = process.env.APP_URL || 'https://volleystack.pages.dev/team';
      const emailConfigured = isEmailConfigured();

      const results: Array<{
        memberId: string;
        name: string;
        email: string;
        status: CertificateHealthStatus;
        sent: boolean;
        error?: string;
      }> = [];

      let notifiedCount = 0;
      let skippedCount = 0;

      for (const m of members) {
        const latest = m.medicalCertificates[0] || null;
        const { status, daysRemaining } = computeCertificateStatus(latest?.expiresAt);

        if (parsed.data.mode === 'all_due' && status === 'VALID') {
          skippedCount += 1;
          continue;
        }

        // Skip synthetic Facebook fallback addresses that can't receive email
        if (!m.user.email || m.user.email.endsWith('@facebook.volleystack.com')) {
          skippedCount += 1;
          results.push({
            memberId: m.id,
            name: m.user.name || 'Atleta',
            email: m.user.email,
            status,
            sent: false,
            error: 'Indirizzo email reale non presente.',
          });
          continue;
        }

        const fullName = [m.user.name, m.user.lastName].filter(Boolean).join(' ') || 'Atleta';
        const certTypeLabel =
          latest?.type === 'NON_AGONISTIC' ? 'Non Agonistico' : 'Agonistico';
        const expiresAtFormatted = latest?.expiresAt ? formatDateIt(latest.expiresAt) : 'N/D';

        const subject =
          status === 'MISSING'
            ? `[${team.name}] Certificato medico mancante`
            : status === 'EXPIRED'
            ? `[${team.name}] Certificato medico SCADUTO`
            : `[${team.name}] Certificato medico in scadenza (${expiresAtFormatted})`;

        const html = buildMedicalExpiryEmailHtml({
          playerName: fullName,
          teamName: team.name,
          certTypeLabel,
          expiresAtFormatted,
          daysRemaining,
          appUrl,
        });

        const sendRes = await sendEmail({
          to: m.user.email,
          subject,
          html,
        });

        if (sendRes.sent) {
          notifiedCount += 1;
          if (latest) {
            await prisma.medicalCertificate.update({
              where: { id: latest.id },
              data: { lastNotifiedAt: new Date() },
            });
          }
        }

        results.push({
          memberId: m.id,
          name: fullName,
          email: m.user.email,
          status,
          sent: sendRes.sent,
          error: sendRes.error,
        });
      }

      return reply.send({
        emailConfigured,
        notifiedCount,
        skippedCount,
        results,
      });
    }
  );

  // Parse a medical certificate image/PDF with Gemini AI
  fastify.post('/parse-ai', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId } = request.params as { teamId: string };

    const requester = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
    });
    if (!requester) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const schema = z.object({
      base64Data: z.string().min(50, 'File mancante.'),
      mimeType: z.string().default('image/jpeg'),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'File certificato non valido.' });
    }

    try {
      const extracted = await extractMedicalCertificateWithGemini(parsed.data);
      return reply.send(extracted);
    } catch (err: any) {
      fastify.log.error(err, 'Medical certificate AI parse failed');
      return reply.status(500).send({
        error: err?.message || 'Impossibile leggere il certificato automaticamente.',
      });
    }
  });
}
