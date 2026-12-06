import { describe, expect, it } from 'vitest';
import CardInterface from '../interfaces/CardInterface';
import { CardType, CardState, ColorType, RarityType } from '../interfaces/enums';
import {
  createDraft,
  generateDraftPacks,
  DraftState,
  getBotPick,
  getBotRoleTargets,
  getColorBreakdown,
  getMissingBotRoles,
  getDraftCardList,
  getDraftPoolSummary,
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

const land = (uuid: string, cardText: string[]): CardInterface => {
  const base = card(uuid, uuid, '', RarityType.Common, [CardType.Land]);
  return { ...base, front: { ...base.front, cardText } };
};

const withVotes = (entry: CardInterface, likes: number, dislikes = 0): CardInterface => ({
  ...entry,
  meta: {
    ...entry.meta,
    likes: Array.from({ length: likes }, (_, index) => `like-${index}`),
    dislikes: Array.from({ length: dislikes }, (_, index) => `dislike-${index}`),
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

  it('limits repeated cards across all generated draft packs', () => {
    const cards = [
      ...Array.from({ length: 24 }, (_, index) =>
        card(`rare-${index}`, `Rare ${index}`, '{1}', RarityType.Rare),
      ),
      ...Array.from({ length: 48 }, (_, index) =>
        card(`uncommon-${index}`, `Uncommon ${index}`, '{1}', RarityType.Uncommon),
      ),
      ...Array.from({ length: 60 }, (_, index) =>
        card(`common-${index}`, `Common ${index}`, '{W}', RarityType.Common),
      ),
      card('land', 'Land', '', RarityType.Common, [CardType.BasicLand]),
    ];

    const packs = generateDraftPacks(cards, cards, () => 0.5).flat();
    const counts = new Map<string, number>();
    packs.flat().forEach(entry => counts.set(entry.uuid, (counts.get(entry.uuid) ?? 0) + 1));

    expect(
      Math.max(
        ...cards
          .filter(entry => entry.rarity === RarityType.Rare)
          .map(entry => counts.get(entry.uuid) ?? 0),
      ),
    ).toBe(1);
    expect(
      Math.max(
        ...cards
          .filter(entry => entry.rarity === RarityType.Uncommon)
          .map(entry => counts.get(entry.uuid) ?? 0),
      ),
    ).toBe(2);
    expect(
      Math.max(
        ...cards
          .filter(entry => entry.rarity === RarityType.Common && entry.uuid.startsWith('common-'))
          .map(entry => counts.get(entry.uuid) ?? 0),
      ),
    ).toBe(4);
  });

  it('allows duplicates when a rarity has too few cards for the draft', () => {
    const cards = [
      card('rare', 'Rare', '{1}', RarityType.Rare),
      card('uncommon', 'Uncommon', '{1}', RarityType.Uncommon),
      card('common', 'Common', '{W}', RarityType.Common),
      card('land', 'Land', '', RarityType.Common, [CardType.BasicLand]),
    ];

    const packs = generateDraftPacks(cards, cards, () => 0.5).flat();
    const count = (uuid: string) => packs.flat().filter(entry => entry.uuid === uuid).length;

    expect(count('rare')).toBeGreaterThan(1);
    expect(count('uncommon')).toBeGreaterThan(2);
    expect(count('common')).toBeGreaterThan(4);
  });

  it('summarizes the draftable pool by rarity', () => {
    const cards = [
      card('common', 'Common', '{W}'),
      card('uncommon', 'Uncommon', '{W}', RarityType.Uncommon),
      card('rare', 'Rare', '{1}', RarityType.Rare),
      card('mythic', 'Mythic', '{1}', RarityType.MythicRare),
    ];

    expect(getDraftPoolSummary(cards, cards)).toEqual({
      commons: 1,
      uncommons: 1,
      rares: 1,
      mythics: 1,
      total: 4,
      warnings: [
        'Rares and mythics: 2 available for 24 rare/mythic slots.',
        'Uncommons: 1 available for 96 slots at 2 copies each.',
        'Commons: 1 available for 216 slots at 4 copies each.',
      ],
    });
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

  it('ignores a pick of a card that is no longer in the user pack', () => {
    const draft = createDraft(pool(), pool(), () => 0.5);

    expect(selectUserCard(draft, 'missing-card', () => 0.5)).toBe(draft);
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

  it('requires all colors for an ordinary multicolored card after two colors are picked', () => {
    const multicolor = card('gold', 'Gold', '{W}{U}', RarityType.Rare);
    const colorless = card('artifact', 'Artifact', '{2}', RarityType.Common, [CardType.Artifact]);
    const white = card('white', 'White', '{W}');
    const red = card('red', 'Red', '{R}');
    const blue = card('blue', 'Blue', '{U}');

    expect(getBotPick([multicolor, colorless], [white, red], 1, () => 0)?.uuid).toBe('artifact');
    expect(getBotPick([multicolor], [white, blue], 1, () => 0)?.uuid).toBe('gold');
  });

  it('allows a two-color hybrid when the bot has either color', () => {
    const hybrid = card('hybrid', 'Hybrid', '{wu}', RarityType.Rare);
    const white = card('white', 'White', '{W}');

    expect(getBotPick([hybrid], [white], 1, () => 0)?.uuid).toBe('hybrid');
  });

  it('allows a mixed-cost hybrid when the bot has one of its colors', () => {
    const hybrid = card('mixed-hybrid', 'Mixed hybrid', '{w}{ub}', RarityType.Rare);
    const white = card('white', 'White', '{W}');
    const blue = card('blue', 'Blue', '{U}');

    expect(getBotPick([hybrid], [white, blue], 1, () => 0)?.uuid).toBe('mixed-hybrid');
  });

  it('allows a mixed-cost hybrid while the bot has only one color', () => {
    const hybrid = card('mixed-hybrid', 'Mixed hybrid', '{w}{ub}', RarityType.Rare);
    const white = card('white', 'White', '{W}');

    expect(getBotPick([hybrid], [white], 1, () => 0)?.uuid).toBe('mixed-hybrid');
  });

  it('allows a card with more than two colors when the bot has two of its colors', () => {
    const multicolor = card('three-color', 'Three-color', '{W}{U}{R}', RarityType.Rare);
    const white = card('white', 'White', '{W}');
    const blue = card('blue', 'Blue', '{U}');

    expect(getBotPick([multicolor], [white, blue], 1, () => 0)?.uuid).toBe('three-color');
  });

  it('ignores color requirements for a card with more than two colors when only one color is picked', () => {
    const multicolor = card('three-color', 'Three-color', '{W}{U}{R}', RarityType.Rare);
    const white = card('white', 'White', '{W}');

    expect(getBotPick([multicolor], [white], 1, () => 0)?.uuid).toBe('three-color');
  });

  it('never uses an ineligible multicolored card as the random fallback', () => {
    const multicolor = card('gold', 'Gold', '{W}{U}', RarityType.Rare);
    const offColor = card('red', 'Red', '{R}');

    expect(
      getBotPick(
        [multicolor, offColor],
        [card('white', 'White', '{W}'), card('red-drafted', 'Red drafted', '{R}')],
        1,
        () => 0,
      )?.uuid,
    ).toBe('red');
  });

  it('prefers creatures from round two while the creature ratio is below 60 percent', () => {
    const drafted = [card('spell', 'Spell', '{1}', RarityType.Rare, [CardType.Sorcery])];
    const creature = card('creature', 'Creature', '{1}', RarityType.Common);
    const spell = card('rare-spell', 'Rare spell', '{1}', RarityType.Rare, [CardType.Sorcery]);

    expect(getBotPick([spell, creature], drafted, 2, () => 0)?.uuid).toBe('creature');
  });

  describe('role quotas from pack two', () => {
    const withText = (entry: CardInterface, cardText: string[]): CardInterface => ({
      ...entry,
      front: { ...entry.front, cardText },
    });
    const removal = (uuid: string, manaCost: string) =>
      withText(card(uuid, uuid, manaCost, RarityType.Common, [CardType.Instant]), [
        'Destroy target creature.',
      ]);
    const draw = (uuid: string, manaCost: string) =>
      withText(card(uuid, uuid, manaCost, RarityType.Common, [CardType.Sorcery]), [
        'Draw two cards.',
      ]);
    const flyer = (uuid: string, manaCost: string) =>
      withText(card(uuid, uuid, manaCost), ['Flying']);
    const fixer = (uuid: string, manaCost: string) =>
      withText(card(uuid, uuid, manaCost, RarityType.Common, [CardType.Artifact]), [
        '{T}: Add one mana of any color.',
      ]);
    const manaSink = (uuid: string, manaCost: string) =>
      withText(card(uuid, uuid, manaCost), ['{3}: Put a +1/+1 counter on this creature.']);
    const filled = (colors: [string, string]) => [
      removal('r1', colors[0]),
      removal('r2', colors[1]),
      draw('d1', colors[0]),
      draw('d2', colors[1]),
      flyer('e1', colors[0]),
      flyer('e2', colors[1]),
      fixer('f1', '{2}'),
      manaSink('m1', colors[0]),
    ];

    it('takes a card for a missing role over a higher rarity from pack two on', () => {
      const drafted = filled(['{W}', '{W}']).filter(entry => entry.uuid !== 'f1');
      const fixing = fixer('fixing', '{2}');
      const uncommon = card('white-uncommon', 'White uncommon', '{W}', RarityType.Uncommon);

      expect(getBotPick([uncommon, fixing], drafted, 1, () => 0)?.uuid).toBe('white-uncommon');
      expect(getBotPick([uncommon, fixing], drafted, 2, () => 0)?.uuid).toBe('fixing');
    });

    it('still prefers a rare or mythic over a lower-rarity card for a missing role', () => {
      const drafted = filled(['{W}', '{W}']).filter(entry => entry.uuid !== 'f1');
      const rare = card('white-rare', 'White rare', '{W}', RarityType.Rare);
      const mythic = card('white-mythic', 'White mythic', '{W}', RarityType.MythicRare);
      const fixing = fixer('fixing', '{2}');
      const rareFixing = { ...fixer('rare-fixing', '{2}'), rarity: RarityType.Rare };

      expect(getBotPick([mythic, fixing], drafted, 2, () => 0)?.uuid).toBe('white-mythic');
      // A rare or mythic that fills the role still beats one that doesn't.
      expect(getBotPick([mythic, rare, rareFixing], drafted, 2, () => 0)?.uuid).toBe('rare-fixing');
    });

    it('counts a tag set by hand as the role', () => {
      const drafted = filled(['{W}', '{W}']).filter(entry => entry.uuid !== 'f1');
      const uncommon = card('white-uncommon', 'White uncommon', '{W}', RarityType.Uncommon);
      const tagged = { ...card('tagged', 'Tagged', '{W}'), tags: ['Fixing'] };

      expect(getBotPick([uncommon, tagged], drafted, 2, () => 0)?.uuid).toBe('tagged');
    });

    it('takes a mana sink while it has none', () => {
      const drafted = filled(['{W}', '{W}']).filter(entry => entry.uuid !== 'm1');
      const uncommon = card('white-uncommon', 'White uncommon', '{W}', RarityType.Uncommon);
      const sink = manaSink('sink', '{W}');

      expect(getMissingBotRoles(drafted)).toEqual(['Mana Sink']);
      expect(getBotPick([uncommon, sink], drafted, 2, () => 0)?.uuid).toBe('sink');
    });

    it('wants 2 removal, 2 card draw, 2 evasion, 1 fixing and 1 mana sink', () => {
      expect(getMissingBotRoles(filled(['{W}', '{W}']))).toEqual([]);
      expect(getMissingBotRoles(filled(['{W}', '{W}']).slice(0, 6))).toEqual([
        'Fixing',
        'Mana Sink',
      ]);
      expect(getBotRoleTargets([ColorType.White, ColorType.Blue])).toMatchObject({
        'Creature Removal': 2,
        Evasion: 2,
        Fixing: 1,
        'Mana Sink': 1,
      });
    });

    it('wants 3 removal in red or black, 3 card draw in blue or red and 2 fixing in green', () => {
      expect(getBotRoleTargets([ColorType.Black, ColorType.Green])).toEqual({
        'Creature Removal': 3,
        'Card Draw': 2,
        Evasion: 2,
        Fixing: 2,
        'Mana Sink': 1,
      });
      expect(getBotRoleTargets([ColorType.Blue, ColorType.White])).toEqual({
        'Creature Removal': 2,
        'Card Draw': 3,
        Evasion: 2,
        Fixing: 1,
        'Mana Sink': 1,
      });
      expect(getBotRoleTargets([ColorType.Red, ColorType.White])).toMatchObject({
        'Creature Removal': 3,
        'Card Draw': 3,
      });
      expect(getMissingBotRoles(filled(['{B}', '{G}']))).toEqual(['Creature Removal', 'Fixing']);
      expect(getMissingBotRoles(filled(['{W}', '{U}']))).toEqual(['Card Draw']);
    });

    it('goes back to rarity once every role is filled', () => {
      const drafted = filled(['{W}', '{W}']);
      const rare = card('white-rare', 'White rare', '{W}', RarityType.Rare);
      const fixing = fixer('fixing', '{2}');

      expect(getBotPick([rare, fixing], drafted, 2, () => 0)?.uuid).toBe('white-rare');
    });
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

  it('takes the highest rarity of any color while it has no colors yet', () => {
    const mythic = card('red-mythic', 'Red mythic', '{R}', RarityType.MythicRare);
    const artifact = card('artifact', 'Artifact', '{2}', RarityType.Common, [CardType.Artifact]);

    expect(getBotPick([mythic, artifact], [], 1, () => 0)?.uuid).toBe('red-mythic');
  });

  it('stays open for its first picks before committing to two colors', () => {
    const drafted = [card('white', 'White', '{W}'), card('blue', 'Blue', '{U}')];
    const redRare = card('red-rare', 'Red rare', '{R}', RarityType.Rare);
    const whiteCommon = card('white-common', 'White common', '{W}');

    expect(getBotPick([redRare, whiteCommon], drafted, 1, () => 0)?.uuid).toBe('red-rare');
    expect(
      getBotPick([redRare, whiteCommon], [...drafted, card('w2', 'W2', '{W}')], 1, () => 0)?.uuid,
    ).toBe('white-common');
  });

  it('still picks a card when nothing in the pack fits its colors', () => {
    const drafted = [card('red', 'Red', '{R}'), card('green', 'Green', '{G}')];
    const whiteBlue = card('wu', 'White-blue', '{W}{U}', RarityType.Rare);
    const redWhite = card('rw', 'Red-white', '{R}{W}');

    expect(getBotPick([whiteBlue], drafted, 1, () => 0)?.uuid).toBe('wu');
    // The card sharing a color wins over the higher-rarity card sharing none.
    expect(getBotPick([whiteBlue, redWhite], drafted, 1, () => 0)?.uuid).toBe('rw');
  });

  it('treats a land that makes two colors like a multicolored card', () => {
    const drafted = [
      card('white', 'White', '{W}'),
      card('blue', 'Blue', '{U}'),
      card('w2', 'W2', '{W}'),
    ];
    const fitting = land('wu-land', ['{T}: Add {W} or {U}.']);
    const offColor = land('rg-land', ['{T}: Add {R} or {G}.']);
    const red = card('red', 'Red', '{R}');

    expect(getBotPick([fitting, red], drafted, 1, () => 0)?.uuid).toBe('wu-land');
    expect(getBotPick([offColor, red], drafted, 1, () => 0)?.uuid).toBe('red');
  });

  it('breaks rarity ties with the card votes', () => {
    const liked = withVotes(card('liked', 'Liked', '{W}'), 3);
    const disliked = withVotes(card('disliked', 'Disliked', '{W}'), 3, 5);
    const plain = card('plain', 'Plain', '{W}');

    expect(getBotPick([disliked, plain, liked], [], 1, () => 0)?.uuid).toBe('liked');
  });

  it('gives every bot a card on every pick', () => {
    const costs = ['{W}{U}', '{U}{B}', '{B}{R}', '{R}{G}', '{G}{W}', '{W}{B}', '{U}{R}', '{B}{G}'];
    const goldPool = [
      ...costs.flatMap((cost, color) =>
        Array.from({ length: 8 }, (_, index) =>
          card(`gold-${color}-${index}`, `Gold ${color}-${index}`, cost),
        ),
      ),
      ...Array.from({ length: 30 }, (_, index) =>
        card(`uncommon-${index}`, `Uncommon ${index}`, '{W}{U}', RarityType.Uncommon),
      ),
      ...Array.from({ length: 30 }, (_, index) =>
        card(`rare-${index}`, `Rare ${index}`, '{B}{G}', RarityType.Rare),
      ),
    ];
    let seed = 1;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let draft = createDraft(goldPool, goldPool, random);
    while (!draft.complete) draft = selectUserCard(draft, draft.packs[0][0].uuid, random);

    expect(draft.botCards.map(cards => cards.length)).toEqual(Array(7).fill(45));
  });

  it('never fills packs with tokens, emblems or basic lands', () => {
    const cards = [
      card('common', 'Common', '{W}'),
      card('token', 'Token', '', RarityType.Common, [CardType.Token]),
      card('emblem', 'Emblem', '', RarityType.Common, [CardType.Emblem]),
      card('basic', 'Plains', '', RarityType.Common, [CardType.BasicLand]),
    ];
    const packs = generateDraftPacks(cards, cards, () => 0.5);
    const fillers = packs.flat(2).filter(entry => !['common', 'basic'].includes(entry.uuid));

    expect(fillers).toEqual([]);
    // The basic land only takes the land slot, once per pack.
    packs.flat().forEach(pack => {
      expect(pack.filter(entry => entry.uuid === 'basic')).toHaveLength(1);
    });
  });

  it('opens empty packs when nothing in the pool can be drafted', () => {
    const tokens = [card('token', 'Token', '', RarityType.Common, [CardType.Token])];
    const draft = createDraft(tokens, tokens, () => 0.5);

    expect(draft.packs[0]).toEqual([]);
    expect(selectUserCard(draft, 'token', () => 0.5)).toBe(draft);
  });

  it('uses an unopened mythic before repeating a rare', () => {
    const cards = [
      ...Array.from({ length: 4 }, (_, index) =>
        card(`rare-${index}`, `Rare ${index}`, '{1}', RarityType.Rare),
      ),
      ...Array.from({ length: 20 }, (_, index) =>
        card(`mythic-${index}`, `Mythic ${index}`, '{1}', RarityType.MythicRare),
      ),
    ];
    const others = [
      ...Array.from({ length: 48 }, (_, index) =>
        card(`uncommon-${index}`, `Uncommon ${index}`, '{1}', RarityType.Uncommon),
      ),
      ...Array.from({ length: 60 }, (_, index) =>
        card(`common-${index}`, `Common ${index}`, '{W}', RarityType.Common),
      ),
      card('land', 'Land', '', RarityType.Common, [CardType.BasicLand]),
    ];
    const packs = generateDraftPacks([...cards, ...others], [...cards, ...others], () => 0.5);
    const rareSlots = packs.flat().map(pack => pack[0].uuid);

    expect(new Set(rareSlots).size).toBe(cards.length);
  });

  it('counts drafted cards per color and lists them as text', () => {
    const cards = [
      card('w1', 'Knight', '{W}'),
      card('w2', 'Knight', '{W}'),
      card('wu', 'Sphinx', '{1}{W}{U}'),
      card('artifact', 'Golem', '{3}', RarityType.Common, [CardType.Artifact]),
    ];

    expect(getColorBreakdown(cards)).toEqual([
      { color: 'white', count: 3 },
      { color: 'blue', count: 1 },
      { color: 'colorless', count: 1 },
    ]);
    expect(getDraftCardList(cards)).toBe('2 Knight\n1 Golem\n1 Sphinx');
  });

  describe('balancing colors per rarity', () => {
    // Green has far more cards than white in every rarity; white still has enough copies to
    // fill half the slots.
    const lopsided = [
      ...Array.from({ length: 60 }, (_, index) =>
        card(`green-c-${index}`, `Green C${index}`, '{G}', RarityType.Common),
      ),
      ...Array.from({ length: 40 }, (_, index) =>
        card(`white-c-${index}`, `White C${index}`, '{W}', RarityType.Common),
      ),
      ...Array.from({ length: 70 }, (_, index) =>
        card(`green-u-${index}`, `Green U${index}`, '{G}', RarityType.Uncommon),
      ),
      ...Array.from({ length: 35 }, (_, index) =>
        card(`white-u-${index}`, `White U${index}`, '{W}', RarityType.Uncommon),
      ),
      ...Array.from({ length: 40 }, (_, index) =>
        card(`green-r-${index}`, `Green R${index}`, '{G}', RarityType.Rare),
      ),
      ...Array.from({ length: 20 }, (_, index) =>
        card(`white-r-${index}`, `White R${index}`, '{W}', RarityType.Rare),
      ),
    ];
    const seeded = () => {
      let seed = 42;
      return () => {
        seed = (seed * 1664525 + 1013904223) % 2 ** 32;
        return seed / 2 ** 32;
      };
    };
    const colorCounts = (balanceColors: boolean) => {
      const counts = new Map<string, number>();
      generateDraftPacks(lopsided, lopsided, seeded(), { balanceColors })
        .flat(2)
        .forEach(entry => {
          const key = `${entry.rarity} ${entry.uuid.split('-')[0]}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        });
      return counts;
    };

    it('opens every color about equally often in each rarity', () => {
      const counts = colorCounts(true);

      // Without a land slot, filler cards top the packs up, so the totals vary a little.
      [RarityType.Common, RarityType.Uncommon, RarityType.Rare].forEach(rarity => {
        const green = counts.get(`${rarity} green`)!;
        const white = counts.get(`${rarity} white`)!;
        expect(Math.abs(green - white)).toBeLessThanOrEqual(1);
      });
      expect(counts.get('Rare green')! + counts.get('Rare white')!).toBeGreaterThanOrEqual(24);
    });

    describe('once every card of a rarity is used up', () => {
      // 25 uncommons can fill 50 of the 96 uncommon slots; the rest have to be repeats. With five
      // white uncommons a pack can still take four different ones.
      const small = [
        ...lopsided.filter(entry => entry.rarity !== RarityType.Uncommon),
        ...Array.from({ length: 20 }, (_, index) =>
          card(`green-u-${index}`, `Green U${index}`, '{G}', RarityType.Uncommon),
        ),
        ...Array.from({ length: 5 }, (_, index) =>
          card(`white-u-${index}`, `White U${index}`, '{W}', RarityType.Uncommon),
        ),
      ];
      const uncommonUuids = small
        .filter(entry => entry.rarity === RarityType.Uncommon)
        .map(entry => entry.uuid);
      // The uncommons in the order they were opened: round by round, pack by pack.
      const openedUncommons = () =>
        generateDraftPacks(small, small, seeded(), { balanceColors: true })
          .flat(2)
          .filter(entry => entry.rarity === RarityType.Uncommon);

      it('only repeats an uncommon after every uncommon was opened twice', () => {
        const copies = new Map<string, number>();
        openedUncommons().forEach(entry => {
          if ((copies.get(entry.uuid) ?? 0) >= 2) {
            uncommonUuids.forEach(uuid => expect(copies.get(uuid) ?? 0).toBeGreaterThanOrEqual(2));
          }
          copies.set(entry.uuid, (copies.get(entry.uuid) ?? 0) + 1);
        });
      });

      it('evens out the colors with the repeats, taking turns between the cards', () => {
        const opened = openedUncommons();
        const white = opened.filter(entry => entry.uuid.startsWith('white-u-'));
        const green = opened.filter(entry => entry.uuid.startsWith('green-u-'));
        expect(Math.abs(white.length - green.length)).toBeLessThanOrEqual(1);

        const whiteCopies = Array.from({ length: 5 }, (_, index) => `white-u-${index}`).map(
          uuid => white.filter(entry => entry.uuid === uuid).length,
        );
        expect(Math.max(...whiteCopies) - Math.min(...whiteCopies)).toBeLessThanOrEqual(1);
      });
    });

    it('opens the colors as often as the pool has them without balancing', () => {
      const counts = colorCounts(false);

      expect(counts.get('Uncommon green')!).toBeGreaterThan(counts.get('Uncommon white')! + 10);
    });
  });
});
