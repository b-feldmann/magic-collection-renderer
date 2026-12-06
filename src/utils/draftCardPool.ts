import CardInterface from '../interfaces/CardInterface';
import { CardState } from '../interfaces/enums';

/** Which cards a draft opens its packs from. */
export enum DraftCardPoolSource {
  Approved = 'approved',
  ApprovedAndLiked = 'approved-and-liked',
  CurrentFilters = 'current-filters',
}

export const DRAFT_CARD_POOL_OPTIONS: { value: DraftCardPoolSource; label: string }[] = [
  { value: DraftCardPoolSource.Approved, label: 'All approved cards' },
  { value: DraftCardPoolSource.ApprovedAndLiked, label: 'Approved + cards you liked' },
  { value: DraftCardPoolSource.CurrentFilters, label: 'Current filters' },
];

// Drafting from what the collection shows was the only pool before the choice existed.
export const DEFAULT_DRAFT_CARD_POOL = DraftCardPoolSource.CurrentFilters;

export const toDraftCardPoolSource = (value: string): DraftCardPoolSource =>
  Object.values(DraftCardPoolSource).find(source => source === value) ?? DEFAULT_DRAFT_CARD_POOL;

const isApproved = (card: CardInterface) => card.meta?.state === CardState.Approved;

/**
 * The cards of the chosen pool. Approved and liked cards come from the whole collection, whatever
 * the filters and the open tab show; `filteredCards` are the cards the collection shows.
 */
export const getDraftCardPool = (
  source: DraftCardPoolSource,
  {
    filteredCards,
    allCards,
    userUuid,
  }: { filteredCards: CardInterface[]; allCards: CardInterface[]; userUuid: string },
): CardInterface[] => {
  switch (source) {
    case DraftCardPoolSource.Approved:
      return allCards.filter(isApproved);
    case DraftCardPoolSource.ApprovedAndLiked:
      return allCards.filter(
        card => isApproved(card) || Boolean(card.meta?.likes?.includes(userUuid)),
      );
    default:
      return filteredCards;
  }
};

/** Why a pool without draftable cards can't open packs, and what to change. */
export const emptyDraftCardPoolMessage = (source: DraftCardPoolSource): string => {
  const notCounted = "Tokens, emblems, basic lands and Colony lands don't count";
  switch (source) {
    case DraftCardPoolSource.Approved:
      return `There are no approved cards to open packs from. ${notCounted}; approve more cards or choose another card pool.`;
    case DraftCardPoolSource.ApprovedAndLiked:
      return `There are no approved or liked cards to open packs from. ${notCounted}; like or approve more cards or choose another card pool.`;
    default:
      return `There are no draftable cards to open packs from. ${notCounted}; show more cards in the collection or choose another card pool.`;
  }
};
