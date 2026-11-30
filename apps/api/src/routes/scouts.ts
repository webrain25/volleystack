import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { parseDvwFile } from '../lib/dvwParser';
import {
  analyzeScoutWithGemini,
  analyzeVideoClipWithGemini,
  compareScoutsWithGemini,
  synthesizeBatchAnalysisWithGemini,
} from '../lib/gemini';
import { hasPermission } from '../lib/permissions';

export default async function scoutRoutes(fastify: FastifyInstance) {
  // List all scouts for the team
  fastify.get('/', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId } = request.params as { teamId: string };

    const member = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
      include: { roles: true },
    });

    if (!member) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const roles = member.roles.map((r) => r.role);
    const canManage =
      hasPermission(roles, 'MATCH_RESULT_MANAGE') ||
      hasPermission(roles, 'MATCH_LINEUP_MANAGE');

    const scouts = await prisma.matchScout.findMany({
      where: { teamId },
      orderBy: [{ matchDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        matchDate: true,
        homeTeam: true,
        awayTeam: true,
        ourSide: true,
        finalScore: true,
        setsSummary: true,
        videoUrl: true,
        videoOffsetSec: true,
        aiAnalysis: true,
        createdAt: true,
      },
    });

    return reply.send({ canManage, scouts });
  });

  // Get full scout detail (including parsedStats & actions)
  fastify.get('/:scoutId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId, scoutId } = request.params as { teamId: string; scoutId: string };

    const member = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
    });
    if (!member) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const scout = await prisma.matchScout.findFirst({
      where: { id: scoutId, teamId },
    });

    if (!scout) {
      return reply.status(404).send({ error: 'Scout non trovato.' });
    }

    return reply.send(scout);
  });

  // Import & parse a .dvw file
  fastify.post(
    '/import-dvw',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { teamId } = request.params as { teamId: string };

      const member = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: request.user.id, teamId } },
        include: { roles: true },
      });
      if (!member) {
        return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
      }

      const schema = z.object({
        title: z.string().optional(),
        ourSide: z.enum(['HOME', 'AWAY', 'OPPONENT_ONLY']).default('HOME'),
        dvwContent: z.string().min(20, 'Il file .dvw sembra vuoto o non valido.'),
        videoUrl: z.string().optional().nullable(),
      });

      const parsedBody = schema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message || 'Dati file .dvw non validi.',
        });
      }

      const { dvwContent, ourSide, videoUrl } = parsedBody.data;
      const result = parseDvwFile(dvwContent);

      if (
        result.actions.length === 0 &&
        result.homeTeam === 'Squadra Casa' &&
        result.awayTeam === 'Squadra Ospite'
      ) {
        return reply.status(400).send({
          error:
            'Formato .dvw non riconosciuto. Assicurati di caricare un file scout DataVolley valido (.dvw).',
        });
      }

      const autoTitle =
        parsedBody.data.title?.trim() || `${result.homeTeam} vs ${result.awayTeam}`;

      const created = await prisma.matchScout.create({
        data: {
          teamId,
          title: autoTitle,
          matchDate: result.matchDate ? new Date(result.matchDate) : null,
          homeTeam: result.homeTeam,
          awayTeam: result.awayTeam,
          ourSide,
          finalScore: result.finalScore,
          setsSummary: result.setsSummary as any,
          parsedStats: {
            home: result.home,
            away: result.away,
          } as any,
          actions: result.actions as any,
          videoUrl: videoUrl?.trim() || null,
          createdById: request.user.id,
        },
      });

      return reply.status(201).send(created);
    }
  );

  // Update videoUrl, videoOffsetSec, title, or ourSide
  fastify.patch('/:scoutId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId, scoutId } = request.params as { teamId: string; scoutId: string };

    const member = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
    });
    if (!member) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const schema = z.object({
      title: z.string().min(1).optional(),
      ourSide: z.enum(['HOME', 'AWAY', 'OPPONENT_ONLY']).optional(),
      videoUrl: z.string().nullable().optional(),
      videoOffsetSec: z.number().int().optional(),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Parametri non validi.' });
    }

    const existing = await prisma.matchScout.findFirst({ where: { id: scoutId, teamId } });
    if (!existing) {
      return reply.status(404).send({ error: 'Scout non trovato.' });
    }

    const updated = await prisma.matchScout.update({
      where: { id: scoutId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title.trim() } : {}),
        ...(parsed.data.ourSide !== undefined ? { ourSide: parsed.data.ourSide } : {}),
        ...(parsed.data.videoUrl !== undefined
          ? { videoUrl: parsed.data.videoUrl?.trim() || null }
          : {}),
        ...(parsed.data.videoOffsetSec !== undefined
          ? { videoOffsetSec: parsed.data.videoOffsetSec }
          : {}),
      },
    });

    return reply.send(updated);
  });

  // Delete scout
  fastify.delete('/:scoutId', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId, scoutId } = request.params as { teamId: string; scoutId: string };

    const member = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
    });
    if (!member) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const existing = await prisma.matchScout.findFirst({ where: { id: scoutId, teamId } });
    if (!existing) {
      return reply.status(404).send({ error: 'Scout non trovato.' });
    }

    await prisma.matchScout.delete({ where: { id: scoutId } });
    return reply.send({ deleted: true });
  });

  // Single match AI tactical analysis
  fastify.post(
    '/:scoutId/analyze',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { teamId, scoutId } = request.params as { teamId: string; scoutId: string };

      const member = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: request.user.id, teamId } },
      });
      if (!member) {
        return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
      }

      const scout = await prisma.matchScout.findFirst({ where: { id: scoutId, teamId } });
      if (!scout) {
        return reply.status(404).send({ error: 'Scout non trovato.' });
      }

      try {
        const analysis = await analyzeScoutWithGemini({
          title: scout.title,
          homeTeam: scout.homeTeam,
          awayTeam: scout.awayTeam,
          ourSide: scout.ourSide,
          finalScore: scout.finalScore,
          parsedStats: scout.parsedStats,
        });

        await prisma.matchScout.update({
          where: { id: scout.id },
          data: { aiAnalysis: analysis },
        });

        return reply.send({ aiAnalysis: analysis });
      } catch (err: any) {
        fastify.log.error(err, 'Scout AI analysis failed');
        return reply.status(500).send({
          error: err?.message || 'Errore durante l’analisi AI dello scout.',
        });
      }
    }
  );

  // Comparative AI Game Plan (Our Team vs Opponent Scouts)
  fastify.post('/compare-ai', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { teamId } = request.params as { teamId: string };

    const member = await prisma.teamMember.findUnique({
      where: { userId_teamId: { userId: request.user.id, teamId } },
    });
    if (!member) {
      return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
    }

    const schema = z.object({
      ourScoutIds: z.array(z.string()).min(1, 'Seleziona almeno uno scout della tua squadra.'),
      opponentScouts: z
        .array(
          z.object({
            id: z.string(),
            opponentSide: z.enum(['HOME', 'AWAY']).default('HOME'),
          })
        )
        .min(1, 'Seleziona almeno uno scout della squadra avversaria.'),
      opponentName: z.string().optional(),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: parsed.error.issues[0]?.message || 'Selezione scout non valida.',
      });
    }

    const allIds = Array.from(
      new Set([
        ...parsed.data.ourScoutIds,
        ...parsed.data.opponentScouts.map((o) => o.id),
      ])
    );

    const dbScouts = await prisma.matchScout.findMany({
      where: { teamId, id: { in: allIds } },
    });

    const map = new Map(dbScouts.map((s) => [s.id, s]));

    const ourScouts = parsed.data.ourScoutIds
      .map((id) => map.get(id))
      .filter(Boolean)
      .map((s) => ({
        title: s!.title,
        ourSide: s!.ourSide,
        parsedStats: s!.parsedStats,
      }));

    const oppScouts = parsed.data.opponentScouts
      .map((o) => {
        const s = map.get(o.id);
        return s
          ? { title: s.title, opponentSide: o.opponentSide, parsedStats: s.parsedStats }
          : null;
      })
      .filter(Boolean) as Array<{
      title: string;
      opponentSide: string;
      parsedStats: any;
    }>;

    try {
      const report = await compareScoutsWithGemini({
        ourScouts,
        opponentScouts: oppScouts,
        opponentName: parsed.data.opponentName,
      });
      return reply.send({ report });
    } catch (err: any) {
      fastify.log.error(err, 'Comparative scout AI failed');
      return reply.status(500).send({
        error: err?.message || 'Errore durante la generazione del Piano Gara AI.',
      });
    }
  });

  // Multimodal AI Video Clip Analyzer
  fastify.post(
    '/analyze-video-clip',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { teamId } = request.params as { teamId: string };

      const member = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: request.user.id, teamId } },
      });
      if (!member) {
        return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
      }

      const schema = z.object({
        base64Data: z.string().min(50, 'Clip video mancante.'),
        mimeType: z.string().default('video/mp4'),
        focusNote: z.string().max(400).optional(),
        rosterContext: z.string().max(1200).optional(),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: parsed.error.issues[0]?.message || 'Clip video non valida.',
        });
      }

      try {
        const analysis = await analyzeVideoClipWithGemini(parsed.data);
        return reply.send({ analysis });
      } catch (err: any) {
        fastify.log.error(err, 'Video clip AI analysis failed');
        return reply.status(500).send({
          error: err?.message || 'Errore durante l’analisi video AI.',
        });
      }
    }
  );

  // Synthesize multi-chunk video analysis (half set / full set) into one report + .dvw codes
  fastify.post(
    '/synthesize-batch',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const { teamId } = request.params as { teamId: string };

      const member = await prisma.teamMember.findUnique({
        where: { userId_teamId: { userId: request.user.id, teamId } },
      });
      if (!member) {
        return reply.status(403).send({ error: 'Non fai parte di questa squadra.' });
      }

      const schema = z.object({
        rangeLabel: z.string(),
        rosterContext: z.string().optional(),
        chunkResults: z
          .array(
            z.object({
              timeLabel: z.string(),
              analysis: z.string(),
            })
          )
          .min(1),
      });

      const parsed = schema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Dati blocco video non validi.' });
      }

      try {
        const result = await synthesizeBatchAnalysisWithGemini(parsed.data);
        return reply.send(result);
      } catch (err: any) {
        fastify.log.error(err, 'Batch synthesis failed');
        return reply.status(500).send({
          error: err?.message || 'Errore durante l’unione dei blocchi.',
        });
      }
    }
  );
}
