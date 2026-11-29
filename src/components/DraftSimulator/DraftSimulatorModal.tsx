import React, { useContext, useEffect, useState } from 'react';
import Button from 'antd/es/button';
import Modal from 'antd/es/modal';
import CardInterface from '../../interfaces/CardInterface';
import { Store } from '../../store';
import { getImage } from '../../actions/imageActions';
import { getLoadingImageSlots } from '../../utils/cardImages';
import {
  createDraft,
  DraftState,
  getSortedDraftCards,
  selectUserCard,
} from '../../utils/draftSimulator';
import CardRender from '../TemplatingCardRender/index';
import styles from './DraftSimulatorModal.module.scss';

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
}: {
  card: CardInterface;
  onPick?: () => void;
  collectionNumber: number;
  collectionSize: number;
}) => {
  const { dispatch } = useContext(Store);

  useEffect(() => {
    getLoadingImageSlots(card, false).forEach(slot => getImage(dispatch, card, slot));
  }, [card, dispatch]);

  return (
    <button
      type="button"
      className={styles.card}
      aria-label={onPick ? `Pick ${card.name}` : card.name}
      onClick={onPick}
      disabled={!onPick}
    >
      <CardRender
        containerWidth={150}
        {...card.front}
        cardID={card.uuid}
        rarity={card.rarity}
        manaCost={card.manaCost}
        creator={card.creator?.name}
        collectionNumber={collectionNumber}
        collectionSize={collectionSize}
      />
      <span>{card.name}</span>
    </button>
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
          {sortedCards.map((card, index) => (
            <li key={`${card.uuid}-${index}`}>
              <DraftCard
                card={card}
                collectionNumber={numbers.get(card.uuid) ?? 0}
                collectionSize={allCards.length}
              />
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
    width={mobile ? '100%' : 'min(1800px, 96vw)'}
    destroyOnHidden
  >
    {open && <DraftContents cards={cards} allCards={allCards} onClose={onClose} />}
  </Modal>
);

export default DraftSimulatorModal;
