import { describe, expect, it } from 'vitest';
import CardInterface from '../interfaces/CardInterface';
import { CardState } from '../interfaces/enums';
import {
  DEFAULT_DRAFT_CARD_POOL,
  DraftCardPoolSource,
  getDraftCardPool,
  toDraftCardPoolSource,
} from './draftCardPool';

const card = (uuid: string, state: CardState, likes: string[] = []) =>
  ({ uuid, meta: { state, likes, dislikes: [] } }) as unknown as CardInterface;

const approved = card('approved', CardState.Approved);
const liked = card('liked', CardState.Rate, ['me']);
const likedByOthers = card('liked-by-others', CardState.Rate, ['someone']);
const idea = card('idea', CardState.Draft);
const allCards = [approved, liked, likedByOthers, idea];

const poolOf = (source: DraftCardPoolSource) =>
  getDraftCardPool(source, { filteredCards: [idea], allCards, userUuid: 'me' }).map(c => c.uuid);

describe('getDraftCardPool', () => {
  it('takes all approved cards, whatever the filters show', () => {
    expect(poolOf(DraftCardPoolSource.Approved)).toEqual(['approved']);
  });

  it('adds the cards the current user liked to the approved cards', () => {
    expect(poolOf(DraftCardPoolSource.ApprovedAndLiked)).toEqual(['approved', 'liked']);
  });

  it('takes the cards the collection shows for the current filters', () => {
    expect(poolOf(DraftCardPoolSource.CurrentFilters)).toEqual(['idea']);
  });
});

describe('toDraftCardPoolSource', () => {
  it('reads a stored choice and falls back to the default for anything else', () => {
    expect(toDraftCardPoolSource('approved')).toBe(DraftCardPoolSource.Approved);
    expect(toDraftCardPoolSource('nonsense')).toBe(DEFAULT_DRAFT_CARD_POOL);
  });
});
