import { describe, expect, it } from 'vitest';
import CardInterface from '../interfaces/CardInterface';
import { CardState, CardType, RarityType } from '../interfaces/enums';
import {
  createLobby,
  getWaitingSeats,
  joinDraft,
  leaveDraft,
  replaceWithBot,
  SharedDraft,
  SharedDraftError,
  startSharedDraft,
  submitPick,
} from './sharedDraft';

const cards: CardInterface[] = Array.from({ length: 40 }, (_, index) => ({
  uuid: `card-${index}`,
  name: `Card ${index}`,
  manaCost: ['{W}', '{U}', '{B}', '{R}', '{G}'][index % 5],
  rarity: index % 10 === 0 ? RarityType.Rare : RarityType.Common,
  creator: { name: 'Test', uuid: 'creator' },
  front: { name: `Card ${index}`, cardTypes: [CardType.Creature], cardText: [] },
  meta: {
    comment: '',
    likes: [],
    dislikes: [],
    lastUpdated: 0,
    createdAt: 0,
    state: CardState.Approved,
  },
}));
const cardsById = new Map(cards.map(entry => [entry.uuid, entry]));

const seeded = (seed = 1) => {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
};

const ann = { id: 'ann', name: 'Ann' };
const ben = { id: 'ben', name: 'Ben' };

const lobby = (): SharedDraft => ({ ...createLobby(ann), code: 'ABCDEF', version: 1 });

const started = () => startSharedDraft(joinDraft(lobby(), ben), cards, cards, seeded());

describe('shared draft lobby', () => {
  it('seats players in join order and lets a returning player keep their seat', () => {
    const joined = joinDraft(lobby(), ben);

    expect(joined.seats.map(seat => seat.name)).toEqual(['Ann', 'Ben']);
    expect(joinDraft(joined, ben)).toBe(joined);
    expect(joinDraft(joined, { ...ben, name: 'Benny' }).seats[1].name).toBe('Benny');
  });

  it('gives unnamed players the first free "Player n" and keeps names on rejoin', () => {
    const unnamed = (id: string) => ({ id, name: '' });
    let draft: SharedDraft = { ...createLobby(unnamed('p1')), code: 'ABCDEF', version: 1 };
    draft = joinDraft(draft, unnamed('p2'));
    draft = joinDraft(draft, unnamed('p3'));
    draft = joinDraft(leaveDraft(draft, 'p2'), unnamed('p4'));

    expect(draft.seats.map(seat => seat.name)).toEqual(['Player 1', 'Player 3', 'Player 2']);
    expect(joinDraft(draft, unnamed('p1'))).toBe(draft);
  });

  it('refuses players once the room is full or the draft has started', () => {
    let full = lobby();
    for (let index = 1; index < 8; index += 1) {
      full = joinDraft(full, { id: `p${index}`, name: `P${index}` });
    }

    expect(() => joinDraft(full, ben)).toThrow(SharedDraftError);
    expect(() => joinDraft(started(), { id: 'late', name: 'Late' })).toThrow(
      'This draft has already started.',
    );
    // A seated player can always come back.
    expect(joinDraft(started(), ben).seats[1].id).toBe('ben');
  });

  it('hands the room to the next player when the host leaves', () => {
    const left = leaveDraft(joinDraft(lobby(), ben), 'ann');

    expect(left.seats.map(seat => seat.id)).toEqual(['ben']);
    expect(left.hostId).toBe('ben');
  });
});

describe('shared draft picks', () => {
  it('fills the empty seats with bots and opens 15-card packs for every seat', () => {
    const draft = started();

    expect(draft.status).toBe('drafting');
    expect(draft.seats.map(seat => seat.bot)).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(draft.generatedPacks).toHaveLength(3);
    expect(draft.packs).toHaveLength(8);
    draft.packs.forEach(pack => expect(pack).toHaveLength(15));
    expect(getWaitingSeats(draft).map(seat => seat.id)).toEqual(['ann', 'ben']);
  });

  it('waits for every player before the bots pick and the packs are passed', () => {
    const draft = started();
    const annCard = draft.packs[0][0];
    const benCard = draft.packs[1][0];

    const afterAnn = submitPick(draft, 'ann', annCard, cardsById, seeded(2));
    expect(afterAnn.pick).toBe(1);
    expect(afterAnn.picks[0]).toBe(annCard);
    expect(getWaitingSeats(afterAnn).map(seat => seat.id)).toEqual(['ben']);
    // A second click before the packs move on doesn't change the pick.
    expect(submitPick(afterAnn, 'ann', draft.packs[0][1], cardsById)).toBe(afterAnn);

    const afterBen = submitPick(afterAnn, 'ben', benCard, cardsById, seeded(2));
    expect(afterBen.pick).toBe(2);
    expect(afterBen.drafted[0]).toEqual([annCard]);
    expect(afterBen.drafted[1]).toEqual([benCard]);
    afterBen.drafted.forEach(picked => expect(picked).toHaveLength(1));
    afterBen.packs.forEach(pack => expect(pack).toHaveLength(14));
    expect(afterBen.picks.every(pick => pick === null)).toBe(true);
    // Round one passes clockwise: Ann's pack goes on to Ben.
    const annRest = draft.packs[0].filter(uuid => uuid !== annCard);
    expect(afterBen.packs[1]).toEqual(annRest);
  });

  it('ignores a pick of a card that is not in the player’s pack', () => {
    const draft = started();

    expect(submitPick(draft, 'ann', draft.packs[1][0], cardsById)).toBe(draft);
  });

  it('lets a bot take over a seat and move the draft on', () => {
    const draft = submitPick(started(), 'ann', started().packs[0][0], cardsById, seeded(3));

    const replaced = replaceWithBot(draft, 'ben', cardsById, seeded(3));

    expect(replaced.seats[1]).toMatchObject({ name: 'Ben', bot: true });
    expect(replaced.pick).toBe(2);
    expect(replaced.drafted[1]).toHaveLength(1);
  });

  it('runs a whole draft with two players to 45 cards for every seat', () => {
    let draft = started();
    const random = seeded(4);
    while (draft.status === 'drafting') {
      draft = submitPick(draft, 'ann', draft.packs[0][0], cardsById, random);
      draft = submitPick(draft, 'ben', draft.packs[1][0], cardsById, random);
    }

    expect(draft.status).toBe('complete');
    draft.drafted.forEach(picked => expect(picked).toHaveLength(45));
  });

  it('lets the bots finish the draft once no player is left', () => {
    let draft = replaceWithBot(started(), 'ann', cardsById, seeded(5));
    draft = replaceWithBot(draft, 'ben', cardsById, seeded(5));

    expect(draft.status).toBe('complete');
    draft.drafted.forEach(picked => expect(picked).toHaveLength(45));
  });
});
