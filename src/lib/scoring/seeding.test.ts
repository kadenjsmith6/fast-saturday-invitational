import { describe, expect, it } from "vitest";
import {
  buildBackNine,
  buildBrackets,
  buildFinalFronts,
  buildSeeding,
  coinFlipKey,
  computeMatch,
  DEFAULT_RULES,
  rankTeams,
  seedStats,
  teamStandings,
  type Course,
  type Match,
  type MatchResults,
  type Played,
  type Player,
  type Side,
} from "./index";

const course: Course = {
  id: "c",
  name: "Test",
  holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, hcp: i + 1 })),
};

const player = (id: string, teamId: string, index = 10): Player => ({
  id,
  name: id,
  teamId,
  index,
  courseHandicaps: { c: index },
});

type Result = Side | "halved";

function results(segment: Match["segment"], r: Result): MatchResults {
  const start = segment === "back" ? 10 : 1;
  const holes = Array.from({ length: 9 }, (_, i) => start + i);
  if (r === "halved") return Object.fromEntries(holes.map((h) => [h, "push"])) as MatchResults;
  return Object.fromEntries(holes.slice(0, 5).map((h) => [h, r])) as MatchResults; // 5 & 4
}

let n = 0;
function play(
  players: Record<string, Player>,
  a: string[],
  b: string[],
  r: Result,
  over: Partial<Match> = {},
): Played {
  const segment = over.segment ?? (a.length === 1 ? "back" : "front");
  const match: Match = {
    id: `m${n++}`,
    roundId: "r",
    courseId: "c",
    format: a.length === 1 ? "singles" : "bestBall",
    segment,
    points: 2,
    sides: {
      A: { teamId: players[a[0]].teamId!, playerIds: a },
      B: { teamId: players[b[0]].teamId!, playerIds: b },
    },
    ...over,
  };
  return { match, state: computeMatch(match, course, players, DEFAULT_RULES, results(segment, r)) };
}

const byId = (list: Player[]) => Object.fromEntries(list.map((p) => [p.id, p]));

describe("seeding stats", () => {
  const ps = byId([player("a1", "A"), player("a2", "A"), player("b1", "B", 4), player("b2", "B", 20)]);

  it("splits 2v2 points between partners, adds closest to the pin, tracks the 1v1 record", () => {
    const played = [
      play(ps, ["a1", "a2"], ["b1", "b2"], "A"), // 1 each to a1, a2
      play(ps, ["a1"], ["b1"], "halved"), // 1 each
      play(ps, ["a2"], ["b2"], "B"),
    ];
    const s = seedStats(Object.values(ps), played, ["a2"]);
    expect(s.a1.points).toBe(2);
    expect(s.a2.points).toBe(2); // 1 from the 2v2 + 1 closest to the pin
    expect(s.a1.singles).toEqual({ wins: 0, losses: 0, halves: 1, played: 1 });
    expect(s.a1.singlesRecord).toBe(0.5);
    expect(s.b2.singlesRecord).toBe(1);
    expect(s.a1.oppHandicap).toBe(4);
  });

  it("leaves an opponent's match against you out of his record", () => {
    const more = byId([...Object.values(ps), player("c1", "C")]);
    const played = [
      play(more, ["a1"], ["b1"], "B"), // b1 beat a1: doesn't count toward a1's opponents' record
      play(more, ["b1"], ["c1"], "A"), // b1 beat c1: does
    ];
    const s = seedStats(Object.values(more), played, []);
    expect(s.a1.oppRecord).toBe(1);
    expect(s.c1.oppRecord).toBe(1);
  });

  it("ignores matches that aren't finished", () => {
    const m = play(ps, ["a1"], ["b1"], "A");
    const unfinished: Played = { match: m.match, state: { ...m.state, final: false } };
    expect(seedStats(Object.values(ps), [unfinished], []).a1.points).toBe(0);
  });
});

describe("tiebreakers within a team", () => {
  it("a better 1v1 record beats the same points earned with a partner", () => {
    // Both end on 2 points: k won his 1v1, j won two 2v2s with his partner.
    const ps = byId([player("k", "T"), player("j", "T"), player("p", "T"), player("o1", "O"), player("o2", "O")]);
    const played = [
      play(ps, ["k"], ["o1"], "A"), // k: 2
      play(ps, ["j", "p"], ["o1", "o2"], "A"), // j: 1
      play(ps, ["j", "p"], ["o1", "o2"], "A"), // j: 2
    ];
    const seeding = buildSeeding(["T", "O"], Object.values(ps), played, [], {});
    const team = seeding.teams.find((t) => t.teamId === "T")!;
    expect(team.rows.map((r) => r.item.id).slice(0, 2)).toEqual(["k", "j"]);
    expect(team.rows[1].decidedBy).toBe("1v1 record");
  });

  it("3-0 against low handicaps beats 3-0 against high handicaps", () => {
    const ps = byId([
      player("me", "T"),
      player("him", "T"),
      ...[30, 25, 26].map((h, i) => player(`easy${i}`, "O", h)),
      ...[6, 10, 15].map((h, i) => player(`hard${i}`, "O", h)),
    ]);
    const played = [
      ...[0, 1, 2].map((i) => play(ps, ["me"], [`easy${i}`], "A")),
      ...[0, 1, 2].map((i) => play(ps, ["him"], [`hard${i}`], "A")),
    ];
    const team = buildSeeding(["T", "O"], Object.values(ps), played, [], {}).teams[0];
    expect(team.rows.map((r) => r.item.id)).toEqual(["him", "me"]);
    expect(team.rows[1].decidedBy).toBe("Opponents' combined handicap");
  });

  it("flags a dead tie for a coin flip, then uses the saved flip", () => {
    const ps = byId([player("x", "T"), player("y", "T")]);
    const first = buildSeeding(["T"], Object.values(ps), [], [], {});
    expect(first.flips).toEqual([{ key: coinFlipKey("team:T", ["x", "y"]), context: "team:T", ids: ["x", "y"] }]);
    expect(first.teams[0].rows[1].tiedAbove).toBe(true);

    const flipped = buildSeeding(["T"], Object.values(ps), [], [], { [coinFlipKey("team:T", ["x", "y"])]: ["y", "x"] });
    expect(flipped.flips).toEqual([]);
    expect(flipped.teams[0].rows.map((r) => r.item.id)).toEqual(["y", "x"]);
    expect(flipped.teams[0].rows[1].decidedBy).toBe("Coin flip");
  });
});

describe("flights and the final round", () => {
  // Four teams of two. Each team's first player has the better week, by a different amount.
  const ps = byId(
    ["A", "B", "C", "D"].flatMap((t, i) => [player(`${t}1`, t, 5 + i), player(`${t}2`, t, 20 + i)]),
  );
  const played = [
    play(ps, ["A1"], ["B2"], "A"),
    play(ps, ["A1"], ["C2"], "A"),
    play(ps, ["A1"], ["D2"], "A"),
    play(ps, ["B1"], ["C2"], "A"),
    play(ps, ["B1"], ["D2"], "A"),
    play(ps, ["C1"], ["D2"], "A"),
    play(ps, ["D1"], ["C2"], "halved"),
  ];
  const seeding = buildSeeding(["A", "B", "C", "D"], Object.values(ps), played, [], {});

  it("ranks each seed across teams and pairs 1v4, 2v3", () => {
    const f1 = seeding.flights[0];
    expect(f1.rows.map((r) => r.item.id)).toEqual(["A1", "B1", "C1", "D1"]);
    expect(f1.pairings).toEqual([
      ["A1", "D1"],
      ["B1", "C1"],
    ]);
  });

  const round = { id: "final", courseId: "c" };
  const fronts = buildFinalFronts(seeding, round, ps);

  it("builds two front-9 matches per flight with the flight ranks frozen in", () => {
    expect(fronts).toHaveLength(4);
    expect(fronts[0]).toMatchObject({
      id: "final-f1-front1",
      points: 2,
      final: { flight: 1, stage: "front", ranks: { A: 1, B: 4 } },
    });
  });

  const score = (m: Match, r: Result, playoffWinner?: Side): Played => {
    const match = playoffWinner ? { ...m, playoffWinner } : m;
    return { match, state: computeMatch(match, course, ps, DEFAULT_RULES, results(m.segment, r)) };
  };

  it("a halved front 9 splits the points and sends the higher seed through", () => {
    const [f1a, f1b] = fronts.filter((m) => m.final!.flight === 1);
    const brackets = buildBrackets([score(f1a, "halved"), score(f1b, "B")]);
    expect(brackets[0].fronts[0].state.points).toEqual({ A: 1, B: 1 });
    expect(brackets[0].advance?.championship.map((e) => e.playerId)).toEqual(["A1", "C1"]);
    expect(brackets[0].advance?.consolation.map((e) => e.playerId)).toEqual(["B1", "D1"]);
  });

  it("the individual championship can't be halved: playoff, winner takes all 4", () => {
    const [f1a, f1b] = fronts.filter((m) => m.final!.flight === 1);
    const bracket = buildBrackets([score(f1a, "A"), score(f1b, "A")])[0];
    const [champ, cons] = buildBackNine(bracket, round, ps);
    expect(champ).toMatchObject({ points: 4, requiresWinner: true, sides: { A: { playerIds: ["A1"] } } });
    expect(cons).toMatchObject({ points: 1 });
    expect(cons.requiresWinner).toBeUndefined();

    const allSquare = score(champ, "halved");
    expect(allSquare.state.final).toBe(false);
    expect(allSquare.state.awaitingPlayoff).toBe(true);
    expect(allSquare.state.label).toBe("Playoff");
    expect(allSquare.state.points).toEqual({ A: 0, B: 0 });

    const decided = score(champ, "halved", "B");
    expect(decided.state.final).toBe(true);
    expect(decided.state.points).toEqual({ A: 0, B: 4 });

    const done = buildBrackets([score(f1a, "A"), score(f1b, "A"), decided, score(cons, "halved")])[0];
    expect(done.placements).toEqual({ B1: 1, A1: 2, D1: 3, C1: 3 });
    expect(done.complete).toBe(true);
  });

  it("other flights' back-9 finals split on a halve", () => {
    const [f2a, f2b] = fronts.filter((m) => m.final!.flight === 2);
    const bracket = buildBrackets([score(f2a, "A"), score(f2b, "A")])[0];
    const [champ] = buildBackNine(bracket, round, ps);
    expect(champ.requiresWinner).toBeUndefined();
    expect(score(champ, "halved").state.points).toEqual({ A: 2, B: 2 });
  });

  it("level teams are split by their #1 seed's finish, and only flip once everything is in", () => {
    const f1 = fronts.filter((m) => m.final!.flight === 1);
    const f2 = fronts.filter((m) => m.final!.flight === 2);
    const b1 = buildBrackets([score(f1[0], "A"), score(f1[1], "A")])[0]; // A1 and B1 through
    const [c1, k1] = buildBackNine(b1, round, ps);
    const b2 = buildBrackets([score(f2[0], "A"), score(f2[1], "A")])[0];
    const [c2, k2] = buildBackNine(b2, round, ps);
    const final = [
      score(f1[0], "A"),
      score(f1[1], "A"),
      score(c1, "B"), // B1 wins the title
      score(k1, "A"),
      score(f2[0], "A"),
      score(f2[1], "A"),
      score(c2, "A"),
      score(k2, "A"),
    ];
    const brackets = buildBrackets(final);
    // Pretend A and B are level on team points.
    const standings = teamStandings(["A", "B", "C", "D"], []).map((s) =>
      s.id === "A" || s.id === "B" ? { ...s, points: 30 } : s,
    );
    const ranked = rankTeams(standings, brackets, ps, {}, (id) => id);
    expect(ranked.rows.map((r) => r.item.id).slice(0, 2)).toEqual(["B", "A"]);
    expect(ranked.rows[1].decidedBy).toBe("#1 seed's final-round finish");

    // Mid-round, ties are shown but no coin flip is asked for.
    const partial = rankTeams(teamStandings(["A", "B"], []), buildBrackets(final.slice(0, 2)), ps, {}, (id) => id);
    expect(partial.flips).toEqual([]);
    expect(partial.rows[1].tiedAbove).toBe(true);
  });
});
