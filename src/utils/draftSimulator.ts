import CardInterface from '../interfaces/CardInterface';
import { CardType, ColorType, RarityType } from '../interfaces/enums';
import cardToColor from './cardToColor';
import { getHybridColors, getSingleColor } from './getLandColor';
import { getConvertedManaCost } from './sortAccessors';
import { openSamplePack, PackConstraints, pickBalanced } from './samplePack';
import { getVariantGroups } from './cardVariants';
import { getAutomaticCardTags } from './cardTags';

export type DraftDirection = 'clockwise' | 'counter-clockwise';
export type DraftRound = 1 | 2 | 3;

export interface DraftState {
  round: DraftRound;
  pick: number;
  direction: DraftDirection;
  packs: CardInterface[][];
  cards: CardInterface[];
  allCards: CardInterface[];
  userCards: CardInterface[];
  botCards: CardInterface[][];
  generatedPacks: CardInterface[][][];
  pool: DraftPoolSummary;
  complete: boolean;
}

export interface DraftPoolSummary {
  commons: number;
  uncommons: number;
  rares: number;
  mythics: number;
  total: number;
  warnings: string[];
}

/** How packs are filled from the pool. */
export interface DraftPackOptions {
  /** Pick the cards of every rarity so each color shows up about as often as the others. */
  balanceColors?: boolean;
}

export const PLAYER_COUNT = 8;
export const PICKS_PER_ROUND = 15;
export const TOTAL_ROUNDS = 3;
const TOTAL_PACKS = PLAYER_COUNT * TOTAL_ROUNDS;
const REQUIRED_RARES_AND_MYTHICS = TOTAL_PACKS;
const REQUIRED_UNCOMMONS = Math.ceil((TOTAL_PACKS * 4) / 2);
const REQUIRED_COMMONS = Math.ceil((TOTAL_PACKS * 9) / 4);
const MAX_COPIES: PackConstraints['maxCopies'] = {
  [RarityType.Rare]: 1,
  [RarityType.MythicRare]: 1,
  [RarityType.Uncommon]: 2,
  [RarityType.Common]: 4,
};

const randomIndex = (length: number, random: () => number) =>
  Math.min(length - 1, Math.max(0, Math.floor(random() * length)));

const rarityRank = (rarity: RarityType) => Object.values(RarityType).indexOf(rarity);

const colorsFor = (card: CardInterface): ColorType[] => {
  const { allColors, color } = cardToColor(card.front, card.manaCost);
  return allColors.length ? allColors : [color];
};

const isColorless = (card: CardInterface) =>
  cardToColor(card.front, card.manaCost).color === ColorType.Colorless;

const isMulticolored = (card: CardInterface) => colorsFor(card).length > 1;

const isHybridCard = (card: CardInterface) =>
  card.manaCost.split(/\}\{|\{|\}/).some(cost => getHybridColors(cost) !== null);

const hybridRequirements = (card: CardInterface) => {
  const requiredColors: ColorType[] = [];
  const hybridColors: ColorType[][] = [];

  card.manaCost.split(/\}\{|\{|\}/).forEach(cost => {
    const colors = getHybridColors(cost);
    if (colors) {
      hybridColors.push(colors);
      return;
    }

    const color = getSingleColor(cost);
    if (color !== ColorType.Colorless) requiredColors.push(color);
  });

  return { requiredColors, hybridColors };
};

const isRareOrMythic = (card: CardInterface) =>
  card.rarity === RarityType.Rare || card.rarity === RarityType.MythicRare;

const isCreature = (card: CardInterface) => card.front.cardTypes?.includes(CardType.Creature);

const draftableCards = (cards: CardInterface[], allCards: CardInterface[]) =>
  getVariantGroups(cards, allCards)
    .map(group => group[0])
    .filter(card => {
      const types = card.front.cardTypes || [];
      return (
        !types.includes(CardType.Token) &&
        !types.includes(CardType.Emblem) &&
        !types.includes(CardType.BasicLand) &&
        !(
          card.rarity === RarityType.Common &&
          types.includes(CardType.Land) &&
          /\bcolony\b/i.test(card.front.cardSubTypes || '')
        )
      );
    });

export const getDraftPoolSummary = (
  cards: CardInterface[],
  allCards: CardInterface[] = cards,
): DraftPoolSummary => {
  const counts = draftableCards(cards, allCards).reduce(
    (summary, card) => {
      if (card.rarity === RarityType.Common) summary.commons += 1;
      if (card.rarity === RarityType.Uncommon) summary.uncommons += 1;
      if (card.rarity === RarityType.Rare) summary.rares += 1;
      if (card.rarity === RarityType.MythicRare) summary.mythics += 1;
      summary.total += 1;
      return summary;
    },
    { commons: 0, uncommons: 0, rares: 0, mythics: 0, total: 0, warnings: [] as string[] },
  );
  const warnings: string[] = [];
  const highRarityCount = counts.rares + counts.mythics;
  if (highRarityCount < REQUIRED_RARES_AND_MYTHICS) {
    warnings.push(
      `Rares and mythics: ${highRarityCount} available for ${REQUIRED_RARES_AND_MYTHICS} rare/mythic slots.`,
    );
  }
  if (counts.uncommons < REQUIRED_UNCOMMONS) {
    warnings.push(
      `Uncommons: ${counts.uncommons} available for ${TOTAL_PACKS * 4} slots at 2 copies each.`,
    );
  }
  if (counts.commons < REQUIRED_COMMONS) {
    warnings.push(
      `Commons: ${counts.commons} available for ${TOTAL_PACKS * 9} slots at 4 copies each.`,
    );
  }
  counts.warnings = warnings;
  return counts;
};

const recordPack = (pack: CardInterface[], usage: Map<string, number>) => {
  pack.forEach(card => {
    const types = card.front.cardTypes || [];
    if (
      types.includes(CardType.BasicLand) ||
      (types.includes(CardType.Land) && /\bcolony\b/i.test(card.front.cardSubTypes || ''))
    ) {
      return;
    }
    if (
      card.rarity !== RarityType.Rare &&
      card.rarity !== RarityType.MythicRare &&
      card.rarity !== RarityType.Uncommon &&
      card.rarity !== RarityType.Common
    ) {
      return;
    }
    usage.set(card.uuid, (usage.get(card.uuid) ?? 0) + 1);
  });
};

export const generateDraftPacks = (
  cards: CardInterface[],
  allCards: CardInterface[],
  random: () => number,
  { balanceColors = false }: DraftPackOptions = {},
): CardInterface[][][] => {
  const fillerPool = draftableCards(cards, allCards);
  // Without draftable cards there is nothing to open: the land slot alone doesn't make a pack.
  if (!fillerPool.length) {
    return Array.from({ length: TOTAL_ROUNDS }, () =>
      Array.from({ length: PLAYER_COUNT }, () => []),
    );
  }
  const usage = new Map<string, number>();
  // Shared by all packs, so the colors even out over the whole draft.
  const colorUsage = balanceColors ? new Map<string, number>() : undefined;
  const generatedPacks: CardInterface[][][] = [];
  for (let round = 0; round < TOTAL_ROUNDS; round += 1) {
    generatedPacks.push(
      Array.from({ length: PLAYER_COUNT }, () => {
        const constraints: PackConstraints = { usage, maxCopies: MAX_COPIES, colorUsage };
        const pack = openSamplePack(cards, allCards, random, constraints).cards.map(
          entry => entry.card,
        );
        recordPack(pack, usage);
        // Small pools can't fill every slot; top the pack up with other draftable cards,
        // preferring ones still under their copy limit and not already in this pack.
        while (pack.length < PICKS_PER_ROUND && fillerPool.length) {
          const underLimit = fillerPool.filter(card => {
            const maxCopies = MAX_COPIES[card.rarity];
            return maxCopies === undefined || (usage.get(card.uuid) ?? 0) < maxCopies;
          });
          const notInPack = (candidates: CardInterface[]) =>
            candidates.filter(card => !pack.some(entry => entry.uuid === card.uuid));
          const candidates = [
            notInPack(underLimit),
            underLimit,
            notInPack(fillerPool),
            fillerPool,
          ].find(list => list.length)!;
          const sample = candidates[randomIndex(candidates.length, random)];
          // Balancing keeps the filler's rarity and evens out the colors within it; the candidates
          // are only cards under their copy limit while there are any.
          const filler = colorUsage
            ? pickBalanced(
                candidates.filter(card => card.rarity === sample.rarity),
                1,
                random,
                colorUsage,
                card => usage.get(card.uuid) ?? 0,
              )[0]
            : sample;
          pack.push(filler);
          recordPack([filler], usage);
        }
        return pack;
      }),
    );
  }
  return generatedPacks;
};

const openDraftPacks = (
  cards: CardInterface[],
  allCards: CardInterface[],
  random: () => number,
  options: DraftPackOptions,
): { packs: CardInterface[][][]; pool: DraftPoolSummary } => {
  const packs = generateDraftPacks(cards, allCards, random, options);
  return { packs, pool: getDraftPoolSummary(cards, allCards) };
};

export const directionFor = (round: DraftRound): DraftDirection =>
  round === 2 ? 'counter-clockwise' : 'clockwise';

const nextPackIndex = (index: number, direction: DraftDirection) =>
  direction === 'clockwise'
    ? (index - 1 + PLAYER_COUNT) % PLAYER_COUNT
    : (index + 1) % PLAYER_COUNT;

const rotatePacks = (packs: CardInterface[][], direction: DraftDirection) =>
  packs.map((_, index) => [...packs[nextPackIndex(index, direction)]]);

// Votes on the card (likes minus dislikes) break ties between cards of the same rarity.
const cardScore = (card: CardInterface) =>
  (card.meta?.likes?.length ?? 0) - (card.meta?.dislikes?.length ?? 0);

const pickBest = (cards: CardInterface[], random: () => number) => {
  const highestRarity = Math.max(...cards.map(card => rarityRank(card.rarity)));
  const highest = cards.filter(card => rarityRank(card.rarity) === highestRarity);
  const bestScore = Math.max(...highest.map(cardScore));
  const best = highest.filter(card => cardScore(card) === bestScore);
  return best[randomIndex(best.length, random)];
};

const colorCounts = (cards: CardInterface[]) => {
  const counts = new Map<ColorType, number>();
  cards.forEach(card => {
    colorsFor(card)
      .filter(color => color !== ColorType.Colorless)
      .forEach(color => counts.set(color, (counts.get(color) ?? 0) + 1));
  });
  return counts;
};

// Multicolored cards (including lands that make more than one color) need the bot's colors.
const isLegalCard = (card: CardInterface, drafted: CardInterface[]) => {
  if (!isMulticolored(card)) return true;
  const draftedColors = new Set(colorCounts(drafted).keys());
  const cardColors = colorsFor(card);

  if (draftedColors.size < 2) return true;

  if (isHybridCard(card)) {
    const { requiredColors, hybridColors } = hybridRequirements(card);
    return (
      requiredColors.every(color => draftedColors.has(color)) &&
      hybridColors.every(colors => colors.some(color => draftedColors.has(color)))
    );
  }

  if (cardColors.length > 2) {
    return cardColors.filter(color => draftedColors.has(color)).length >= 2;
  }

  return cardColors.every(color => draftedColors.has(color));
};

/** The bot's (or player's) two most-picked colors, most picked first. */
export const getMainColors = (drafted: CardInterface[]): ColorType[] =>
  [...colorCounts(drafted).entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([color]) => color);

// Bots stay open for their first picks and until they have two colors; then they only take
// cards in those colors, colorless cards and multicolored cards that fit.
const BOT_OPEN_PICKS = 3;

const eligibleForColors = (cards: CardInterface[], drafted: CardInterface[]) => {
  const legalCards = cards.filter(candidate => isLegalCard(candidate, drafted));
  const topColors = new Set(getMainColors(drafted));
  if (drafted.length < BOT_OPEN_PICKS || topColors.size < 2) return legalCards;

  return legalCards.filter(candidate => {
    if (isColorless(candidate) || isMulticolored(candidate)) return true;
    return topColors.has(colorsFor(candidate)[0]);
  });
};

// When nothing in the pack fits, the bot still takes the card that shares most of its colors.
const closestFit = (cards: CardInterface[], drafted: CardInterface[]) => {
  const draftedColors = new Set(colorCounts(drafted).keys());
  const overlap = (card: CardInterface) =>
    colorsFor(card).filter(color => draftedColors.has(color)).length;
  const bestOverlap = Math.max(...cards.map(overlap));
  return cards.filter(card => overlap(card) === bestOverlap);
};

// Roles a bot fills from pack two on, by the card tags the Limited balance view uses.
export const BOT_ROLES = [
  'Creature Removal',
  'Card Draw',
  'Evasion',
  'Fixing',
  'Mana Sink',
] as const;
export type BotRole = (typeof BOT_ROLES)[number];

const roleCache = new WeakMap<CardInterface, Set<string>>();

// Tags set on the card plus the ones its rules text implies (saved tags can be out of date).
const cardRoles = (card: CardInterface): Set<string> => {
  let roles = roleCache.get(card);
  if (!roles) {
    roles = new Set([...(card.tags || []), ...getAutomaticCardTags(card, [])]);
    roleCache.set(card, roles);
  }
  return roles;
};

/**
 * How many cards of each role a bot wants: 2 removal, 2 card draw, 2 evasion, 1 fixing and
 * 1 mana sink. Red and black want 3 removal, blue and red 3 card draw and green 2 fixing.
 */
export const getBotRoleTargets = (mainColors: ColorType[]): Record<BotRole, number> => {
  const has = (...colors: ColorType[]) => colors.some(color => mainColors.includes(color));
  return {
    'Creature Removal': has(ColorType.Red, ColorType.Black) ? 3 : 2,
    'Card Draw': has(ColorType.Blue, ColorType.Red) ? 3 : 2,
    Evasion: 2,
    Fixing: has(ColorType.Green) ? 2 : 1,
    'Mana Sink': 1,
  };
};

/** The roles the drafted cards don't fill yet for the bot's main colors. */
export const getMissingBotRoles = (drafted: CardInterface[]): BotRole[] => {
  const targets = getBotRoleTargets(getMainColors(drafted));
  return BOT_ROLES.filter(
    role => drafted.filter(card => cardRoles(card).has(role)).length < targets[role],
  );
};

export const getBotPick = (
  available: CardInterface[],
  drafted: CardInterface[],
  round: DraftRound,
  random: () => number = Math.random,
): CardInterface | undefined => {
  if (!available.length) return undefined;

  const legalCards = available.filter(candidate => isLegalCard(candidate, drafted));
  if (!legalCards.length) return pickBest(closestFit(available, drafted), random);
  const preferred = eligibleForColors(available, drafted);
  const colorCandidates = preferred.length ? preferred : legalCards;
  // From pack two on, a card that fills a missing role beats one that doesn't, but never a rare
  // or mythic: with one in the pack, only rare and mythic role cards count.
  const missingRoles = round >= 2 ? getMissingBotRoles(drafted) : [];
  const hasRareOrMythic = colorCandidates.some(isRareOrMythic);
  const roleCandidates = colorCandidates.filter(
    candidate =>
      (!hasRareOrMythic || isRareOrMythic(candidate)) &&
      missingRoles.some(role => cardRoles(candidate).has(role)),
  );
  const candidates = roleCandidates.length ? roleCandidates : colorCandidates;
  const draftedCreatureCount = drafted.filter(isCreature).length;
  const shouldPreferCreature =
    round >= 2 && (drafted.length === 0 || draftedCreatureCount / drafted.length < 0.6);
  const creatureCandidates = shouldPreferCreature ? candidates.filter(isCreature) : candidates;

  return pickBest(creatureCandidates.length ? creatureCandidates : candidates, random);
};

export const createDraft = (
  cards: CardInterface[],
  allCards: CardInterface[] = cards,
  random: () => number = Math.random,
  options: DraftPackOptions = {},
): DraftState => {
  const generated = openDraftPacks(cards, allCards, random, options);
  return {
    round: 1,
    pick: 1,
    direction: directionFor(1),
    packs: generated.packs[0],
    cards,
    allCards,
    userCards: [],
    botCards: Array.from({ length: PLAYER_COUNT - 1 }, () => []),
    generatedPacks: generated.packs,
    pool: generated.pool,
    complete: false,
  };
};

/** The part of a draft that changes with every pick, with one entry per seat in packs/drafted. */
export interface DraftProgress {
  round: DraftRound;
  pick: number;
  direction: DraftDirection;
  packs: CardInterface[][];
  drafted: CardInterface[][];
  generatedPacks: CardInterface[][][];
  complete: boolean;
}

/**
 * Takes one card out of every seat's pack — the card in `picks` for that seat, or a bot pick when
 * there is none (or it isn't in the pack) — then passes the packs on or opens the next round.
 */
export const advanceDraftPicks = <T extends DraftProgress>(
  progress: T,
  picks: (string | undefined)[],
  random: () => number = Math.random,
): T => {
  if (progress.complete) return progress;
  const packs = progress.packs.map(pack => [...pack]);
  const drafted = progress.drafted.map(cards => [...cards]);

  packs.forEach((pack, seat) => {
    const chosenIndex = pack.findIndex(card => card.uuid === picks[seat]);
    const botPick =
      chosenIndex < 0 ? getBotPick(pack, drafted[seat], progress.round, random) : undefined;
    const index =
      chosenIndex >= 0 ? chosenIndex : pack.findIndex(card => card.uuid === botPick?.uuid);
    if (index >= 0) drafted[seat].push(pack.splice(index, 1)[0]);
  });

  const isLastPick = progress.pick === PICKS_PER_ROUND;
  const isLastRound = progress.round === TOTAL_ROUNDS;
  if (isLastPick && isLastRound) {
    return { ...progress, packs, drafted, complete: true };
  }

  if (isLastPick) {
    const nextRound = (progress.round + 1) as DraftRound;
    return {
      ...progress,
      round: nextRound,
      pick: 1,
      direction: directionFor(nextRound),
      packs: progress.generatedPacks[nextRound - 1].map(pack => [...pack]),
      drafted,
    };
  }

  return {
    ...progress,
    pick: progress.pick + 1,
    packs: rotatePacks(packs, progress.direction),
    drafted,
  };
};

export const selectUserCard = (
  state: DraftState,
  cardUuid: string,
  random: () => number = Math.random,
): DraftState => {
  if (state.complete) return state;
  // A stale click (e.g. a fast double-click) can name a card that has already been passed on.
  if (!state.packs[0]?.some(card => card.uuid === cardUuid)) return state;

  const { drafted, ...next } = advanceDraftPicks(
    { ...state, drafted: [state.userCards, ...state.botCards] },
    [cardUuid],
    random,
  );
  return { ...next, userCards: drafted[0], botCards: drafted.slice(1) };
};

export const getSortedDraftCards = (cards: CardInterface[]) =>
  [...cards].sort((a, b) => {
    const cmcDifference = getConvertedManaCost(a.manaCost) - getConvertedManaCost(b.manaCost);
    if (cmcDifference) return cmcDifference;
    const colorDifference =
      Object.values(ColorType).indexOf(cardToColor(a.front, a.manaCost).color) -
      Object.values(ColorType).indexOf(cardToColor(b.front, b.manaCost).color);
    if (colorDifference) return colorDifference;
    return a.front.name.localeCompare(b.front.name);
  });

const BREAKDOWN_COLORS = [
  ColorType.White,
  ColorType.Blue,
  ColorType.Black,
  ColorType.Red,
  ColorType.Green,
  ColorType.Colorless,
];

/**
 * How many drafted cards are in each color. A multicolored card counts once for each of its
 * colors; colors without cards are left out.
 */
export const getColorBreakdown = (
  cards: CardInterface[],
): { color: ColorType; count: number }[] => {
  const counts = new Map<ColorType, number>();
  cards.forEach(card => {
    const colors = isColorless(card) ? [ColorType.Colorless] : colorsFor(card);
    colors.forEach(color => counts.set(color, (counts.get(color) ?? 0) + 1));
  });
  return BREAKDOWN_COLORS.flatMap(color => {
    const count = counts.get(color) ?? 0;
    return count ? [{ color, count }] : [];
  });
};

/** The drafted cards as a plain-text list ("2 Card name" per line), sorted like the piles. */
export const getDraftCardList = (cards: CardInterface[]): string => {
  const counts = new Map<string, number>();
  getSortedDraftCards(cards).forEach(card =>
    counts.set(card.name, (counts.get(card.name) ?? 0) + 1),
  );
  return [...counts.entries()].map(([name, count]) => `${count} ${name}`).join('\n');
};
