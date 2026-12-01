import { POINTS } from "./format";
import { rankWithTiebreaks, type CoinFlips, type Played, type Seeding, type Step } from "./seeding";
import type { Standing } from "./standings";
import type { Match, MatchSide, Player, Side } from "./types";

// ───────────────────────────── Final-round brackets ─────────────────────────────

export interface Entrant {
  playerId: string;
  teamId: string;
  /** Rank within the flight, 1 = best. */
  rank: number;
}

export interface FlightBracket {
  flight: number;
  fronts: Played[];
  championship?: Played;
  consolation?: Played;
  /** Set once both front-9 matches are final: who plays in which back-9 match. */
  advance?: { championship: [Entrant, Entrant]; consolation: [Entrant, Entrant] };
  /** playerId → finishing place in the flight (1–4). Halved back-9 matches share a place. */
  placements: Record<string, number>;
  /** Every match in the flight is final. */
  complete: boolean;
}

const entrant = (match: Match, side: Side): Entrant => ({
  playerId: match.sides[side].playerIds[0],
  teamId: match.sides[side].teamId,
  rank: match.final?.ranks[side] ?? 99,
});

/** Front-9 winner and loser. A halved front 9 sends the higher-ranked player through. */
export function frontOutcome({ match, state }: Played): { winner: Entrant; loser: Entrant } | null {
  if (!state.final) return null;
  const a = entrant(match, "A");
  const b = entrant(match, "B");
  if (state.result === "A") return { winner: a, loser: b };
  if (state.result === "B") return { winner: b, loser: a };
  return a.rank <= b.rank ? { winner: a, loser: b } : { winner: b, loser: a };
}

function placeBack(played: Played | undefined, first: number, out: Record<string, number>) {
  if (!played?.state.final) return;
  const { match, state } = played;
  const a = match.sides.A.playerIds[0];
  const b = match.sides.B.playerIds[0];
  if (state.result === "halved") out[a] = out[b] = first;
  else {
    out[state.result === "A" ? a : b] = first;
    out[state.result === "A" ? b : a] = first + 1;
  }
}

/** Group the final round's matches into one bracket per flight. */
export function buildBrackets(finalRound: Played[]): FlightBracket[] {
  const flights = new Map<number, FlightBracket>();
  for (const p of finalRound) {
    const info = p.match.final;
    if (!info) continue;
    const b = flights.get(info.flight) ?? { flight: info.flight, fronts: [], placements: {}, complete: false };
    if (info.stage === "front") b.fronts.push(p);
    else if (info.stage === "championship") b.championship = p;
    else b.consolation = p;
    flights.set(info.flight, b);
  }

  for (const b of flights.values()) {
    b.fronts.sort((x, y) => (x.match.final?.ranks.A ?? 0) - (y.match.final?.ranks.A ?? 0));
    const outcomes = b.fronts.map(frontOutcome);
    if (b.fronts.length === 2 && outcomes.every(Boolean)) {
      const [o1, o2] = outcomes as { winner: Entrant; loser: Entrant }[];
      const byRank = (x: Entrant, y: Entrant): [Entrant, Entrant] => (x.rank <= y.rank ? [x, y] : [y, x]);
      b.advance = { championship: byRank(o1.winner, o2.winner), consolation: byRank(o1.loser, o2.loser) };
    }
    placeBack(b.championship, 1, b.placements);
    placeBack(b.consolation, 3, b.placements);
    b.complete =
      b.fronts.length === 2 &&
      b.fronts.every((f) => f.state.final) &&
      !!b.championship?.state.final &&
      !!b.consolation?.state.final;
  }
  return [...flights.values()].sort((x, y) => x.flight - y.flight);
}

// ───────────────────────────── Building the final-round matches ─────────────────────────────

type NewMatch = Omit<Match, "courseId" | "roundId"> & { roundId: string; courseId: string };

const side = (players: Record<string, Player>, playerId: string): MatchSide => ({
  teamId: players[playerId]?.teamId ?? "",
  playerIds: [playerId],
});

/** Front-9 matches for every flight, from the seeding: best vs worst, the middle two together. */
export function buildFinalFronts(
  seeding: Seeding,
  round: { id: string; courseId: string },
  players: Record<string, Player>,
): NewMatch[] {
  const out: NewMatch[] = [];
  for (const flight of seeding.flights) {
    const rankOf = (id: string) => flight.rows.findIndex((r) => r.item.id === id) + 1;
    flight.pairings.forEach(([hi, lo], i) => {
      out.push({
        id: `${round.id}-f${flight.seed}-front${i + 1}`,
        roundId: round.id,
        courseId: round.courseId,
        format: "singles",
        segment: "front",
        points: POINTS.finalFront,
        sides: { A: side(players, hi), B: side(players, lo) },
        final: { flight: flight.seed, stage: "front", ranks: { A: rankOf(hi), B: rankOf(lo) } },
      });
    });
  }
  return out;
}

/** The back-9 final and consolation for a flight whose front 9s are done. */
export function buildBackNine(
  bracket: FlightBracket,
  round: { id: string; courseId: string },
  players: Record<string, Player>,
): NewMatch[] {
  if (!bracket.advance) return [];
  const make = (stage: "championship" | "consolation", [hi, lo]: [Entrant, Entrant]): NewMatch => ({
    id: `${round.id}-f${bracket.flight}-${stage}`,
    roundId: round.id,
    courseId: round.courseId,
    format: "singles",
    segment: "back",
    points: stage === "championship" ? POINTS.championship : POINTS.consolation,
    sides: { A: side(players, hi.playerId), B: side(players, lo.playerId) },
    final: { flight: bracket.flight, stage, ranks: { A: hi.rank, B: lo.rank } },
    // The individual championship can't be halved: it goes to a playoff, winner takes all.
    ...(stage === "championship" && bracket.flight === 1 ? { requiresWinner: true } : {}),
  });
  return [make("championship", bracket.advance.championship), make("consolation", bracket.advance.consolation)];
}

// ───────────────────────────── Team standings with the final-round tiebreak ─────────────────────────────

export interface TeamRow extends Standing {
  /** Finishing place of this team's player in each flight (index 0 = flight 1). */
  finishes: (number | undefined)[];
}

/**
 * Team points first. Level teams are split by how their #1 seed finished in the
 * championship flight, then their #2 seed in flight 2, and so on, then a coin flip.
 */
export function rankTeams(
  standings: Standing[],
  brackets: FlightBracket[],
  players: Record<string, Player>,
  coinFlips: CoinFlips,
  teamName: (id: string) => string,
) {
  const flights = brackets.map((b) => b.flight).sort((a, b) => a - b);
  const rows: TeamRow[] = standings.map((s) => ({
    ...s,
    finishes: flights.map((f) => {
      const b = brackets.find((x) => x.flight === f)!;
      const pid = Object.keys(b.placements).find((id) => players[id]?.teamId === s.id);
      return pid ? b.placements[pid] : undefined;
    }),
  }));
  const steps: Step<TeamRow>[] = [
    { label: "Team points", value: (r) => r.points, higherIsBetter: true },
    ...flights.map((f, i) => ({
      label: `#${f} seed's final-round finish`,
      value: (r: TeamRow) => r.finishes[i] ?? 99,
      higherIsBetter: false,
    })),
  ];
  // Only ask for a coin flip once the whole final round is in.
  const done = brackets.length > 0 && brackets.every((b) => b.complete);
  return rankWithTiebreaks(rows, steps, "teams", coinFlips, { allowFlips: done, nameOf: (r) => teamName(r.id) });
}
