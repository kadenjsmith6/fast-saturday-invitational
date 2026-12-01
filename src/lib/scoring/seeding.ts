import { POINTS } from "./format";
import type { MatchState } from "./match";
import type { Match, Player, Side } from "./types";

export type Played = { match: Match; state: MatchState };

// ───────────────────────────── Ranking with tiebreakers ─────────────────────────────

/** One rule in a tiebreak order. */
export interface Step<T> {
  label: string;
  value: (item: T) => number;
  higherIsBetter: boolean;
}

export interface RankedRow<T> {
  item: T;
  /** Position, 1 = best. Unresolved ties still get separate positions; see tiedAbove. */
  rank: number;
  /** Which rule put this row below the one above it. Undefined for the top row. */
  decidedBy?: string;
  /** Still level with the row above on every rule, and no coin flip recorded yet. */
  tiedAbove: boolean;
}

/** A tie that only a coin flip can settle. The key is what the result is saved under. */
export interface CoinFlipNeeded {
  key: string;
  context: string;
  ids: string[];
}

/** Saved coin flips: key → ids in the order they finished (winner first). */
export type CoinFlips = Record<string, string[]>;

export const COIN_FLIP = "Coin flip";

const EPS = 1e-6;

/** Key a coin flip by who is tied, so a stale flip never applies to a different tie. */
export const coinFlipKey = (context: string, ids: string[]) => `${context}|${[...ids].sort().join(",")}`;

function compare<T>(a: T, b: T, steps: Step<T>[]): { diff: number; step?: Step<T> } {
  for (const step of steps) {
    const d = step.value(a) - step.value(b);
    if (Math.abs(d) > EPS) return { diff: step.higherIsBetter ? -d : d, step };
  }
  return { diff: 0 };
}

/**
 * Sort by the steps in order. Anything level on every step is a tie: it's settled
 * by a saved coin flip if there is one, otherwise it's flagged (when flips are allowed).
 */
export function rankWithTiebreaks<T extends { id: string }>(
  items: T[],
  steps: Step<T>[],
  context: string,
  coinFlips: CoinFlips,
  opts: { allowFlips?: boolean; nameOf?: (item: T) => string } = {},
): { rows: RankedRow<T>[]; flips: CoinFlipNeeded[] } {
  const { allowFlips = true, nameOf = (t) => t.id } = opts;
  const sorted = [...items].sort((a, b) => compare(a, b, steps).diff || nameOf(a).localeCompare(nameOf(b)));

  // Group runs that are level on every step.
  const groups: T[][] = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (last && compare(last[0], item, steps).diff === 0) last.push(item);
    else groups.push([item]);
  }

  const rows: RankedRow<T>[] = [];
  const flips: CoinFlipNeeded[] = [];
  for (const group of groups) {
    let ordered = group;
    let settled = group.length === 1;
    if (group.length > 1) {
      const ids = group.map((g) => g.id);
      const key = coinFlipKey(context, ids);
      const saved = coinFlips[key];
      if (saved && saved.length === ids.length && ids.every((id) => saved.includes(id))) {
        ordered = [...group].sort((a, b) => saved.indexOf(a.id) - saved.indexOf(b.id));
        settled = true;
      } else if (allowFlips) {
        flips.push({ key, context, ids });
      }
    }
    ordered.forEach((item, i) => {
      const above = rows[rows.length - 1];
      let decidedBy: string | undefined;
      if (above && i === 0) decidedBy = compare(above.item, item, steps).step?.label;
      else if (above && settled) decidedBy = COIN_FLIP;
      rows.push({ item, rank: rows.length + 1, decidedBy, tiedAbove: i > 0 && !settled });
    });
  }
  return { rows, flips };
}

// ───────────────────────────── Seeding after rounds 1–3 ─────────────────────────────

export interface SeedStats {
  id: string;
  name: string;
  teamId?: string;
  /** Individual points: match points (a 2v2 is split between partners) plus closest to the pin. */
  points: number;
  closestToPin: number;
  singles: { wins: number; losses: number; halves: number; played: number };
  /** 1v1 record as a number: a win counts 1, a halve ½. */
  singlesRecord: number;
  /** Opponents' combined 1v1 record, not counting their matches against this player. */
  oppRecord: number;
  /** Combined handicap of 1v1 opponents. Lower means a tougher schedule. */
  oppHandicap: number;
  /** 1v1 opponents, in the order played. */
  opponents: string[];
}

/** The tiebreak order for seeding, within a team and across teams in a flight. */
export const SEEDING_STEPS: Step<SeedStats>[] = [
  { label: "Individual points", value: (s) => s.points, higherIsBetter: true },
  { label: "1v1 record", value: (s) => s.singlesRecord, higherIsBetter: true },
  { label: "Opponents' 1v1 record", value: (s) => s.oppRecord, higherIsBetter: true },
  { label: "Opponents' combined handicap", value: (s) => s.oppHandicap, higherIsBetter: false },
];

/** The handicap used for strength of schedule: the index, or the course handicap if no index is set. */
export function scheduleHandicap(player: Player | undefined, courseId: string): number {
  if (!player) return 0;
  return player.index ?? player.courseHandicaps?.[courseId] ?? 0;
}

const isSingles = (m: Match) =>
  m.format === "singles" && m.sides.A.playerIds.length === 1 && m.sides.B.playerIds.length === 1;

const recordValue = (state: MatchState, side: Side) =>
  state.result === side ? 1 : state.result === "halved" ? 0.5 : 0;

/** Seeding stats for everyone on a team. Only finished matches count. */
export function seedStats(
  players: Player[],
  played: Played[],
  closestToPinWinners: string[],
): Record<string, SeedStats> {
  const stats: Record<string, SeedStats> = {};
  for (const p of players) {
    stats[p.id] = {
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      points: 0,
      closestToPin: 0,
      singles: { wins: 0, losses: 0, halves: 0, played: 0 },
      singlesRecord: 0,
      oppRecord: 0,
      oppHandicap: 0,
      opponents: [],
    };
  }
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  // Each player's 1v1 results: [opponent, value] so we can leave out matches against a given player.
  const singlesLog: Record<string, { opp: string; value: number }[]> = {};

  for (const { match, state } of played) {
    if (!state.final) continue;
    for (const side of ["A", "B"] as Side[]) {
      const ids = match.sides[side].playerIds;
      for (const id of ids) if (stats[id]) stats[id].points += state.points[side] / ids.length;
    }
    if (!isSingles(match)) continue;
    const a = match.sides.A.playerIds[0];
    const b = match.sides.B.playerIds[0];
    for (const [me, opp, side] of [
      [a, b, "A"],
      [b, a, "B"],
    ] as [string, string, Side][]) {
      const value = recordValue(state, side);
      (singlesLog[me] ??= []).push({ opp, value });
      const s = stats[me];
      if (!s) continue;
      s.singles.played++;
      if (state.result === "halved") s.singles.halves++;
      else if (state.result === side) s.singles.wins++;
      else s.singles.losses++;
      s.singlesRecord += value;
      s.oppHandicap += scheduleHandicap(byId[opp], match.courseId);
      s.opponents.push(opp);
    }
  }

  for (const id of closestToPinWinners) {
    if (!stats[id]) continue;
    stats[id].closestToPin++;
    stats[id].points += POINTS.closestToPin;
  }

  for (const s of Object.values(stats)) {
    for (const opp of new Set(s.opponents)) {
      s.oppRecord += (singlesLog[opp] ?? []).filter((r) => r.opp !== s.id).reduce((t, r) => t + r.value, 0);
    }
  }
  return stats;
}

export interface Flight {
  /** Everyone seeded this number on his team. */
  seed: number;
  rows: RankedRow<SeedStats>[];
  /** Front-9 pairings, best vs worst inward: [higher-ranked id, lower-ranked id]. */
  pairings: [string, string][];
}

export interface Seeding {
  teams: { teamId: string; rows: RankedRow<SeedStats>[] }[];
  flights: Flight[];
  flips: CoinFlipNeeded[];
}

/**
 * Rank every team 1–N, then rank each seed number across teams into a flight.
 * Pass allowFlips: false while rounds are still being played, so early ties
 * (everyone on 0) don't ask for coin flips.
 */
export function buildSeeding(
  teamIds: string[],
  players: Player[],
  played: Played[],
  closestToPinWinners: string[],
  coinFlips: CoinFlips,
  { allowFlips = true }: { allowFlips?: boolean } = {},
): Seeding {
  const stats = seedStats(players, played, closestToPinWinners);
  const nameOf = (s: SeedStats) => s.name;
  const flips: CoinFlipNeeded[] = [];

  const teams = teamIds.map((teamId) => {
    const roster = Object.values(stats).filter((s) => s.teamId === teamId);
    const ranked = rankWithTiebreaks(roster, SEEDING_STEPS, `team:${teamId}`, coinFlips, { nameOf, allowFlips });
    flips.push(...ranked.flips);
    return { teamId, rows: ranked.rows };
  });

  const deepest = Math.max(0, ...teams.map((t) => t.rows.length));
  const flights: Flight[] = [];
  for (let seed = 1; seed <= deepest; seed++) {
    const members = teams.map((t) => t.rows[seed - 1]?.item).filter((s): s is SeedStats => !!s);
    const ranked = rankWithTiebreaks(members, SEEDING_STEPS, `flight:${seed}`, coinFlips, { nameOf, allowFlips });
    flips.push(...ranked.flips);
    const ids = ranked.rows.map((r) => r.item.id);
    const pairings: [string, string][] = [];
    for (let i = 0; i < Math.floor(ids.length / 2); i++) pairings.push([ids[i], ids[ids.length - 1 - i]]);
    flights.push({ seed, rows: ranked.rows, pairings });
  }

  return { teams, flights, flips };
}
