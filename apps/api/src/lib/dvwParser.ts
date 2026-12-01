/**
 * Native DataVolley (.dvw) Parser for VolleyStack
 * Parses [3MATCH], [3TEAMS], [3SET], [3PLAYERS-H], [3PLAYERS-V], and [3SCOUT] sections.
 */

export type TeamSide = 'HOME' | 'AWAY';
export type SkillCode = 'S' | 'R' | 'E' | 'A' | 'B' | 'D' | 'F';
export type GradeCode = '#' | '+' | '!' | '-' | '/' | '=';

export interface ParsedPlayerStats {
  number: number;
  name: string;
  role?: string;
  points: number;
  serve: { total: number; ace: number; error: number };
  reception: { total: number; pos: number; perf: number; error: number; posPct: number; perfPct: number };
  attack: { total: number; kill: number; error: number; blocked: number; killPct: number; effPct: number };
  block: { total: number; kill: number; touch: number };
  dig: { total: number; pos: number; perf: number };
}

export interface RotationStats {
  rotation: number; // 1..6
  pointsFor: number;
  pointsAgainst: number;
  recTotal: number;
  recPos: number;
  recPosPct: number;
  attTotal: number;
  attKill: number;
  attError: number;
  attBlocked: number;
  attEffPct: number;
}

export interface AttackDistributionItem {
  key: string;
  label: string;
  total: number;
  pct: number;
  kill: number;
  error: number;
  blocked: number;
  killPct: number;
  effPct: number;
}

export interface SetBreakdownItem {
  set: number;
  serveTotal: number;
  serveAce: number;
  serveError: number;
  recTotal: number;
  recPos: number;
  recPerf: number;
  recPosPct: number;
  recPerfPct: number;
  attTotal: number;
  attKill: number;
  attError: number;
  attBlocked: number;
  attKillPct: number;
  attEffPct: number;
  blockKill: number;
}

export interface TeamAggregateStats {
  name: string;
  setsWon: number;
  totalPoints: number;
  serve: { total: number; ace: number; error: number };
  reception: { total: number; pos: number; perf: number; error: number; posPct: number; perfPct: number };
  attack: { total: number; kill: number; error: number; blocked: number; killPct: number; effPct: number };
  block: { total: number; kill: number; touch: number };
  dig: { total: number; pos: number; perf: number };
  rotations: RotationStats[];
  serveZones: Record<string, number>;
  attackTargetZones: Record<string, number>;
  attackDistribution: AttackDistributionItem[];
  setBreakdown: SetBreakdownItem[];
  players: ParsedPlayerStats[];
}

export interface ParsedScoutAction {
  idx: number;
  set: number;
  homeScore: number;
  awayScore: number;
  side: TeamSide;
  playerNumber: number;
  playerName: string;
  skill: SkillCode;
  ballType: string;
  grade: GradeCode;
  startZone?: string;
  endZone?: string;
  rotation: number;
  videoSeconds?: number | null;
  rawCode: string;
}

export interface ParsedDvwResult {
  homeTeam: string;
  awayTeam: string;
  matchDate: string | null;
  finalScore: string;
  setsSummary: Array<{ set: number; homePoints: number; awayPoints: number }>;
  home: TeamAggregateStats;
  away: TeamAggregateStats;
  actions: ParsedScoutAction[];
}

function createEmptyPlayer(number: number, name = `#${number}`, role?: string): ParsedPlayerStats {
  return {
    number,
    name,
    role,
    points: 0,
    serve: { total: 0, ace: 0, error: 0 },
    reception: { total: 0, pos: 0, perf: 0, error: 0, posPct: 0, perfPct: 0 },
    attack: { total: 0, kill: 0, error: 0, blocked: 0, killPct: 0, effPct: 0 },
    block: { total: 0, kill: 0, touch: 0 },
    dig: { total: 0, pos: 0, perf: 0 },
  };
}

function createEmptyRotations(): RotationStats[] {
  return [1, 2, 3, 4, 5, 6].map((rotation) => ({
    rotation,
    pointsFor: 0,
    pointsAgainst: 0,
    recTotal: 0,
    recPos: 0,
    recPosPct: 0,
    attTotal: 0,
    attKill: 0,
    attError: 0,
    attBlocked: 0,
    attEffPct: 0,
  }));
}

function pct(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function finalizePlayer(p: ParsedPlayerStats) {
  p.points = p.serve.ace + p.attack.kill + p.block.kill;
  p.reception.posPct = pct(p.reception.pos, p.reception.total);
  p.reception.perfPct = pct(p.reception.perf, p.reception.total);
  p.attack.killPct = pct(p.attack.kill, p.attack.total);
  p.attack.effPct = p.attack.total
    ? Math.round(((p.attack.kill - p.attack.error - p.attack.blocked) / p.attack.total) * 1000) / 10
    : 0;
}

function parseMatchDate(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // DD/MM/YYYY or MM/DD/YYYY or YYYY-MM-DD
  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const [, d, m, y] = slashMatch;
    const day = Number(d);
    const month = Number(m);
    // Assume Italian/European DD/MM/YYYY unless month > 12
    const iso =
      month > 12
        ? `${y}-${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}`
        : `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dt = new Date(iso);
    return isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  const dt = new Date(trimmed);
  return isNaN(dt.getTime()) ? null : dt.toISOString();
}

export function parseDvwFile(content: string): ParsedDvwResult {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  const sections: Record<string, string[]> = {};
  let currentSection = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      currentSection = secMatch[1].toUpperCase();
      if (!sections[currentSection]) sections[currentSection] = [];
      continue;
    }
    if (currentSection) {
      sections[currentSection].push(rawLine);
    }
  }

  // 1. Parse [3MATCH]
  const matchLines = sections['3MATCH'] || [];
  let matchDate: string | null = null;
  if (matchLines.length > 0) {
    const parts = matchLines[0].split(';');
    matchDate = parseMatchDate(parts[0]);
  }

  // 2. Parse [3TEAMS]
  const teamLines = sections['3TEAMS'] || [];
  let homeTeam = 'Squadra Casa';
  let awayTeam = 'Squadra Ospite';
  let homeSetsWon = 0;
  let awaySetsWon = 0;

  if (teamLines[0]) {
    const p = teamLines[0].split(';');
    homeTeam = (p[1] || p[0] || homeTeam).trim();
    const sw = parseInt(p[2] || '', 10);
    if (!isNaN(sw)) homeSetsWon = sw;
  }
  if (teamLines[1]) {
    const p = teamLines[1].split(';');
    awayTeam = (p[1] || p[0] || awayTeam).trim();
    const sw = parseInt(p[2] || '', 10);
    if (!isNaN(sw)) awaySetsWon = sw;
  }

  // 3. Parse [3SET]
  const setLines = sections['3SET'] || [];
  const setsSummary: Array<{ set: number; homePoints: number; awayPoints: number }> = [];
  setLines.forEach((line, i) => {
    const parts = line.split(';').map((s) => s.trim());
    if (parts[0]?.toLowerCase() === 'false') return;
    // Typical DV format: True;8-4;16-12;21-13;25-16;22; -> take the LAST score pair (final set score)
    let hp = 0;
    let ap = 0;
    for (const part of parts) {
      const scoreMatch = part.match(/^(\d{1,2})\s*[-:]\s*(\d{1,2})$/);
      if (scoreMatch) {
        hp = parseInt(scoreMatch[1], 10);
        ap = parseInt(scoreMatch[2], 10);
      }
    }
    if (hp === 0 && ap === 0 && parts.length >= 3) {
      const n1 = parseInt(parts[parts.length - 2] || '', 10);
      const n2 = parseInt(parts[parts.length - 1] || '', 10);
      if (!isNaN(n1) && !isNaN(n2) && (n1 > 0 || n2 > 0)) {
        hp = n1;
        ap = n2;
      }
    }
    if (hp > 0 || ap > 0) {
      setsSummary.push({ set: i + 1, homePoints: hp, awayPoints: ap });
    }
  });

  // 4. Parse [3PLAYERS-H] and [3PLAYERS-V]
  const homePlayersMap = new Map<number, ParsedPlayerStats>();
  const awayPlayersMap = new Map<number, ParsedPlayerStats>();

  const parsePlayersSection = (secLines: string[], targetMap: Map<number, ParsedPlayerStats>) => {
    for (const line of secLines) {
      const parts = line.split(';');
      if (parts.length < 3) continue;
      const num = parseInt(parts[1]?.trim() || '', 10);
      if (isNaN(num)) continue;
      // In DV, last name and first name are typically around cols 9-10 or 3-4
      const candidates = [parts[9], parts[10], parts[3], parts[4]]
        .map((s) => (s || '').trim())
        .filter((s) => s && !/^\d+$/.test(s));
      const fullName =
        parts[9]?.trim() || parts[10]?.trim()
          ? [parts[10]?.trim(), parts[9]?.trim()].filter(Boolean).join(' ')
          : candidates.slice(0, 2).join(' ') || `Giocatore #${num}`;
      const role = (parts[11] || parts[12] || '').trim() || undefined;
      targetMap.set(num, createEmptyPlayer(num, fullName, role));
    }
  };

  parsePlayersSection(sections['3PLAYERS-H'] || [], homePlayersMap);
  parsePlayersSection(sections['3PLAYERS-V'] || [], awayPlayersMap);

  // 5. Parse [3SCOUT]
  const scoutLines = sections['3SCOUT'] || [];
  const actions: ParsedScoutAction[] = [];

  const homeRotations = createEmptyRotations();
  const awayRotations = createEmptyRotations();
  const homeServeZones: Record<string, number> = {};
  const awayServeZones: Record<string, number> = {};
  const homeAttackZones: Record<string, number> = {};
  const awayAttackZones: Record<string, number> = {};

  let currentSet = 1;
  let homeScore = 0;
  let awayScore = 0;
  let homeSetterRot = 1;
  let awaySetterRot = 1;
  let homeTotalPoints = 0;
  let awayTotalPoints = 0;

  const setMaxPoints = new Map<number, { h: number; a: number }>();

  for (let i = 0; i < scoutLines.length; i++) {
    const rawLine = scoutLines[i].trim();
    if (!rawLine) continue;

    const cols = rawLine.split(';');
    const code = (cols[0] || '').trim();

    // If col[8] explicitly carries the set number (Click&Scout / DV), sync currentSet accurately
    const colSet = parseInt((cols[8] || '').trim(), 10);
    if (!isNaN(colSet) && colSet >= 1 && colSet <= 5) {
      currentSet = colSet;
    }

    // Set marker e.g. **1set
    const setMarker = code.match(/^\*\*(\d)set/i);
    if (setMarker) {
      if (isNaN(colSet)) {
        currentSet = parseInt(setMarker[1], 10) || currentSet;
      }
      homeScore = 0;
      awayScore = 0;
      continue;
    }

    // Setter rotation update e.g. *z1 .. *z6 or az1 .. az6
    const rotMatch = code.match(/^(\*|a)z([1-6])/i);
    if (rotMatch) {
      const rot = parseInt(rotMatch[2], 10);
      if (rotMatch[1] === '*') homeSetterRot = rot;
      else awaySetterRot = rot;
      continue;
    }

    // Point marker e.g. *p05:04 or ap05:04
    const pointMatch = code.match(/^(\*|a)p(\d{1,2}):(\d{1,2})/i);
    if (pointMatch) {
      const nextH = parseInt(pointMatch[2], 10);
      const nextA = parseInt(pointMatch[3], 10);
      if (pointMatch[1] === '*') {
        homeTotalPoints += 1;
        homeRotations[homeSetterRot - 1].pointsFor += 1;
        awayRotations[awaySetterRot - 1].pointsAgainst += 1;
      } else {
        awayTotalPoints += 1;
        awayRotations[awaySetterRot - 1].pointsFor += 1;
        homeRotations[homeSetterRot - 1].pointsAgainst += 1;
      }
      homeScore = nextH;
      awayScore = nextA;
      setMaxPoints.set(currentSet, { h: Math.max(setMaxPoints.get(currentSet)?.h || 0, nextH), a: Math.max(setMaxPoints.get(currentSet)?.a || 0, nextA) });
      continue;
    }

    // Standard skill code: [*/a][01-99 or $$][S|R|E|A|B|D|F][hitType][grade]...
    const skillMatch = code.match(/^(\*|a)(\d{2}|\$\$)([SREABDF])(.)([#+!\-/=])/i);
    if (!skillMatch) continue;

    const side: TeamSide = skillMatch[1] === '*' ? 'HOME' : 'AWAY';
    const playerNumber = skillMatch[2] === '$$' ? 0 : parseInt(skillMatch[2], 10);
    const skill = skillMatch[3].toUpperCase() as SkillCode;
    const ballType = skillMatch[4];
    const grade = skillMatch[5] as GradeCode;

    // Optional zones in standard DV code (positions 9-12) or semicolon cols
    const startZone = code.length >= 10 && /[1-9]/.test(code[9]) ? code[9] : undefined;
    const endZone = code.length >= 11 && /[1-9]/.test(code[10]) ? code[10] : undefined;

    // Optional video timestamp in DV columns (usually col 12 or numeric seconds near end)
    let videoSeconds: number | null = null;
    for (const c of cols.slice(8)) {
      if (/^\d{1,5}$/.test(c.trim())) {
        const val = parseInt(c.trim(), 10);
        if (val > 0 && val < 20000) {
          videoSeconds = val;
          break;
        }
      }
    }

    const playersMap = side === 'HOME' ? homePlayersMap : awayPlayersMap;
    if (!playersMap.has(playerNumber)) {
      playersMap.set(
        playerNumber,
        createEmptyPlayer(
          playerNumber,
          playerNumber === 0 ? 'Squadra Avversaria ($$)' : `#${playerNumber}`
        )
      );
    }
    const player = playersMap.get(playerNumber)!;
    const rotIdx = (side === 'HOME' ? homeSetterRot : awaySetterRot) - 1;
    const rotStats = (side === 'HOME' ? homeRotations : awayRotations)[rotIdx];

    if (skill === 'S') {
      player.serve.total += 1;
      if (grade === '#') player.serve.ace += 1;
      if (grade === '=') player.serve.error += 1;
      if (endZone) {
        const zMap = side === 'HOME' ? homeServeZones : awayServeZones;
        zMap[endZone] = (zMap[endZone] || 0) + 1;
      }
    } else if (skill === 'R') {
      player.reception.total += 1;
      rotStats.recTotal += 1;
      if (grade === '#') {
        player.reception.perf += 1;
        player.reception.pos += 1;
        rotStats.recPos += 1;
      } else if (grade === '+') {
        player.reception.pos += 1;
        rotStats.recPos += 1;
      } else if (grade === '=') {
        player.reception.error += 1;
      }
    } else if (skill === 'A') {
      player.attack.total += 1;
      rotStats.attTotal += 1;
      if (grade === '#') {
        player.attack.kill += 1;
        rotStats.attKill += 1;
      } else if (grade === '=') {
        player.attack.error += 1;
        rotStats.attError += 1;
      } else if (grade === '/') {
        player.attack.blocked += 1;
        rotStats.attBlocked += 1;
      }
      if (endZone) {
        const zMap = side === 'HOME' ? homeAttackZones : awayAttackZones;
        zMap[endZone] = (zMap[endZone] || 0) + 1;
      }
    } else if (skill === 'B') {
      player.block.total += 1;
      if (grade === '#') player.block.kill += 1;
      if (grade === '+') player.block.touch += 1;
    } else if (skill === 'D') {
      player.dig.total += 1;
      if (grade === '#') player.dig.perf += 1;
      if (grade === '+') player.dig.pos += 1;
    }

    actions.push({
      idx: actions.length + 1,
      set: currentSet,
      homeScore,
      awayScore,
      side,
      playerNumber,
      playerName: player.name,
      skill,
      ballType,
      grade,
      startZone,
      endZone,
      rotation: side === 'HOME' ? homeSetterRot : awaySetterRot,
      videoSeconds,
      rawCode: code,
    });
  }

  // Fallback setsSummary if [3SET] was empty
  if (setsSummary.length === 0 && setMaxPoints.size > 0) {
    Array.from(setMaxPoints.entries())
      .sort((a, b) => a[0] - b[0])
      .forEach(([set, sc]) => {
        setsSummary.push({ set, homePoints: sc.h, awayPoints: sc.a });
      });
  }

  if (setsSummary.length > 0) {
    let calcH = 0;
    let calcA = 0;
    for (const s of setsSummary) {
      if (s.homePoints > s.awayPoints) calcH += 1;
      else if (s.awayPoints > s.homePoints) calcA += 1;
    }
    if (calcH + calcA >= homeSetsWon + awaySetsWon) {
      homeSetsWon = calcH;
      awaySetsWon = calcA;
    }
  }

  const buildTeamAggregate = (
    side: TeamSide,
    name: string,
    setsWon: number,
    totalPoints: number,
    playersMap: Map<number, ParsedPlayerStats>,
    rotations: RotationStats[],
    serveZones: Record<string, number>,
    attackTargetZones: Record<string, number>
  ): TeamAggregateStats => {
    const players = Array.from(playersMap.values())
      .map((p) => {
        finalizePlayer(p);
        return p;
      })
      .filter((p) => p.serve.total + p.reception.total + p.attack.total + p.block.total + p.dig.total > 0)
      .sort((a, b) => b.points - a.points || a.number - b.number);

    const sideActions = actions.filter((a) => a.side === side);

    // 1. Attack Distribution by startZone
    const distBuckets: Record<string, { label: string; total: number; kill: number; error: number; blocked: number }> = {
      Z4: { label: 'Banda (Z4)', total: 0, kill: 0, error: 0, blocked: 0 },
      Z3: { label: 'Centro (Z3)', total: 0, kill: 0, error: 0, blocked: 0 },
      Z2: { label: 'Opposto (Z2)', total: 0, kill: 0, error: 0, blocked: 0 },
      BACK: { label: '2ª Linea / Pipe', total: 0, kill: 0, error: 0, blocked: 0 },
    };

    // 2. Per-Set Breakdown
    const setMap = new Map<number, SetBreakdownItem>();
    const ensureSet = (s: number): SetBreakdownItem => {
      if (!setMap.has(s)) {
        setMap.set(s, {
          set: s,
          serveTotal: 0,
          serveAce: 0,
          serveError: 0,
          recTotal: 0,
          recPos: 0,
          recPerf: 0,
          recPosPct: 0,
          recPerfPct: 0,
          attTotal: 0,
          attKill: 0,
          attError: 0,
          attBlocked: 0,
          attKillPct: 0,
          attEffPct: 0,
          blockKill: 0,
        });
      }
      return setMap.get(s)!;
    };

    for (const a of sideActions) {
      const sb = ensureSet(a.set);
      if (a.skill === 'S') {
        sb.serveTotal += 1;
        if (a.grade === '#') sb.serveAce += 1;
        if (a.grade === '=') sb.serveError += 1;
      } else if (a.skill === 'R') {
        sb.recTotal += 1;
        if (a.grade === '#') {
          sb.recPerf += 1;
          sb.recPos += 1;
        } else if (a.grade === '+') {
          sb.recPos += 1;
        }
      } else if (a.skill === 'A') {
        sb.attTotal += 1;
        if (a.grade === '#') sb.attKill += 1;
        else if (a.grade === '=') sb.attError += 1;
        else if (a.grade === '/') sb.attBlocked += 1;

        let bKey = '';
        if (a.startZone === '4') bKey = 'Z4';
        else if (a.startZone === '3') bKey = 'Z3';
        else if (a.startZone === '2') bKey = 'Z2';
        else if (a.startZone && ['1', '5', '6', '7', '8', '9'].includes(a.startZone)) bKey = 'BACK';

        if (bKey) {
          distBuckets[bKey].total += 1;
          if (a.grade === '#') distBuckets[bKey].kill += 1;
          else if (a.grade === '=') distBuckets[bKey].error += 1;
          else if (a.grade === '/') distBuckets[bKey].blocked += 1;
        }
      } else if (a.skill === 'B' && a.grade === '#') {
        sb.blockKill += 1;
      }
    }

    const totalDistAttacks = Object.values(distBuckets).reduce((acc, b) => acc + b.total, 0);
    const attackDistribution: AttackDistributionItem[] = Object.entries(distBuckets).map(([key, b]) => ({
      key,
      label: b.label,
      total: b.total,
      pct: pct(b.total, totalDistAttacks),
      kill: b.kill,
      error: b.error,
      blocked: b.blocked,
      killPct: pct(b.kill, b.total),
      effPct: b.total ? Math.round(((b.kill - b.error - b.blocked) / b.total) * 1000) / 10 : 0,
    }));

    const setBreakdown: SetBreakdownItem[] = Array.from(setMap.values())
      .sort((a, b) => a.set - b.set)
      .map((sb) => ({
        ...sb,
        recPosPct: pct(sb.recPos, sb.recTotal),
        recPerfPct: pct(sb.recPerf, sb.recTotal),
        attKillPct: pct(sb.attKill, sb.attTotal),
        attEffPct: sb.attTotal
          ? Math.round(((sb.attKill - sb.attError - sb.attBlocked) / sb.attTotal) * 1000) / 10
          : 0,
      }));

    const agg: TeamAggregateStats = {
      name,
      setsWon,
      totalPoints,
      serve: { total: 0, ace: 0, error: 0 },
      reception: { total: 0, pos: 0, perf: 0, error: 0, posPct: 0, perfPct: 0 },
      attack: { total: 0, kill: 0, error: 0, blocked: 0, killPct: 0, effPct: 0 },
      block: { total: 0, kill: 0, touch: 0 },
      dig: { total: 0, pos: 0, perf: 0 },
      rotations: rotations.map((r) => ({
        ...r,
        recPosPct: pct(r.recPos, r.recTotal),
        attEffPct: r.attTotal
          ? Math.round(((r.attKill - r.attError - r.attBlocked) / r.attTotal) * 1000) / 10
          : 0,
      })),
      serveZones,
      attackTargetZones,
      attackDistribution,
      setBreakdown,
      players,
    };

    for (const p of players) {
      agg.serve.total += p.serve.total;
      agg.serve.ace += p.serve.ace;
      agg.serve.error += p.serve.error;
      agg.reception.total += p.reception.total;
      agg.reception.pos += p.reception.pos;
      agg.reception.perf += p.reception.perf;
      agg.reception.error += p.reception.error;
      agg.attack.total += p.attack.total;
      agg.attack.kill += p.attack.kill;
      agg.attack.error += p.attack.error;
      agg.attack.blocked += p.attack.blocked;
      agg.block.total += p.block.total;
      agg.block.kill += p.block.kill;
      agg.block.touch += p.block.touch;
      agg.dig.total += p.dig.total;
      agg.dig.pos += p.dig.pos;
      agg.dig.perf += p.dig.perf;
    }

    agg.reception.posPct = pct(agg.reception.pos, agg.reception.total);
    agg.reception.perfPct = pct(agg.reception.perf, agg.reception.total);
    agg.attack.killPct = pct(agg.attack.kill, agg.attack.total);
    agg.attack.effPct = agg.attack.total
      ? Math.round(((agg.attack.kill - agg.attack.error - agg.attack.blocked) / agg.attack.total) * 1000) / 10
      : 0;

    return agg;
  };

  return {
    homeTeam,
    awayTeam,
    matchDate,
    finalScore: `${homeSetsWon}-${awaySetsWon}`,
    setsSummary,
    home: buildTeamAggregate(
      'HOME',
      homeTeam,
      homeSetsWon,
      homeTotalPoints,
      homePlayersMap,
      homeRotations,
      homeServeZones,
      homeAttackZones
    ),
    away: buildTeamAggregate(
      'AWAY',
      awayTeam,
      awaySetsWon,
      awayTotalPoints,
      awayPlayersMap,
      awayRotations,
      awayServeZones,
      awayAttackZones
    ),
    actions,
  };
}
