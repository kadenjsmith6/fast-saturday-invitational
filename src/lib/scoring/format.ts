// The 2027 format in one place, so the Official Rules page and the math can't disagree.

export const POINTS = {
  /** Rounds 1–3, front 9: each 2v2 match. Each winning partner earns half toward his individual total. */
  front2v2: 2,
  /** Rounds 1–3, back 9: each 1v1 match. */
  back1v1: 2,
  /** One closest-to-the-pin contest per day: to the player's individual total and to his team. */
  closestToPin: 1,
  /** Final round, front 9: each 1v1 in a flight. */
  finalFront: 2,
  /** Final round, back 9: the two front-9 winners. */
  championship: 4,
  /** Final round, back 9: the two front-9 losers. */
  consolation: 1,
} as const;
