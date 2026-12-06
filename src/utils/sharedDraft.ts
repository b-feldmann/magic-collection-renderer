import CardInterface from '../interfaces/CardInterface';
import {
  advanceDraftPicks,
  directionFor,
  DraftDirection,
  DraftPackOptions,
  DraftPoolSummary,
  DraftProgress,
  DraftRound,
  generateDraftPacks,
  getDraftPoolSummary,
  PLAYER_COUNT,
} from './draftSimulator';

// A draft several people take part in. The room lives on the middleware (`/drafts`) and holds
// card uuids only; every client resolves them against its own copy of the collection. The client
// whose pick completes a pick (every human has chosen) also lets the bots pick and passes the
// packs, so no single client has to stay online to run the draft.

export interface SharedDraftSeat {
  id: string;
  name: string;
  bot: boolean;
}

export type SharedDraftStatus = 'lobby' | 'drafting' | 'complete';

export interface SharedDraftData {
  status: SharedDraftStatus;
  hostId: string;
  seats: SharedDraftSeat[];
  round: DraftRound;
  pick: number;
  direction: DraftDirection;
  /** The pack in front of each seat. */
  packs: string[][];
  /** The cards each seat has drafted, in pick order. */
  drafted: string[][];
  /** All packs, by round and seat. */
  generatedPacks: string[][][];
  /** The card each human seat chose for the current pick; null while they are still choosing. */
  picks: (string | null)[];
  pool: DraftPoolSummary | null;
}

export interface SharedDraft extends SharedDraftData {
  code: string;
  version: number;
}

export interface DraftPlayer {
  id: string;
  name: string;
}

export const MAX_PLAYERS = PLAYER_COUNT;

/** A problem the player can fix or should know about, e.g. a full room. */
export class SharedDraftError extends Error {}

// Players without a name (no current user chosen) get the first free "Player n".
const seatName = (player: DraftPlayer, seats: SharedDraftSeat[]) => {
  const name = player.name.trim();
  if (name) return name;
  const taken = new Set(seats.map(seat => seat.name));
  let number = 1;
  while (taken.has(`Player ${number}`)) number += 1;
  return `Player ${number}`;
};

export const createLobby = (host: DraftPlayer): SharedDraftData => ({
  status: 'lobby',
  hostId: host.id,
  seats: [{ id: host.id, name: seatName(host, []), bot: false }],
  round: 1,
  pick: 1,
  direction: directionFor(1),
  packs: [],
  drafted: [],
  generatedPacks: [],
  picks: [],
  pool: null,
});

export const seatIndexOf = (draft: SharedDraftData, playerId: string) =>
  draft.seats.findIndex(seat => seat.id === playerId);

/** Takes a seat in the lobby; a player who already has a seat just comes back to it. */
export const joinDraft = (draft: SharedDraft, player: DraftPlayer): SharedDraft => {
  const seatIndex = seatIndexOf(draft, player.id);
  if (seatIndex >= 0) {
    const seat = draft.seats[seatIndex];
    const name = player.name.trim();
    // A returning player keeps their seat; a changed current user renames it while in the lobby.
    if (seat.bot || draft.status !== 'lobby' || !name || seat.name === name) return draft;
    const seats = draft.seats.map(entry => (entry === seat ? { ...seat, name } : entry));
    return { ...draft, seats };
  }
  if (draft.status !== 'lobby') {
    throw new SharedDraftError('This draft has already started.');
  }
  if (draft.seats.length >= MAX_PLAYERS) {
    throw new SharedDraftError(`This draft is full (${MAX_PLAYERS} players).`);
  }
  return {
    ...draft,
    seats: [...draft.seats, { id: player.id, name: seatName(player, draft.seats), bot: false }],
  };
};

/** Gives up a seat in the lobby. The host leaving hands the room to the next player. */
export const leaveDraft = (draft: SharedDraft, playerId: string): SharedDraft => {
  if (draft.status !== 'lobby' || seatIndexOf(draft, playerId) < 0) return draft;
  const seats = draft.seats.filter(seat => seat.id !== playerId);
  const hostId = draft.hostId === playerId ? (seats[0]?.id ?? draft.hostId) : draft.hostId;
  return { ...draft, seats, hostId };
};

const toUuids = (packs: CardInterface[][]) => packs.map(pack => pack.map(card => card.uuid));

/** Opens the packs and fills the empty seats with bots. */
export const startSharedDraft = (
  draft: SharedDraft,
  cards: CardInterface[],
  allCards: CardInterface[],
  random: () => number = Math.random,
  options: DraftPackOptions = {},
): SharedDraft => {
  if (draft.status !== 'lobby') return draft;
  const humans = draft.seats.filter(seat => !seat.bot).slice(0, MAX_PLAYERS);
  const bots = Array.from({ length: MAX_PLAYERS - humans.length }, (_, index) => ({
    id: `bot-${index + 1}`,
    name: `Bot ${index + 1}`,
    bot: true,
  }));
  const generatedPacks = generateDraftPacks(cards, allCards, random, options).map(toUuids);
  return {
    ...draft,
    status: 'drafting',
    seats: [...humans, ...bots],
    round: 1,
    pick: 1,
    direction: directionFor(1),
    packs: generatedPacks[0].map(pack => [...pack]),
    drafted: Array.from({ length: MAX_PLAYERS }, () => []),
    generatedPacks,
    picks: Array.from({ length: MAX_PLAYERS }, () => null),
    pool: getDraftPoolSummary(cards, allCards),
  };
};

/** The human seats that haven't chosen a card for the current pick yet. */
export const getWaitingSeats = (draft: SharedDraftData): SharedDraftSeat[] =>
  draft.status === 'drafting'
    ? draft.seats.filter((seat, index) => !seat.bot && !draft.picks[index])
    : [];

const resolveCards = (uuids: string[], cardsById: Map<string, CardInterface>) =>
  uuids.flatMap(uuid => {
    const card = cardsById.get(uuid);
    return card ? [card] : [];
  });

// Every human has chosen: take their cards, let the bots pick and pass the packs.
const advanceOnce = (
  draft: SharedDraft,
  cardsById: Map<string, CardInterface>,
  random: () => number,
): SharedDraft => {
  const resolve = (packs: string[][]) => packs.map(pack => resolveCards(pack, cardsById));
  const drafted = resolve(draft.drafted);
  const progress: DraftProgress = {
    round: draft.round,
    pick: draft.pick,
    direction: draft.direction,
    packs: resolve(draft.packs),
    drafted,
    generatedPacks: draft.generatedPacks.map(resolve),
    complete: false,
  };
  const next = advanceDraftPicks(
    progress,
    draft.seats.map((seat, index) => (seat.bot ? undefined : (draft.picks[index] ?? undefined))),
    random,
  );
  return {
    ...draft,
    status: next.complete ? 'complete' : 'drafting',
    round: next.round,
    pick: next.pick,
    direction: next.direction,
    packs: toUuids(next.packs),
    // Append only the new picks, so cards this client can't resolve stay in the drafts.
    drafted: draft.drafted.map((uuids, seat) => [
      ...uuids,
      ...next.drafted[seat].slice(drafted[seat].length).map(card => card.uuid),
    ]),
    picks: draft.seats.map(() => null),
  };
};

// With no humans left (all replaced by bots) the bots draft the rest on their own.
const advanceIfReady = (
  draft: SharedDraft,
  cardsById: Map<string, CardInterface>,
  random: () => number,
): SharedDraft => {
  let next = draft;
  while (next.status === 'drafting' && !getWaitingSeats(next).length) {
    next = advanceOnce(next, cardsById, random);
  }
  return next;
};

/** Records a player's pick; the last pick of a round of picks also moves the draft on. */
export const submitPick = (
  draft: SharedDraft,
  playerId: string,
  cardUuid: string,
  cardsById: Map<string, CardInterface>,
  random: () => number = Math.random,
): SharedDraft => {
  const seatIndex = seatIndexOf(draft, playerId);
  if (
    draft.status !== 'drafting' ||
    seatIndex < 0 ||
    draft.seats[seatIndex].bot ||
    draft.picks[seatIndex] ||
    !draft.packs[seatIndex]?.includes(cardUuid)
  ) {
    // The pick is stale: another client already moved the draft on.
    return draft;
  }
  const picks = draft.picks.map((pick, index) => (index === seatIndex ? cardUuid : pick));
  return advanceIfReady({ ...draft, picks }, cardsById, random);
};

/** Lets a bot take over a seat whose player left, so the others aren't stuck waiting. */
export const replaceWithBot = (
  draft: SharedDraft,
  playerId: string,
  cardsById: Map<string, CardInterface>,
  random: () => number = Math.random,
): SharedDraft => {
  const seatIndex = seatIndexOf(draft, playerId);
  if (draft.status !== 'drafting' || seatIndex < 0 || draft.seats[seatIndex].bot) return draft;
  const seats = draft.seats.map((seat, index) =>
    index === seatIndex ? { ...seat, bot: true } : seat,
  );
  const picks = draft.picks.map((pick, index) => (index === seatIndex ? null : pick));
  return advanceIfReady({ ...draft, seats, picks }, cardsById, random);
};
