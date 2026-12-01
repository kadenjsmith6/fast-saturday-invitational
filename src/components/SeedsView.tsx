"use client";

import Link from "next/link";
import { useState } from "react";
import MatchCard from "@/components/MatchCard";
import { Card, Status } from "@/components/ui";
import type { useEventData } from "@/lib/data";
import { COIN_FLIP, type FlightBracket, type RankedRow, type SeedStats } from "@/lib/scoring";
import { computeTournament, describeFlip } from "@/lib/tournament";

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
const record = (s: SeedStats) => `${s.singles.wins}-${s.singles.losses}-${s.singles.halves}`;
const place = (n: number) => ["", "1st", "2nd", "3rd", "4th"][n] ?? `${n}th`;

/** Why this row sits below the one above it, in a few words. */
function Note({ row }: { row: RankedRow<SeedStats> }) {
  if (row.tiedAbove) return <div className="text-xs text-gold font-semibold">Tied with the player above · coin flip</div>;
  if (!row.decidedBy || row.decidedBy === "Individual points") return null;
  return (
    <div className="text-xs text-muted">
      {row.decidedBy === COIN_FLIP ? "Behind on a coin flip" : `Level on points, behind on ${row.decidedBy.toLowerCase()}`}
    </div>
  );
}

type EventData = ReturnType<typeof useEventData>;

export default function SeedsView({ d }: { d: EventData }) {
  const t = computeTournament(d);
  const [view, setView] = useState<"teams" | "flights">(t.brackets.length ? "flights" : "teams");
  const { final, total } = t.seedingProgress;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl gilt">Seeds</h1>
        <p className="text-sm text-muted">
          Each team ranked 1–8 after rounds 1–3, then each seed number ranked across teams into a final-round flight.{" "}
          <Link href="/rules#seeding" className="underline underline-offset-2 hover:text-gold">
            How the tiebreakers work
          </Link>
        </p>
      </div>
      <Status loading={d.loading} error={d.error} />

      {!d.loading && (
        <div
          className={`text-sm rounded-lg px-3 py-2 ${t.seedingDone ? "bg-pine/40 text-ink" : "bg-sand-2 text-ink"}`}
        >
          {total === 0
            ? "No team-round matches yet. Seeds fill in as matches finish."
            : t.seedingDone
              ? "Seeds are set: every team-round match is final."
              : `Provisional: ${final} of ${total} team-round matches are final. Seeds move as results come in.`}
        </div>
      )}

      {t.flips.length > 0 && (
        <div className="space-y-2">
          {t.flips.map((f) => {
            const { title, names } = describeFlip(f, d);
            return (
              <div key={f.key} className="text-sm rounded-lg px-3 py-2 border border-gold bg-gold/10">
                <span className="font-semibold text-gold">Coin flip needed · {title}: </span>
                {f.ids.map((id) => names[id]).join(" vs ")} are level on every tiebreaker. The commissioner records
                the flip.
              </div>
            );
          })}
        </div>
      )}

      <div className="flex gap-1">
        {(["teams", "flights"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`px-4 py-1.5 rounded-md font-semibold ${view === v ? "bg-gold text-card" : "bg-sand-2 text-ink"}`}
          >
            {v === "teams" ? "By team" : "Final-round flights"}
          </button>
        ))}
      </div>

      {view === "teams" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {t.seeding.teams.map(({ teamId, rows }) => (
            <Card key={teamId} className="p-0 overflow-hidden">
              <h2 className="font-display text-xl px-4 pt-3 pb-2">{d.teamsById[teamId]?.name}</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-sand-2 text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-3 py-2">Seed</th>
                      <th className="px-3 py-2">Player</th>
                      <th className="px-2 py-2 text-right">Pts</th>
                      <th className="px-2 py-2 text-right" title="1v1 record, W-L-H">
                        1v1
                      </th>
                      <th className="px-2 py-2 text-right" title="Opponents' combined 1v1 record (not counting their match against him)">
                        Opp 1v1
                      </th>
                      <th className="px-3 py-2 text-right" title="Combined handicap of his 1v1 opponents (lower = tougher)">
                        Opp hcp
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-3 text-muted">
                          No players on this team yet.
                        </td>
                      </tr>
                    )}
                    {rows.map((row) => (
                      <tr key={row.item.id} className="border-t border-line align-top">
                        <td className="px-3 py-2 font-display text-lg leading-none">{row.rank}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold">{row.item.name}</div>
                          <Note row={row} />
                        </td>
                        <td className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                          {fmt(row.item.points)}
                          {row.item.closestToPin > 0 && (
                            <div className="text-[11px] text-muted font-normal" title="Closest to the pin">
                              incl. {row.item.closestToPin} CTP
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right text-muted whitespace-nowrap">{record(row.item)}</td>
                        <td className="px-2 py-2 text-right text-muted">{fmt(row.item.oppRecord)}</td>
                        <td className="px-3 py-2 text-right text-muted">{fmt(Math.round(row.item.oppHandicap * 10) / 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {t.seeding.flights.length === 0 && <p className="text-muted">No flights yet.</p>}
          {t.seeding.flights.map((f) => {
            const bracket = t.brackets.find((b) => b.flight === f.seed);
            const name = (id: string) => d.playersById[id]?.name ?? "?";
            return (
              <Card key={f.seed} className="space-y-3">
                <div>
                  <h2 className="font-display text-xl">
                    Flight {f.seed}{" "}
                    <span className="text-sm font-sans font-normal text-muted">
                      {f.seed === 1 ? "· Championship flight: the winner takes the individual title" : `· the #${f.seed} seeds`}
                    </span>
                  </h2>
                </div>
                <ol className="space-y-1">
                  {f.rows.map((row) => {
                    const placed = bracket?.placements[row.item.id];
                    return (
                      <li key={row.item.id} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-muted mr-2">{row.rank}.</span>
                          <span className="font-semibold">{row.item.name}</span>
                          <span className="text-sm text-muted"> · {d.teamsById[row.item.teamId ?? ""]?.name}</span>
                          <Note row={row} />
                        </div>
                        <div className="text-sm shrink-0 text-right">
                          {placed ? (
                            <span className={`font-semibold ${placed === 1 ? "text-gold" : ""}`}>{place(placed)}</span>
                          ) : (
                            <span className="text-muted">{fmt(row.item.points)} pts</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {!bracket && f.pairings.length > 0 && (
                  <div className="text-sm rounded-lg bg-sand-2/60 px-3 py-2">
                    <span className="font-semibold">Front 9: </span>
                    {f.pairings.map(([a, b]) => `${name(a)} vs ${name(b)}`).join(" · ")}
                  </div>
                )}
                {bracket && <Bracket bracket={bracket} d={d} />}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Bracket({ bracket, d }: { bracket: FlightBracket; d: EventData }) {
  const matchFor = (id: string) => d.matches.find((m) => m.id === id);
  const all = [...bracket.fronts, bracket.championship, bracket.consolation].filter(
    (x): x is NonNullable<typeof x> => !!x,
  );
  const name = (id: string) => d.playersById[id]?.name ?? "?";
  return (
    <div className="space-y-2">
      {bracket.advance && !bracket.championship && (
        <div className="text-sm rounded-lg bg-sand-2/60 px-3 py-2">
          <span className="font-semibold">Back 9 (being set up): </span>
          Final {bracket.advance.championship.map((e) => name(e.playerId)).join(" vs ")} · Consolation{" "}
          {bracket.advance.consolation.map((e) => name(e.playerId)).join(" vs ")}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {all.map(({ match, state }) => {
          const stored = matchFor(match.id);
          return stored ? (
            <MatchCard
              key={match.id}
              match={stored}
              state={state}
              players={d.playersById}
              teams={d.teamsById}
              href={`/scores/${match.id}`}
            />
          ) : null;
        })}
      </div>
    </div>
  );
}
