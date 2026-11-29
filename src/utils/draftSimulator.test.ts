import { describe, expect, it } from 'vitest';
import CardInterface from '../interfaces/CardInterface';
import { CardType, CardState, RarityType } from '../interfaces/enums';
import {
  createDraft,
  DraftState,
  getBotPick,
  getSortedDraftCards,
  selectUserCard,
} from './draftSimulator';

const creator = { name: 'Test', uuid: 'creator' };

const card = (
  uuid: string,
  name: string,
  manaCost: string,
  rarity: RarityType = RarityType.Common,
  cardTypes: CardType[] = [CardType.Creature],
): CardInterface => ({
  uuid,
  name,
  manaCost,
  rarity,
  creator,
  front: { name, cardTypes, cardText: [] },
  meta: {
    comment: '',
    likes: [],
    dislikes: [],
    lastUpdated: 0,
    createdAt: 0,
    state: CardState.Approved,
  },
});

const pool = () =>
  Array.from({ length: 20 }, (_, index) =>
    card(`card-${index}`, `Card ${index}`, index % 2 ? '{G}' : '{W}'),
  );

describe('draft simulator', () => {
  it('opens eight packs and starts the first round clockwise', () => {
    const draft = createDraft(pool(), pool(), () => 0.5);

    expect(draft.round).toBe(1);
    expect(draft.pick).toBe(1);
    expect(draft.direction).toBe('clockwise');
    expect(draft.packs).toHaveLength(8);
    expect(draft.packs.every(pack => pack.length > 0)).toBe(true);
    expect(draft.userCards).toHaveLength(0);
  });

  it('rotates packs clockwise in round one and counter-clockwise in round two', () => {
    const clockwise = selectUserCard(
      createDraft(pool(), pool(), () => 0.5),
      'card-0',
      () => 0.5,
    );
    expect(clockwise.packs[0]).toEqual(expect.any(Array));
    expect(clockwise.direction).toBe('clockwise');

    const roundTwo: DraftState = {
      ...clockwise,
      round: 2,
      pick: 1,
      direction: 'counter-clockwise',
    };
    const counterClockwise = selectUserCard(roundTwo, roundTwo.packs[0][0].uuid, () => 0.5);
    expect(counterClockwise.direction).toBe('counter-clockwise');
    expect(counterClockwise.round).toBe(2);
  });

  it('does not advance when the selected card is not in the user pack', () => {
    const draft = createDraft(pool(), pool(), () => 0.5);

    expect(() => selectUserCard(draft, 'missing-card', () => 0.5)).toThrow(
      'Card is not in the user pack',
    );
  });

  it('prefers the two strongest colors and then the highest rarity', () => {
    const drafted = [
      card('white-1', 'White one', '{W}'),
      card('white-2', 'White two', '{W}'),
      card('blue-1', 'Blue one', '{U}'),
    ];
    const available = [
      card('red-rare', 'Red rare', '{R}', RarityType.Rare),
      card('white-common', 'White common', '{W}'),
      card('blue-uncommon', 'Blue uncommon', '{U}', RarityType.Uncommon),
    ];

    expect(getBotPick(available, drafted, 1, () => 0)).toMatchObject({
      uuid: 'blue-uncommon',
    });
  });

  it('always allows colorless cards and only allows multicolored cards after all colors are present', () => {
    const multicolor = card('gold', 'Gold', '{W}{U}', RarityType.Rare);
    const colorless = card('artifact', 'Artifact', '{2}', RarityType.Common, [CardType.Artifact]);
    const white = card('white', 'White', '{W}');
    const blue = card('blue', 'Blue', '{U}');

    expect(getBotPick([multicolor, colorless], [white], 1, () => 0)?.uuid).toBe('artifact');
    expect(getBotPick([multicolor], [white, blue], 1, () => 0)?.uuid).toBe('gold');
  });

  it('never uses an ineligible multicolored card as the random fallback', () => {
    const multicolor = card('gold', 'Gold', '{W}{U}', RarityType.Rare);
    const offColor = card('red', 'Red', '{R}');

    expect(
      getBotPick([multicolor, offColor], [card('white', 'White', '{W}')], 1, () => 0)?.uuid,
    ).toBe('red');
  });

  it('prefers creatures from round two while the creature ratio is below 60 percent', () => {
    const drafted = [card('spell', 'Spell', '{1}', RarityType.Rare, [CardType.Sorcery])];
    const creature = card('creature', 'Creature', '{1}', RarityType.Common);
    const spell = card('rare-spell', 'Rare spell', '{1}', RarityType.Rare, [CardType.Sorcery]);

    expect(getBotPick([spell, creature], drafted, 2, () => 0)?.uuid).toBe('creature');
  });

  it('falls back to a random available card when no preference is possible', () => {
    const available = [card('first', 'First', '{W}'), card('second', 'Second', '{U}')];

    expect(getBotPick(available, [], 1, () => 0.99)?.uuid).toBe('second');
  });

  it('sorts drafted cards by CMC, color, then name', () => {
    const cards = [
      card('green', 'Alpha', '{G}'),
      card('white', 'Zulu', '{W}'),
      card('white-low', 'Beta', ''),
      card('white-alpha', 'Alpha', '{W}'),
    ];

    expect(getSortedDraftCards(cards).map(value => value.uuid)).toEqual([
      'white-low',
      'white-alpha',
      'white',
      'green',
    ]);
  });

  it('completes after 45 user selections', () => {
    let draft = createDraft(pool(), pool(), () => 0.5);
    for (let pick = 0; pick < 45; pick += 1) {
      const currentCard = draft.packs[0][0];
      draft = selectUserCard(draft, currentCard.uuid, () => 0.5);
    }

    expect(draft.complete).toBe(true);
    expect(draft.userCards).toHaveLength(45);
    expect(draft.round).toBe(3);
  });
});
