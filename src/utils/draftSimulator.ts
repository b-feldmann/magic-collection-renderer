import CardInterface from '../interfaces/CardInterface';
import { CardType, ColorType, RarityType } from '../interfaces/enums';
import cardToColor from './cardToColor';
import { getConvertedManaCost } from './sortAccessors';
import { openSamplePack } from './samplePack';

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
  complete: boolean;
}

const PLAYER_COUNT = 8;
const PICKS_PER_ROUND = 15;
const TOTAL_ROUNDS = 3;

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

const isCreature = (card: CardInterface) => card.front.cardTypes?.includes(CardType.Creature);

const openDraftPacks = (
  cards: CardInterface[],
  allCards: CardInterface[],
  random: () => number,
): CardInterface[][] =>
  Array.from({ length: PLAYER_COUNT }, () => {
    const pack = openSamplePack(cards, allCards, random).cards.map(entry => entry.card);
    const fallbackPool = cards.length ? cards : allCards;
    while (pack.length < PICKS_PER_ROUND && fallbackPool.length) {
      pack.push(fallbackPool[randomIndex(fallbackPool.length, random)]);
    }
    return pack;
  });

const directionFor = (round: DraftRound): DraftDirection =>
  round === 2 ? 'counter-clockwise' : 'clockwise';

const nextPackIndex = (index: number, direction: DraftDirection) =>
  direction === 'clockwise'
    ? (index - 1 + PLAYER_COUNT) % PLAYER_COUNT
    : (index + 1) % PLAYER_COUNT;

const rotatePacks = (packs: CardInterface[][], direction: DraftDirection) =>
  packs.map((_, index) => [...packs[nextPackIndex(index, direction)]]);

const pickHighestRarity = (cards: CardInterface[], random: () => number) => {
  const highestRarity = Math.max(...cards.map(card => rarityRank(card.rarity)));
  const highest = cards.filter(card => rarityRank(card.rarity) === highestRarity);
  return highest[randomIndex(highest.length, random)];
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

const isLegalCard = (card: CardInterface, drafted: CardInterface[]) => {
  if (!isMulticolored(card)) return true;
  const draftedColors = new Set(colorCounts(drafted).keys());
  return colorsFor(card).every(color => draftedColors.has(color));
};

const eligibleForColors = (cards: CardInterface[], drafted: CardInterface[]) => {
  const counts = colorCounts(drafted);
  const topColors = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([color]) => color);
  const topColorSet = new Set(topColors);

  return cards.filter(candidate => {
    if (!isLegalCard(candidate, drafted)) return false;
    if (isColorless(candidate) || isMulticolored(candidate)) return true;
    const candidateColors = colorsFor(candidate);
    return topColorSet.has(candidateColors[0]);
  });
};

export const getBotPick = (
  available: CardInterface[],
  drafted: CardInterface[],
  round: DraftRound,
  random: () => number = Math.random,
): CardInterface | undefined => {
  if (!available.length) return undefined;

  const legalCards = available.filter(candidate => isLegalCard(candidate, drafted));
  if (!legalCards.length) return undefined;
  const preferred = eligibleForColors(available, drafted);
  const colorCandidates = preferred.length ? preferred : legalCards;
  const draftedCreatureCount = drafted.filter(isCreature).length;
  const shouldPreferCreature =
    round >= 2 && (drafted.length === 0 || draftedCreatureCount / drafted.length < 0.6);
  const creatureCandidates = shouldPreferCreature
    ? colorCandidates.filter(isCreature)
    : colorCandidates;

  return pickHighestRarity(
    creatureCandidates.length ? creatureCandidates : colorCandidates,
    random,
  );
};

export const createDraft = (
  cards: CardInterface[],
  allCards: CardInterface[] = cards,
  random: () => number = Math.random,
): DraftState => ({
  round: 1,
  pick: 1,
  direction: directionFor(1),
  packs: openDraftPacks(cards, allCards, random),
  cards,
  allCards,
  userCards: [],
  botCards: Array.from({ length: PLAYER_COUNT - 1 }, () => []),
  complete: false,
});

export const selectUserCard = (
  state: DraftState,
  cardUuid: string,
  random: () => number = Math.random,
): DraftState => {
  if (state.complete) return state;
  const userPack = state.packs[0];
  const selectedIndex = userPack.findIndex(card => card.uuid === cardUuid);
  if (selectedIndex < 0) throw new Error('Card is not in the user pack');

  const packs = state.packs.map(pack => [...pack]);
  const selected = packs[0].splice(selectedIndex, 1)[0];
  const userCards = [...state.userCards, selected];
  const botCards = state.botCards.map(cards => [...cards]);

  for (let player = 1; player < PLAYER_COUNT; player += 1) {
    const botPack = packs[player];
    const botPick = getBotPick(botPack, botCards[player - 1], state.round, random);
    if (!botPick) continue;
    const botIndex = botPack.findIndex(card => card.uuid === botPick.uuid);
    if (botIndex >= 0) {
      botCards[player - 1].push(botPack.splice(botIndex, 1)[0]);
    }
  }

  const isLastPick = state.pick === PICKS_PER_ROUND;
  const isLastRound = state.round === TOTAL_ROUNDS;
  if (isLastPick && isLastRound) {
    return {
      ...state,
      packs,
      userCards,
      botCards,
      complete: true,
    };
  }

  if (isLastPick) {
    const nextRound = (state.round + 1) as DraftRound;
    return {
      ...state,
      round: nextRound,
      pick: 1,
      direction: directionFor(nextRound),
      packs: openDraftPacks(state.cards, state.allCards, random),
      userCards,
      botCards,
    };
  }

  return {
    ...state,
    pick: state.pick + 1,
    packs: rotatePacks(packs, state.direction),
    userCards,
    botCards,
  };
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
