import { roundKind, type StoredMatch, type useEventData } from "./data";
import {
  buildBrackets,
  buildSeeding,
  computeMatch,
  individualStandings,
  POINTS,
  rankTeams,
  teamStandings,
  type Bonus,
  type CoinFlipNeeded,
  type MatchState,
} from "./scoring";

/** A stored match with its live state. */
export type LiveMatch = { match: StoredMatch; state: MatchState };

type EventData = ReturnType<typeof useEventData>;

/**
 * Everything derived from the live data: every match's state, team and individual
 * standings (closest to the pin included), seeds, flights and final-round brackets.
 */
export function computeTournament(d: EventData) {
  const computed: LiveMatch[] = d.matches
    .map((m) => {
      const course = d.coursesById[m.courseId];
      return course ? { match: m, state: computeMatch(m, course, d.playersById, d.rules, m.results ?? {}) } : null;
    })
    .filter((x): x is LiveMatch => !!x);

  const roundsById = Object.fromEntries(d.rounds.map((r) => [r.id, r]));
  const finalRound = d.rounds.find((r) => roundKind(r) === "final");
  const isSeedingRound = (roundId: string) => !!roundsById[roundId] && roundKind(roundsById[roundId]) === "team";

  const seedingPlayed = computed.filter((c) => isSeedingRound(c.match.roundId));
  const seedingCtp = d.rounds
    .filter((r) => roundKind(r) === "team" && r.closestToPin)
    .map((r) => r.closestToPin!);
  const allCtp = d.rounds.filter((r) => r.closestToPin).map((r) => r.closestToPin!);

  const teamIds = d.teams.map((t) => t.id);
  const roster = d.players.filter((p) => p.teamId && d.teamsById[p.teamId]);
  const seedingProgress = {
    final: seedingPlayed.filter((c) => c.state.final).length,
    total: seedingPlayed.length,
  };
  // Coin flips are only asked for once every seeding match is in.
  const seedingDone = seedingProgress.total > 0 && seedingProgress.final === seedingProgress.total;
  const seeding = buildSeeding(teamIds, roster, seedingPlayed, seedingCtp, d.coinFlips, { allowFlips: seedingDone });

  const finalPlayed = finalRound ? computed.filter((c) => c.match.roundId === finalRound.id) : [];
  const brackets = buildBrackets(finalPlayed);

  const playerBonuses: Bonus[] = allCtp.map((id) => ({ id, points: POINTS.closestToPin }));
  const teamBonuses: Bonus[] = allCtp
    .map((id) => d.playersById[id]?.teamId)
    .filter((t): t is string => !!t)
    .map((id) => ({ id, points: POINTS.closestToPin }));

  const standings = teamStandings(teamIds, computed, teamBonuses);
  const teamRanking = rankTeams(standings, brackets, d.playersById, d.coinFlips, (id) => d.teamsById[id]?.name ?? id);
  const individual = individualStandings(computed, playerBonuses);

  return {
    computed,
    finalRound,
    seeding,
    seedingProgress,
    seedingDone,
    brackets,
    teamRanking,
    individual,
    /** Every tie that needs a coin flip right now. */
    flips: [...seeding.flips, ...teamRanking.flips],
  };
}

export type Tournament = ReturnType<typeof computeTournament>;

/** Plain-English description of a tie waiting on a coin flip. */
export function describeFlip(flip: CoinFlipNeeded, d: EventData): { title: string; names: Record<string, string> } {
  if (flip.context === "teams") {
    return {
      title: "Team standings",
      names: Object.fromEntries(flip.ids.map((id) => [id, d.teamsById[id]?.name ?? "?"])),
    };
  }
  const names = Object.fromEntries(flip.ids.map((id) => [id, d.playersById[id]?.name ?? "?"]));
  if (flip.context.startsWith("flight:")) {
    const seed = flip.context.slice("flight:".length);
    return { title: `Flight ${seed} order (the #${seed} seeds)`, names };
  }
  const teamId = flip.context.slice("team:".length);
  return { title: `${d.teamsById[teamId]?.name ?? "Team"} seeding`, names };
}
