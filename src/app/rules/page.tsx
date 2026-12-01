"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSettings } from "@/lib/data";
import { POINTS } from "@/lib/scoring";

const UPDATED = "December 1, 2026";

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const pts = (n: number) => `${n} point${n === 1 ? "" : "s"}`;

function Section({ id, n, title, children }: { id: string; n: number; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3">
      <h2 className="font-display text-2xl gilt">
        <span className="text-muted mr-2">{n}.</span>
        {title}
      </h2>
      <ol className="space-y-2.5">{children}</ol>
    </section>
  );
}

/** A numbered rule, so it can be pointed to: "Rule 5.1". */
function Rule({ n, children }: { n: string; children: ReactNode }) {
  return (
    <li id={`rule-${n}`} className="flex gap-3 scroll-mt-20">
      <span className="font-display text-sm text-gold shrink-0 w-9 pt-0.5">{n}</span>
      <div className="min-w-0 leading-relaxed">{children}</div>
    </li>
  );
}

export default function RulesPage() {
  const { data } = useSettings();
  const r = data.rules;

  const toc = [
    ["format", "The format"],
    ["team-rounds", "Rounds 1–3"],
    ["ctp", "Closest to the pin"],
    ["handicaps", "Handicaps and scoring"],
    ["seeding", "Seeding"],
    ["final", "Final round"],
    ["champions", "Champions"],
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl sm:text-4xl gilt">Official Rules</h1>
        <p className="text-muted">The 7th Annual Fast Saturday Invitational · Last updated {UPDATED}</p>
        <p className="text-sm">
          The leaderboard and the{" "}
          <Link href="/seeds" className="underline underline-offset-2 hover:text-gold">
            Seeds
          </Link>{" "}
          page apply these rules automatically, tiebreakers included.
        </p>
      </div>

      <nav className="bg-card border border-line rounded-xl p-4">
        <div className="text-xs uppercase tracking-wide text-muted font-semibold mb-2">Contents</div>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
          {toc.map(([id, label], i) => (
            <li key={id}>
              <a href={`#${id}`} className="hover:text-gold">
                <span className="text-muted mr-2">{i + 1}.</span>
                {label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <Section id="format" n={1} title="The format">
        <Rule n="1.1">Four teams of eight.</Rule>
        <Rule n="1.2">
          Rounds 1–3 are team matches: each team plays each of the other three teams once.
        </Rule>
        <Rule n="1.3">
          Round 4 is the final round. Players are grouped into four-man flights by their seed (Section 6), and the
          results count toward both the team competition and the individual title.
        </Rule>
      </Section>

      <Section id="team-rounds" n={2} title="Rounds 1–3: team matches">
        <Rule n="2.1">
          <b>Front 9: 2v2 matches, {pts(POINTS.front2v2)} each.</b> The format for each round (shamble, scramble,
          best ball and so on) is shown on the match.
        </Rule>
        <Rule n="2.2">
          <b>Back 9: 1v1 match play, {pts(POINTS.back1v1)} each.</b> Your back-nine opponent comes from your
          front-nine foursome.
        </Rule>
        <Rule n="2.3">No repeat partners and no repeat 1v1 opponents across rounds.</Rule>
        <Rule n="2.4">A halved match splits its points.</Rule>
        <Rule n="2.5">
          <b>Individual points.</b> You earn your share of every match you play: half of a 2v2 (
          {POINTS.front2v2 / 2} for a win, {POINTS.front2v2 / 4} for a halve) and all of a 1v1 ({POINTS.back1v1} for a
          win, {POINTS.back1v1 / 2} for a halve). These, plus closest to the pin, decide your seed.
        </Rule>
      </Section>

      <Section id="ctp" n={3} title="Closest to the pin">
        <Rule n="3.1">
          One closest-to-the-pin contest per day, worth {pts(POINTS.closestToPin)}: it counts toward the winner&apos;s
          individual total and his team&apos;s total.
        </Rule>
      </Section>

      <Section id="handicaps" n={4} title="Handicaps and scoring">
        <Rule n="4.1">
          Every match is net match play. Strokes come off the low man in the match, using each player&apos;s course
          handicap from his own tees. Nine-hole matches get half the 18-hole strokes.
        </Rule>
        <Rule n="4.2">
          Tees: handicap index 20 and up plays the forward set; 19 and lower plays the back set.
        </Rule>
        <Rule n="4.3">
          Handicap allowances:
          <ul className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5 text-sm">
            <li>1v1 match play: {pct(r.singlesPct)}</li>
            <li>2-man best ball: {pct(r.bestBallPct)}</li>
            <li>2-man shamble: {pct(r.shamblePct)}</li>
            <li>
              2-man scramble: {pct(r.scrambleWeights[0])} of the lower + {pct(r.scrambleWeights[1])} of the higher
            </li>
            <li>
              Pinehurst: {pct(r.pinehurstWeights[0])} of the lower + {pct(r.pinehurstWeights[1])} of the higher
            </li>
            <li>Half strokes: {r.rounding === "half" ? "allowed" : "rounded to whole strokes"}</li>
          </ul>
        </Rule>
        <Rule n="4.4">
          Only the result of each hole is recorded (won, lost or pushed), not the scores. Conceding a hole and giving
          putts are fine and keep the pace up; nobody has to hole out for a tiebreaker.
        </Rule>
      </Section>

      <Section id="seeding" n={5} title="Seeding after round 3">
        <Rule n="5.1">
          After round 3, each team is ranked 1–8. Players are ordered by the first of these that separates them:
          <ol className="mt-2 space-y-1.5 list-[lower-alpha] pl-5">
            <li>
              <b>Individual points</b> from rounds 1–3, closest to the pin included.
            </li>
            <li>
              <b>1v1 record</b> (a win counts 1, a halve ½). Points earned alongside a partner don&apos;t carry you
              ahead of someone who won his own matches.
            </li>
            <li>
              <b>Opponents&apos; 1v1 record:</b> the combined 1v1 record of your three opponents, not counting their
              matches against you. Beating players who won their other matches counts for more.
            </li>
            <li>
              <b>Strength of schedule:</b> the combined handicap index of your 1v1 opponents. Lower ranks higher. Going
              3-0 against a 6, a 10 and a 15 beats going 3-0 against a 25, a 26 and a 30. (If a player has no index on
              file, his course handicap for that course is used.)
            </li>
            <li>
              <b>Coin flip.</b>
            </li>
          </ol>
        </Rule>
        <Rule n="5.2">
          The same order ranks the players in each final-round flight against each other (e.g., the four #1 seeds,
          one from each team).
        </Rule>
        <Rule n="5.3">
          The website applies these automatically. The{" "}
          <Link href="/seeds" className="underline underline-offset-2 hover:text-gold">
            Seeds
          </Link>{" "}
          page shows which tiebreaker separated any two players who were level on points.
        </Rule>
      </Section>

      <Section id="final" n={6} title="Final round">
        <Rule n="6.1">
          <b>Flights.</b> All the #1 seeds play together, all the #2 seeds together, and so on through the #8s.
          Flight 1 is the championship flight.
        </Rule>
        <Rule n="6.2">
          <b>Front 9:</b> within each flight, #1 plays #4 and #2 plays #3 (flight ranking per Rule 5.2), 1v1 for{" "}
          {pts(POINTS.finalFront)}. A halved front 9 splits the points, and the higher-ranked player advances.
        </Rule>
        <Rule n="6.3">
          <b>Back 9:</b> the two front-9 winners play the flight final for {pts(POINTS.championship)}. The two front-9
          losers play a consolation match for {pts(POINTS.consolation)}. A halved match splits its points, except as in
          Rule 6.4.
        </Rule>
        <Rule n="6.4">
          <b>The individual championship can&apos;t be halved.</b> If the Flight 1 final is all square after the 18th hole, a
          playoff competition decides it (format announced on the day). The winner takes all{" "}
          {pts(POINTS.championship)} and the individual title. Flight 1 plays as the last group.
        </Rule>
        <Rule n="6.5">
          What each flight is worth to the teams, with no halves:
          <table className="mt-2 text-sm">
            <tbody>
              {[
                ["1st", "Won front 9 and the final", POINTS.finalFront + POINTS.championship],
                ["2nd", "Won front 9, lost the final", POINTS.finalFront],
                ["3rd", "Lost front 9, won the consolation", POINTS.consolation],
                ["4th", "Lost front 9 and the consolation", 0],
              ].map(([p, how, n]) => (
                <tr key={p as string} className="border-t border-line first:border-t-0">
                  <td className="pr-3 py-1 font-semibold">{p}</td>
                  <td className="pr-3 py-1 text-muted">{how}</td>
                  <td className="py-1 text-right font-semibold">{pts(n as number)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Rule>
      </Section>

      <Section id="champions" n={7} title="Champions">
        <Rule n="7.1">
          <b>Individual champion:</b> the winner of the Flight 1 final.
        </Rule>
        <Rule n="7.2">
          <b>Team champion:</b> the team with the most points after all four rounds (match points plus closest to the
          pin).
        </Rule>
        <Rule n="7.3">
          <b>Tied teams</b> are separated by where each team&apos;s #1 seed finished in Flight 1 (a 2nd beats a 3rd).
          If still level, by their #2 seed&apos;s finish in Flight 2, then #3 in Flight 3, and so on through Flight 8.
          If still level after that, a coin flip.
        </Rule>
      </Section>
    </div>
  );
}
