"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { clearCoinFlip, removeMany, saveCoinFlip, saveMany, type StoredMatch, type useEventData } from "@/lib/data";
import { buildBackNine, buildFinalFronts, type CoinFlipNeeded } from "@/lib/scoring";
import { computeTournament, describeFlip } from "@/lib/tournament";

type Data = ReturnType<typeof useEventData>;

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
    } catch (e) {
      setMsg(`Didn't save: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, run };
}

const Msg = ({ msg }: { msg: string | null }) =>
  msg ? <p className={`text-sm ${msg.startsWith("Didn't") ? "text-loss" : "text-win"}`}>{msg}</p> : null;

/** Tap the tied players in the order they finished the flip. */
function CoinFlipCard({ flip, data }: { flip: CoinFlipNeeded; data: Data }) {
  const { title, names } = describeFlip(flip, data);
  const [order, setOrder] = useState<string[]>([]);
  const { busy, msg, run } = useBusy();
  const left = flip.ids.filter((id) => !order.includes(id));
  const two = flip.ids.length === 2;

  return (
    <Card className="space-y-2 border-gold">
      <div className="text-xs uppercase tracking-wide text-gold font-semibold">Coin flip needed · {title}</div>
      <p className="text-sm">
        {flip.ids.map((id) => names[id]).join(two ? " and " : ", ")} are level on every tiebreaker.
        {two ? " Who won the flip?" : " Tap them in the order they finished the draw."}
      </p>
      {order.length > 0 && (
        <p className="text-sm text-muted">
          Order so far: {order.map((id, i) => `${i + 1}. ${names[id]}`).join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {left.map((id) => (
          <Button
            key={id}
            disabled={busy}
            onClick={() => {
              const next = [...order, id];
              // With one left, he's last: save the whole order.
              const rest = flip.ids.filter((x) => !next.includes(x));
              if (rest.length <= 1) run(() => saveCoinFlip(flip.key, [...next, ...rest]), "Coin flip saved.");
              else setOrder(next);
            }}
          >
            {names[id]}
            {two ? " won" : ""}
          </Button>
        ))}
        {order.length > 0 && (
          <Button variant="ghost" onClick={() => setOrder([])}>
            Start over
          </Button>
        )}
      </div>
      <Msg msg={msg} />
    </Card>
  );
}

export function FinalSection({ data }: { data: Data }) {
  const t = computeTournament(data);
  const { busy, msg, run } = useBusy();
  const round = t.finalRound;
  const finalMatches = round ? data.matches.filter((m) => m.roundId === round.id) : [];
  const seedFlips = t.seeding.flips;
  const flightSizes = t.seeding.flights.map((f) => f.rows.length);
  const badFlights = t.seeding.flights.filter((f) => f.rows.length !== 4);
  const savedFlips = Object.entries(data.coinFlips);

  const createFronts = () =>
    run(async () => {
      if (!round) return;
      if (finalMatches.length) await removeMany(finalMatches.map((m) => ({ name: "matches", id: m.id })));
      const fronts = buildFinalFronts(t.seeding, round, data.playersById);
      await saveMany(
        fronts.map((m, i) => ({
          name: "matches" as const,
          item: { ...m, results: {}, order: Date.now() + i } as StoredMatch,
        })),
      );
    }, "Front-9 matches created — they're live on Enter Scores.");

  const readyBacks = t.brackets.filter((b) => b.advance && !b.championship && !b.consolation);
  const createBacks = (flights: typeof readyBacks) =>
    run(async () => {
      if (!round) return;
      const items = flights.flatMap((b) => buildBackNine(b, round, data.playersById));
      await saveMany(
        items.map((m, i) => ({
          name: "matches" as const,
          item: { ...m, results: {}, order: Date.now() + i } as StoredMatch,
        })),
      );
    }, "Back-9 matches created.");

  return (
    <div className="space-y-4">
      {t.flips.map((f) => (
        <CoinFlipCard key={f.key} flip={f} data={data} />
      ))}

      <Card className="space-y-3">
        <h2 className="font-display text-xl">Final round</h2>
        {!round ? (
          <p className="text-sm text-muted">
            Set one round&apos;s type to &ldquo;Final round&rdquo; on the Rounds tab. Its matches are built here from the
            seeds.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">
              Seeding matches final: {t.seedingProgress.final} of {t.seedingProgress.total}.{" "}
              {t.seedingDone ? "Seeds are set." : "Seeds are provisional until every team-round match is final."}
            </p>
            {badFlights.length > 0 && (
              <p className="text-sm text-loss">
                Every flight needs exactly 4 players (one per team). Right now the flights have{" "}
                {flightSizes.join(", ")} players. Check that each team has the same number of players.
              </p>
            )}
            {seedFlips.length > 0 && (
              <p className="text-sm text-gold">Record the coin flips above before building the final round.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy || !t.seedingDone || seedFlips.length > 0 || badFlights.length > 0}
                onClick={() => {
                  if (
                    finalMatches.length === 0 ||
                    confirm(`This deletes the ${finalMatches.length} final-round matches (and any scores) and rebuilds them. Go ahead?`)
                  )
                    createFronts();
                }}
              >
                {finalMatches.length ? "Rebuild front-9 matches" : "Create front-9 matches"}
              </Button>
              {readyBacks.length > 0 && (
                <Button disabled={busy} onClick={() => createBacks(readyBacks)}>
                  Create back-9 matches for flight{readyBacks.length > 1 ? "s" : ""}{" "}
                  {readyBacks.map((b) => b.flight).join(", ")}
                </Button>
              )}
            </div>
            {t.brackets.length > 0 && (
              <ul className="text-sm divide-y divide-line">
                {t.brackets.map((b) => (
                  <li key={b.flight} className="py-1.5 flex justify-between gap-3">
                    <span className="font-semibold">Flight {b.flight}</span>
                    <span className="text-muted">
                      {b.complete
                        ? "Done"
                        : b.championship
                          ? "Back 9 underway"
                          : b.advance
                            ? "Front 9s final — back 9s ready to create"
                            : "Front 9s underway"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <Msg msg={msg} />
      </Card>

      {savedFlips.length > 0 && (
        <Card className="space-y-2">
          <h2 className="font-display text-lg">Recorded coin flips</h2>
          <ul className="text-sm divide-y divide-line">
            {savedFlips.map(([key, order]) => {
              const names = order.map((id) => data.playersById[id]?.name ?? data.teamsById[id]?.name ?? "?");
              return (
                <li key={key} className="py-1.5 flex items-center justify-between gap-3">
                  <span>{names.map((n, i) => `${i + 1}. ${n}`).join(" · ")}</span>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Undo this coin flip?")) run(() => clearCoinFlip(key), "Coin flip removed.");
                    }}
                  >
                    Undo
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
