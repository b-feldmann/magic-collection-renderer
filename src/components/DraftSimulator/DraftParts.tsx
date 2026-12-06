import React, { useContext, useEffect, useId, useState } from 'react';
import Button from 'antd/es/button';
import Checkbox from 'antd/es/checkbox';
import Radio from 'antd/es/radio';
import CardInterface from '../../interfaces/CardInterface';
import { ColorType } from '../../interfaces/enums';
import { Store } from '../../store';
import { getImage } from '../../actions/imageActions';
import { getLoadingImageSlots } from '../../utils/cardImages';
import {
  DraftDirection,
  DraftPoolSummary,
  getColorBreakdown,
  getDraftCardList,
  getMainColors,
  getSortedDraftCards,
} from '../../utils/draftSimulator';
import { DRAFT_CARD_POOL_OPTIONS, DraftCardPoolSource } from '../../utils/draftCardPool';
import { getConvertedManaCost } from '../../utils/sortAccessors';
import CardHoverPreview from '../CollectionStats/CardHoverPreview';
import CardRender from '../TemplatingCardRender/index';
import { DRAFTED_CARD_ATTRIBUTE } from './pickTransition';
import styles from './DraftSimulatorModal.module.scss';

export const CARD_WIDTH = 170;

/** Collection numbers and the current state of every card (e.g. a cover that loaded later). */
export interface CardLookup {
  numbers: Map<string, number>;
  current: Map<string, CardInterface>;
  collectionSize: number;
}

export const createCardLookup = (allCards: CardInterface[]): CardLookup => ({
  numbers: new Map(allCards.map((card, index) => [card.uuid, index + 1])),
  current: new Map(allCards.map(card => [card.uuid, card])),
  collectionSize: allCards.length,
});

export const DraftCard = ({
  card,
  onPick,
  lookup,
  width = CARD_WIDTH,
  showName = true,
  disabled = false,
  drafted = false,
}: {
  card: CardInterface;
  /** Gets the clicked card element, so the pick can animate from there. */
  onPick?: (element: HTMLElement) => void;
  lookup: CardLookup;
  width?: number;
  showName?: boolean;
  disabled?: boolean;
  /** Marks the card as one of the user's drafted cards, where a picked card lands. */
  drafted?: boolean;
}) => {
  const { dispatch } = useContext(Store);
  const shown = lookup.current.get(card.uuid) ?? card;
  const collectionNumber = lookup.numbers.get(card.uuid) ?? 0;
  // Uploaded art loads on demand, as in the collection grid.
  useEffect(() => {
    getLoadingImageSlots(shown, false).forEach(slot => getImage(dispatch, shown, slot));
  }, [shown, dispatch]);
  const render = (
    <CardRender
      containerWidth={width}
      {...shown.front}
      cardID={shown.uuid}
      rarity={shown.rarity}
      manaCost={shown.manaCost}
      creator={shown.creator?.name}
      collectionNumber={collectionNumber}
      collectionSize={lookup.collectionSize}
    />
  );
  return (
    <CardHoverPreview
      card={shown}
      collectionNumber={collectionNumber}
      collectionSize={lookup.collectionSize}
      previewWidth={400}
    >
      {onPick ? (
        <button
          type="button"
          className={styles.card}
          aria-label={`Pick ${shown.name}`}
          // Not `disabled`: a disabled button gets no mouse events, so the hover preview would
          // not open for the cards that can't be picked right now.
          aria-disabled={disabled || undefined}
          onClick={event => {
            if (!disabled) onPick(event.currentTarget);
          }}
        >
          {render}
          {showName && <span>{shown.name}</span>}
        </button>
      ) : (
        <div
          className={styles.card}
          role="img"
          aria-label={shown.name}
          {...(drafted ? { [DRAFTED_CARD_ATTRIBUTE]: shown.uuid } : {})}
        >
          {render}
          {showName && <span>{shown.name}</span>}
        </div>
      )}
    </CardHoverPreview>
  );
};

export const colorName = (color: ColorType) => color.charAt(0).toUpperCase() + color.slice(1);

// Keys stay stable when a card is inserted in front: the nth copy of a card keeps its key.
export const withKeys = (cards: CardInterface[]) => {
  const seen = new Map<string, number>();
  return cards.map(card => {
    const copy = seen.get(card.uuid) ?? 0;
    seen.set(card.uuid, copy + 1);
    return { card, key: `${card.uuid}-${copy}` };
  });
};

export const ColorBreakdown = ({ cards, label }: { cards: CardInterface[]; label: string }) => {
  const breakdown = getColorBreakdown(cards);
  if (!breakdown.length) return null;
  return (
    <ul className={styles.colors} aria-label={label}>
      {breakdown.map(({ color, count }) => (
        <li key={color}>
          <span className={styles.colorDot} data-color={color} aria-hidden="true" />
          {colorName(color)} {count}
        </li>
      ))}
    </ul>
  );
};

/** Chooses which cards the packs are opened from and whether their colors are evened out. */
export const CardPoolPicker = ({
  value,
  onChange,
  balanceColors,
  onBalanceColorsChange,
  disabled = false,
}: {
  value: DraftCardPoolSource;
  onChange: (source: DraftCardPoolSource) => void;
  balanceColors: boolean;
  onBalanceColorsChange: (balanceColors: boolean) => void;
  disabled?: boolean;
}) => {
  const labelId = useId();
  const hintId = useId();
  return (
    <div className={styles.cardPool}>
      <div className={styles.cardPoolRow}>
        <span id={labelId} className={styles.cardPoolLabel}>
          Card pool
        </span>
        <Radio.Group
          role="radiogroup"
          aria-labelledby={labelId}
          buttonStyle="solid"
          optionType="button"
          value={value}
          disabled={disabled}
          onChange={event => onChange(event.target.value as DraftCardPoolSource)}
          options={DRAFT_CARD_POOL_OPTIONS}
        />
      </div>
      {/* The hint sits right beside the checkbox, so it reads as part of that option. */}
      <div className={styles.balanceColors}>
        <Checkbox
          checked={balanceColors}
          disabled={disabled}
          onChange={event => onBalanceColorsChange(event.target.checked)}
          aria-describedby={hintId}
        >
          Balance colors per rarity
        </Checkbox>
        <span id={hintId} className={styles.cardPoolHint}>
          {balanceColors
            ? 'Every color shows up about equally often among the commons, uncommons, rares and mythics.'
            : 'Colors show up as often as the card pool has them: a color with more cards opens more often.'}
        </span>
      </div>
    </div>
  );
};

export const PoolSummary = ({ pool }: { pool: DraftPoolSummary }) => (
  <section className={styles.poolSummary} aria-labelledby="draft-pool-heading">
    <h2 id="draft-pool-heading">Draft pool</h2>
    <ul aria-label="Draft pool">
      <li>Commons: {pool.commons} (max 4 copies)</li>
      <li>Uncommons: {pool.uncommons} (max 2 copies)</li>
      <li>Rares: {pool.rares} (max 1 copy)</li>
      <li>Mythics: {pool.mythics} (max 1 copy)</li>
      <li>Total distinct cards: {pool.total}</li>
    </ul>
    {pool.total > 0 && pool.warnings.length > 0 && (
      <p role="alert">
        The draft pool is too small; duplicates will be needed. {pool.warnings.join(' ')}
      </p>
    )}
  </section>
);

/**
 * The cards to pick from. Give it a new `key` for every pick: the cards then slide in from the
 * side the pack is passed from.
 *
 * With `pickedUuid` the pick is made and the pack waits to be passed on: the picked card's slot
 * stays empty and the other cards are greyed out.
 */
export const Pack = ({
  cards,
  lookup,
  onPick,
  direction,
  disabled = false,
  pickedUuid = null,
}: {
  cards: CardInterface[];
  lookup: CardLookup;
  onPick: (cardUuid: string, element: HTMLElement) => void;
  direction: DraftDirection;
  disabled?: boolean;
  pickedUuid?: string | null;
}) => {
  const pickedSlot = pickedUuid ? cards.findIndex(card => card.uuid === pickedUuid) : -1;
  const waiting = pickedUuid !== null;
  return (
    <ul
      className={styles.pack}
      aria-label={waiting ? 'Pack waiting to be passed' : 'Current pack'}
      data-direction={direction}
      data-waiting={waiting || undefined}
    >
      {withKeys(cards).map(({ card, key }, index) => (
        // The slot keeps its place, so the other cards don't move while the pick flies away.
        <li key={key} style={{ '--index': index } as React.CSSProperties}>
          {index === pickedSlot ? null : (
            <DraftCard
              card={card}
              onPick={element => onPick(card.uuid, element)}
              lookup={lookup}
              disabled={disabled || waiting}
            />
          )}
        </li>
      ))}
    </ul>
  );
};

export type CopyResult = 'copied' | 'failed' | null;

/** Copies a card list to the clipboard and remembers how that went until `reset`. */
export const useCopyCardList = () => {
  const [copyResult, setCopyResult] = useState<CopyResult>(null);
  const copy = async (cards: CardInterface[]) => {
    try {
      await navigator.clipboard.writeText(getDraftCardList(cards));
      setCopyResult('copied');
    } catch {
      // Clipboard access can be unavailable in Electron or denied by the browser.
      setCopyResult('failed');
    }
  };
  return { copyResult, copy, reset: () => setCopyResult(null) };
};

export const DraftedCards = ({
  cards,
  lookup,
  copyResult,
  onCopy,
}: {
  cards: CardInterface[];
  lookup: CardLookup;
  copyResult: CopyResult;
  onCopy: () => void;
}) => {
  const sortedCards = getSortedDraftCards(cards);
  const piles = sortedCards.reduce<Map<number, CardInterface[]>>((groups, card) => {
    const cmc = getConvertedManaCost(card.manaCost);
    const pile = groups.get(cmc) ?? [];
    pile.push(card);
    groups.set(cmc, pile);
    return groups;
  }, new Map());

  return (
    <section className={styles.poolSection} aria-labelledby="drafted-cards-heading">
      <div className={styles.poolHeader}>
        <h2 id="drafted-cards-heading">Your drafted cards ({sortedCards.length})</h2>
        <ColorBreakdown cards={cards} label="Colors of your drafted cards" />
        <Button size="small" onClick={onCopy} disabled={!cards.length}>
          Copy card list
        </Button>
        {copyResult && (
          <span role="status" className={styles.copyResult}>
            {copyResult === 'copied'
              ? 'Card list copied.'
              : "Couldn't copy the card list to the clipboard."}
          </span>
        )}
      </div>
      <ul className={styles.pool} aria-label="Your drafted cards">
        {[...piles.entries()].map(([cmc, pile]) => (
          <li key={cmc} className={styles.pile}>
            <h3>
              CMC {cmc} <span>({pile.length})</span>
            </h3>
            <ul className={styles.pileCards} aria-label={`CMC ${cmc} cards`}>
              {withKeys(pile).map(({ card, key }) => (
                <li key={key}>
                  <DraftCard card={card} lookup={lookup} showName={false} drafted />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** The finished drafts of the other seats, as collapsible card lists. */
export const OtherDrafts = ({
  title,
  drafts,
  lookup,
}: {
  title: string;
  drafts: { name: string; cards: CardInterface[] }[];
  lookup: CardLookup;
}) => {
  const headingId = useId();
  return (
    <section className={styles.botSection} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <ul className={styles.bots} aria-label={title}>
        {drafts.map(({ name, cards }, index) => {
          const colors = getMainColors(cards).map(colorName).join('/') || 'Colorless';
          return (
            // Names can repeat (two players called the same), so the seat keeps them apart.

            <li key={`${index}-${name}`}>
              <details>
                <summary>
                  {name}: {colors} ({cards.length} cards)
                </summary>
                <ColorBreakdown cards={cards} label={`Colors of ${name}`} />
                <ul className={styles.botCards} aria-label={`${name} cards`}>
                  {withKeys(getSortedDraftCards(cards)).map(({ card, key }) => (
                    <li key={key}>
                      <CardHoverPreview
                        card={lookup.current.get(card.uuid) ?? card}
                        collectionNumber={lookup.numbers.get(card.uuid) ?? 0}
                        collectionSize={lookup.collectionSize}
                        previewWidth={400}
                      >
                        <span>
                          {card.name} <span className={styles.rarity}>· {card.rarity}</span>
                        </span>
                      </CardHoverPreview>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
