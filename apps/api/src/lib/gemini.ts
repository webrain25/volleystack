/**
 * Client for Google Gemini API (Google Generative AI / Gemini API)
 */

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest'];
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiGenerateOptions {
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  systemInstruction?: string;
}

export async function generateWithGemini(
  prompt: string,
  options: GeminiGenerateOptions = {}
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY || GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY non configurata nelle variabili d\'ambiente.');
  }

  const primaryModel = options.model || DEFAULT_MODEL;
  const modelsToTry = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ];

  let lastError: Error | null = null;

  for (const model of modelsToTry) {
    try {
      const url = `${BASE_URL}/${model}:generateContent?key=${apiKey}`;

      const payload: any = {
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: options.temperature ?? 0.7,
          maxOutputTokens: options.maxOutputTokens ?? 1000,
        },
      };

      if (options.systemInstruction) {
        payload.systemInstruction = {
          parts: [{ text: options.systemInstruction }],
        };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Errore chiamata Gemini (${model} HTTP ${response.status}): ${errorBody}`);
      }

      const data = (await response.json()) as any;
      const generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (generatedText) {
        return generatedText.trim();
      }
    } catch (err: any) {
      lastError = err;
      // Continue to next fallback model
    }
  }

  throw lastError || new Error('Nessun contenuto restituito da Gemini.');
}

/**
 * Genera una motivazione divertente per le paste (penalità pasticcini)
 */
export async function generatePasteReason(playerName?: string, customHint?: string): Promise<string> {
  const systemInstruction = 
    "Sei l'assistente ufficiale dello spogliatoio di una squadra di pallavolo italiana (VolleyStack). " +
    "Il tuo compito è inventare motivazioni divertenti, goliardiche ma mai offensive per assegnare la 'tassa delle paste' " +
    "(il giocatore multato deve portare paste/pasticcini al prossimo allenamento). " +
    "Sii conciso (1 o 2 frasi al massimo), spiritoso e usa termini di pallavolo (bagher, muro, pipe, rete, cartellino, invasione, battuta). " +
    "Rispondi SOLO con la motivazione generata, senza virgolette o introduzioni.";

  let prompt = "Genera una motivazione simpatica per cui un giocatore deve portare le paste.";
  if (playerName) prompt += ` Nome giocatore: ${playerName}.`;
  if (customHint) prompt += ` Spunto/episodio: ${customHint}.`;

  try {
    return await generateWithGemini(prompt, { systemInstruction, temperature: 0.8, maxOutputTokens: 200 });
  } catch {
    const fallbackReasons = [
      `Schiacciata finita dritta sull'asta con fischio arbitrale: ${playerName ? playerName + ' porta' : 'tocca portare'} le paste per farsi perdonare dallo spogliatoio!`,
      `Battuta al salto finita in tribuna tra i seggiolini: colazione offerta al prossimo allenamento per riconquistare la fiducia del mister!`,
      `Invasione netta a rete a mani basse: la commissione tecnica decreta 1kg di paste fresche per la squadra!`,
      `Palla d'attacco lisciata in pipe sotto lo sguardo allibito del coach: debito paste confermato!`
    ];
    return fallbackReasons[Math.floor(Math.random() * fallbackReasons.length)];
  }
}

/**
 * Genera una bozza di annuncio per la squadra
 */
export async function generateAnnouncementDraft(topic: string, details?: string): Promise<{ title: string; content: string }> {
  const systemInstruction = 
    "Sei il capitano o dirigente di una squadra di pallavolo su VolleyStack. " +
    "Genera un annuncio chiaro, coinvolgente e amichevole per la bacheca di squadra. " +
    "Restituisci ESCLUSIVAMENTE un JSON valido con questo formato: {\"title\": \"...\", \"content\": \"...\"}. Non aggiungere markdown code fence.";

  let prompt = `Argomento dell'annuncio: ${topic}.`;
  if (details) prompt += ` Dettagli aggiuntivi: ${details}.`;

  try {
    const raw = await generateWithGemini(prompt, { systemInstruction, temperature: 0.6, maxOutputTokens: 600 });
    const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
    return JSON.parse(cleaned);
  } catch {
    return {
      title: topic,
      content: details || `Comunicazione importante per tutta la squadra: ${topic}. Si prega di prenderne visione!`
    };
  }
}

/**
 * Genera un discorso motivazionale o consiglio del Coach
 */
export async function generateCoachSpeech(context: {
  teamName?: string;
  eventType: 'MATCH' | 'TRAINING' | 'SOCIAL';
  opponent?: string;
  notes?: string;
}): Promise<string> {
  const systemInstruction = 
    "Sei un allenatore di pallavolo carismatico, empatico ed energico (stile Velasco o De Giorgi). " +
    "Scrivi un breve discorso motivazionale pre-partita o promemoria pre-allenamento per la squadra (3-5 frasi brevi, grande impatto). " +
    "Focalizzati su concentrazione, spirito di squadra e grinta su ogni pallone.";

  const prompt = `Tipo di evento: ${context.eventType}. Squadra: ${context.teamName || 'Volley Team'}. ` +
    (context.opponent ? `Avversario: ${context.opponent}. ` : '') +
    (context.notes ? `Note/focus tattico: ${context.notes}` : '');

  try {
    return await generateWithGemini(prompt, { systemInstruction, temperature: 0.8, maxOutputTokens: 350 });
  } catch {
    return context.eventType === 'MATCH'
      ? `Ragazzi, oggi si entra in campo a testa alta e con gli occhi di chi ha fame. Ogni palla che tocca terra dal nostro lato è una palla persa solo se non ci abbiamo creduto fino all'ultimo tuffo. Copertura a muro, battuta aggressiva e voce: facciamo vedere chi siamo!`
      : `Massima concentrazione fin dal riscaldamento! Gli automatismi che proviamo oggi sono i punti che faremo sabato in partita. Intensità, grinta e supporto reciproco su ogni scambio!`;
  }
}

/**
 * Analisi tattica AI di uno scout DataVolley (.dvw)
 */
export async function analyzeScoutWithGemini(params: {
  title: string;
  homeTeam: string;
  awayTeam: string;
  ourSide: string;
  finalScore?: string | null;
  parsedStats: any;
}): Promise<string> {
  const systemInstruction =
    "Sei il primo allenatore e match analyst di una squadra italiana di pallavolo (Serie A/B). " +
    "NON scrivere come un'AI: niente saluti, niente frasi fatte o motivazionali. Usa linguaggio tecnico da palestra e numeri reali presi dallo scout.\n" +
    "Struttura secca in italiano:\n" +
    "**1. Quadro Gara (Numeri Chiave)**\n" +
    "**2. Rotazioni P1–P6: dove facciamo break e dove soffriamo**\n" +
    "**3. Lacune Tecniche & Scelte d'Alzata** (ricezione, efficienza attacco, errori gratuiti)\n" +
    "**4. Giocatori Chiave** (chi ha tirato la squadra e chi va protetto)\n" +
    "**5. Cosa correggere domani in palestra** (esercizi e focus concreti).";

  const compactStats = {
    home: {
      name: params.parsedStats?.home?.name,
      serve: params.parsedStats?.home?.serve,
      reception: params.parsedStats?.home?.reception,
      attack: params.parsedStats?.home?.attack,
      block: params.parsedStats?.home?.block,
      rotations: params.parsedStats?.home?.rotations,
      topPlayers: (params.parsedStats?.home?.players || []).slice(0, 8),
    },
    away: {
      name: params.parsedStats?.away?.name,
      serve: params.parsedStats?.away?.serve,
      reception: params.parsedStats?.away?.reception,
      attack: params.parsedStats?.away?.attack,
      block: params.parsedStats?.away?.block,
      rotations: params.parsedStats?.away?.rotations,
      topPlayers: (params.parsedStats?.away?.players || []).slice(0, 8),
    },
  };

  const prompt =
    `Partita: ${params.title} (${params.homeTeam} vs ${params.awayTeam}, Risultato: ${params.finalScore || 'N/D'}).\n` +
    `Prospettiva richiesta (nostra squadra): ${params.ourSide}.\n` +
    `Dati statistici estratti dal file .dvw:\n${JSON.stringify(compactStats)}`;

  return await generateWithGemini(prompt, {
    systemInstruction,
    temperature: 0.4,
    maxOutputTokens: 1600,
  });
}

/**
 * Analisi comparativa AI: Nostra Squadra vs Avversari (Piano Gara)
 */
export async function compareScoutsWithGemini(params: {
  ourScouts: Array<{ title: string; ourSide: string; parsedStats: any }>;
  opponentScouts: Array<{ title: string; opponentSide: string; parsedStats: any }>;
  opponentName?: string;
}): Promise<string> {
  const systemInstruction =
    "Sei il Match Analyst capo di una squadra di pallavolo. Devi preparare il **Piano Gara Pre-Partita** confrontando gli scout della nostra squadra con gli scout dell'avversario. " +
    "Rispondi in italiano con sezioni operative:\n" +
    "1. **Identikit Avversario & Lacune da Sfruttare** (ricevitori deboli, rotazioni in cui fatica, zone di battuta consigliate)\n" +
    "2. **Tendenze Offensive Avversarie & Piano Muro/Difesa** (attaccanti principali, distribuzione)\n" +
    "3. **I Nostri Punti di Forza vs Le Nostre Vulnerabilità** (cosa proteggere in ricezione/rotazione)\n" +
    "4. **3 Regole d'Oro per Vincere la Partita**.";

  const summarize = (s: any, side: 'HOME' | 'AWAY') => {
    const t = side === 'HOME' ? s?.home : s?.away;
    return {
      name: t?.name,
      serve: t?.serve,
      reception: t?.reception,
      attack: t?.attack,
      block: t?.block,
      rotations: t?.rotations,
      serveZones: t?.serveZones,
      attackTargetZones: t?.attackTargetZones,
      players: (t?.players || []).slice(0, 8),
    };
  };

  const payload = {
    ourMatches: params.ourScouts.map((s) => ({
      title: s.title,
      stats: summarize(s.parsedStats, s.ourSide === 'AWAY' ? 'AWAY' : 'HOME'),
    })),
    opponentMatches: params.opponentScouts.map((s) => ({
      title: s.title,
      stats: summarize(s.parsedStats, s.opponentSide === 'AWAY' ? 'AWAY' : 'HOME'),
    })),
  };

  const prompt =
    `Prepara il Piano Gara contro ${params.opponentName || 'l\'avversario selezionato'}.\n` +
    `Dati combinati degli scout (.dvw):\n${JSON.stringify(payload)}`;

  return await generateWithGemini(prompt, {
    systemInstruction,
    temperature: 0.4,
    maxOutputTokens: 1800,
  });
}

/**
 * Analisi AI multimodale di una clip video di pallavolo
 */
export async function analyzeVideoClipWithGemini(params: {
  base64Data: string;
  mimeType: string;
  focusNote?: string;
  rosterContext?: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY || GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY non configurata nelle variabili d\'ambiente.');
  }

  const systemInstruction =
    "Sei un allenatore esperto di pallavolo italiana (Serie A/B) che fa analisi video tecnica in sala riunioni. " +
    "NON scrivere come un'AI: vietate introduzioni, saluti, convenevoli, frasi generiche o motivazionali da manuale. " +
    "Parla in modo asciutto, diretto, concreto e da palestra, usando la terminologia tecnica reale " +
    "(ricezione in testa o staccata, cambio palla, break, palla spinta/alta, mani-out, chiusura di linea o diagonale, " +
    "tempo di muro, lettura della spalla, copertura corta/lunga, pipe, primo tempo, freeball).\n" +
    "Struttura la risposta esattamente così:\n" +
    "**1. Lettura dello scambio** (con timestamp es. [00:04]: descrizione secca di battuta, qualità ricezione, scelta alzata, colpo e risposta muro-difesa)\n" +
    "**2. Errori tecnici e letture sbagliate** (postura, tempi di rincorsa/salto, piazzamento muro-difesa, buchi di copertura)\n" +
    "**3. Correzione da panchina / Allenamento** (2-3 indicazioni pratiche e immediate, senza banalità)\n" +
    "**4. Bozza codici scout** (solo se identificabili, es. *07AH#, a04RM-).";

  let promptText = params.focusNote
    ? `Analizza questa clip video di pallavolo. Focus richiesto dallo scoutman: ${params.focusNote}`
    : 'Analizza questa clip video di pallavolo descrivendo le azioni, i fondamentali, eventuali errori tecnici e suggerimenti tattici.';

  if (params.rosterContext) {
    promptText += `\n\nRosa squadra (numeri di maglia e nomi): ${params.rosterContext}`;
  }

  const modelsToTry = [DEFAULT_MODEL, ...FALLBACK_MODELS.filter((m) => m !== DEFAULT_MODEL)];
  let lastError: Error | null = null;

  for (const model of modelsToTry) {
    try {
      const url = `${BASE_URL}/${model}:generateContent?key=${apiKey}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType: params.mimeType,
                    data: params.base64Data,
                  },
                },
                { text: promptText },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 1400,
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Gemini Video (${model} HTTP ${response.status}): ${errText}`);
      }

      const data = (await response.json()) as any;
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text.trim();
    } catch (err: any) {
      lastError = err;
    }
  }

  throw lastError || new Error('Impossibile analizzare la clip video con Gemini.');
}

/**
 * Unisce le analisi di più blocchi video (es. metà set o set intero) in un unico report da allenatore + codici scout .dvw
 */
export async function synthesizeBatchAnalysisWithGemini(params: {
  rangeLabel: string;
  rosterContext?: string;
  chunkResults: Array<{ timeLabel: string; analysis: string }>;
}): Promise<{ report: string; scoutCodes: string[] }> {
  const systemInstruction =
    "Sei il primo allenatore di una squadra italiana di pallavolo (Serie A/B). " +
    "Hai appena ricevuto le annotazioni cronologiche minuto per minuto di una frazione di partita (es. mezzo set o set intero). " +
    "Devi unificarle in un **unico report tecnico da spogliatoio** (niente tono da AI, niente frasi generiche, linguaggio diretto da palestra) " +
    "e raccogliere in un array tutti i codici scout DataVolley validi trovati (formato es. *07AH#, a04RM-, *01SM#).\n" +
    "Rispondi SOLO con JSON valido (senza markdown/backtick esterni) con questa struttura:\n" +
    '{"report": string, "scoutCodes": string[]}';

  const combinedText = params.chunkResults
    .map((c) => `--- BLOCCO ${c.timeLabel} ---\n${c.analysis}`)
    .join('\n\n');

  const prompt =
    `Intervallo analizzato: ${params.rangeLabel}.\n` +
    (params.rosterContext ? `Rosa squadra: ${params.rosterContext}\n\n` : '\n') +
    `Annotazioni raccolte:\n${combinedText}`;

  try {
    const raw = await generateWithGemini(prompt, {
      systemInstruction,
      temperature: 0.3,
      maxOutputTokens: 2000,
    });
    const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    return {
      report: parsed.report || combinedText,
      scoutCodes: Array.isArray(parsed.scoutCodes) ? parsed.scoutCodes : [],
    };
  } catch {
    // Fallback: extract any DV-like codes via regex and return joined report
    const codeMatches = combinedText.match(/(\*|a)\d{2}[SREABDF].[#+!\-/=]/g) || [];
    return {
      report: combinedText,
      scoutCodes: codeMatches,
    };
  }
}

/**
 * Estrae tipologia, data di rilascio e scadenza da foto o PDF di un certificato medico
 */
export async function extractMedicalCertificateWithGemini(params: {
  base64Data: string;
  mimeType: string;
}): Promise<{
  type: 'AGONISTIC' | 'NON_AGONISTIC';
  issuedAt: string | null;
  expiresAt: string | null;
  athleteName: string | null;
  summary: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY || GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY non configurata nelle variabili d\'ambiente.');
  }

  const systemInstruction =
    "Sei un assistente amministrativo per società sportive italiane di pallavolo. " +
    "Analizza l'immagine o il PDF di un certificato medico sportivo italiano ed estrai i dati chiave. " +
    "Rispondi SOLO con un oggetto JSON valido (senza markdown né backtick) con questa struttura esatta:\n" +
    '{"type":"AGONISTIC"|"NON_AGONISTIC","issuedAt":"YYYY-MM-DD"|null,"expiresAt":"YYYY-MM-DD"|null,"athleteName":string|null,"summary":string}\n' +
    "Regole: se è indicato 'idoneità agonistica' o 'attività sportiva agonistica' usa AGONISTIC, altrimenti NON_AGONISTIC. " +
    "Se la data di scadenza non è scritta esplicitamente ma c'è la data di rilascio e la validità (es. 1 anno), calcola expiresAt.";

  const modelsToTry = [DEFAULT_MODEL, ...FALLBACK_MODELS.filter((m) => m !== DEFAULT_MODEL)];
  let lastError: Error | null = null;

  for (const model of modelsToTry) {
    try {
      const url = `${BASE_URL}/${model}:generateContent?key=${apiKey}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType: params.mimeType,
                    data: params.base64Data,
                  },
                },
                { text: 'Estrai tipo, data rilascio, data scadenza e nome atleta dal certificato medico.' },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 400,
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Gemini Cert (${model} HTTP ${response.status}): ${errText}`);
      }

      const data = (await response.json()) as any;
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (raw) {
        const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        return {
          type: parsed.type === 'NON_AGONISTIC' ? 'NON_AGONISTIC' : 'AGONISTIC',
          issuedAt: parsed.issuedAt || null,
          expiresAt: parsed.expiresAt || null,
          athleteName: parsed.athleteName || null,
          summary: parsed.summary || 'Dati estratti dal certificato.',
        };
      }
    } catch (err: any) {
      lastError = err;
    }
  }

  throw lastError || new Error('Impossibile leggere il certificato con AI.');
}
