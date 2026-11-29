import React, { useState } from 'react';
import Button from 'antd/es/button';
import Modal from 'antd/es/modal';
import CardInterface from '../../interfaces/CardInterface';
import {
  createDraft,
  DraftState,
  getSortedDraftCards,
  selectUserCard,
} from '../../utils/draftSimulator';
import { getConvertedManaCost } from '../../utils/sortAccessors';
import CardHoverPreview from '../CollectionStats/CardHoverPreview';
import CardRender from '../TemplatingCardRender/index';
import styles from './DraftSimulatorModal.module.scss';

const CARD_WIDTH = 170;

interface DraftSimulatorModalProps {
  open: boolean;
  onClose: () => void;
  cards: CardInterface[];
  allCards?: CardInterface[];
  mobile?: boolean;
}

const DraftCard = ({
  card,
  onPick,
  collectionNumber,
  collectionSize,
  width = CARD_WIDTH,
  showName = true,
}: {
  card: CardInterface;
  onPick?: () => void;
  collectionNumber: number;
  collectionSize: number;
  width?: number;
  showName?: boolean;
}) => {
  return (
    <CardHoverPreview
      card={card}
      collectionNumber={collectionNumber}
      collectionSize={collectionSize}
      previewWidth={400}
    >
      <button
        type="button"
        className={styles.card}
        aria-label={onPick ? `Pick ${card.name}` : card.name}
        aria-disabled={onPick ? undefined : true}
        onClick={onPick}
      >
        <CardRender
          containerWidth={width}
          {...card.front}
          cardID={card.uuid}
          rarity={card.rarity}
          manaCost={card.manaCost}
          creator={card.creator?.name}
          collectionNumber={collectionNumber}
          collectionSize={collectionSize}
        />
        {showName && <span>{card.name}</span>}
      </button>
    </CardHoverPreview>
  );
};

const DraftContents = ({
  cards,
  allCards,
  onClose,
}: {
  cards: CardInterface[];
  allCards: CardInterface[];
  onClose: () => void;
}) => {
  const [draft, setDraft] = useState<DraftState>(() => createDraft(cards, allCards));
  const sortedCards = getSortedDraftCards(draft.userCards);
  const piles = sortedCards.reduce<Map<number, CardInterface[]>>((groups, card) => {
    const cmc = getConvertedManaCost(card.manaCost);
    const pile = groups.get(cmc) ?? [];
    pile.push(card);
    groups.set(cmc, pile);
    return groups;
  }, new Map());
  const numbers = new Map(allCards.map((card, index) => [card.uuid, index + 1]));

  const pickCard = (cardUuid: string) => {
    setDraft(current => selectUserCard(current, cardUuid));
  };

  const restart = () => setDraft(createDraft(cards, allCards));

  return (
    <div className={styles.content}>
      <div className={styles.toolbar}>
        <div>
          <strong>
            {draft.complete ? 'Draft complete' : `Round ${draft.round} · Pick ${draft.pick} of 15`}
          </strong>
          {!draft.complete && (
            <span className={styles.direction}>
              Passing {draft.direction === 'clockwise' ? 'clockwise' : 'counter-clockwise'}
            </span>
          )}
        </div>
        <div className={styles.actions}>
          <Button onClick={restart}>Restart draft</Button>
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>

      <section className={styles.poolSummary} aria-labelledby="draft-pool-heading">
        <h2 id="draft-pool-heading">Draft pool</h2>
        <ul aria-label="Draft pool">
          <li>Commons: {draft.pool.commons} (max 4 copies)</li>
          <li>Uncommons: {draft.pool.uncommons} (max 2 copies)</li>
          <li>Rares: {draft.pool.rares} (max 1 copy)</li>
          <li>Mythics: {draft.pool.mythics} (max 1 copy)</li>
          <li>Total distinct cards: {draft.pool.total}</li>
        </ul>
        {draft.pool.warnings.length > 0 && (
          <p role="alert">
            The draft pool is too small; duplicates will be needed. {draft.pool.warnings.join(' ')}
          </p>
        )}
      </section>

      {!draft.complete && (
        <>
          <p className={styles.instructions}>
            Choose one card from your pack. The seven bots will choose and pass the packs
            automatically.
          </p>
          <ul className={styles.pack} aria-label="Current pack">
            {draft.packs[0].map((card, index) => (
              <li key={`${card.uuid}-${index}`}>
                <DraftCard
                  card={card}
                  onPick={() => pickCard(card.uuid)}
                  collectionNumber={numbers.get(card.uuid) ?? 0}
                  collectionSize={allCards.length}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      <section className={styles.poolSection} aria-labelledby="drafted-cards-heading">
        <h2 id="drafted-cards-heading">Your drafted cards ({sortedCards.length})</h2>
        <ul className={styles.pool} aria-label="Your drafted cards">
          {[...piles.entries()].map(([cmc, pile]) => (
            <li key={cmc} className={styles.pile}>
              <h3>
                CMC {cmc} <span>({pile.length})</span>
              </h3>
              <ul className={styles.pileCards} aria-label={`CMC ${cmc} cards`}>
                {pile.map((card, index) => (
                  <li key={`${card.uuid}-${index}`}>
                    <DraftCard
                      card={card}
                      collectionNumber={numbers.get(card.uuid) ?? 0}
                      collectionSize={allCards.length}
                      width={CARD_WIDTH}
                      showName={false}
                    />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

const DraftSimulatorModal = ({
  open,
  onClose,
  cards,
  allCards = cards,
  mobile = false,
}: DraftSimulatorModalProps) => (
  <Modal
    open={open}
    onCancel={onClose}
    footer={null}
    title="Draft simulator"
    width={mobile ? '100%' : 'min(2400px, 99vw)'}
    destroyOnHidden
    className={styles.modal}
  >
    {open && <DraftContents cards={cards} allCards={allCards} onClose={onClose} />}
  </Modal>
);

export default DraftSimulatorModal;
