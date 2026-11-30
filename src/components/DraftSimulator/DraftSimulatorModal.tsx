import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import Button from 'antd/es/button';
import Modal from 'antd/es/modal';
import { ExclamationCircleFilled } from '@ant-design/icons';
import CardInterface from '../../interfaces/CardInterface';
import { ColorType } from '../../interfaces/enums';
import { Store } from '../../store';
import { getImage } from '../../actions/imageActions';
import { getLoadingImageSlots } from '../../utils/cardImages';
import {
  createDraft,
  DraftState,
  getColorBreakdown,
  getDraftCardList,
  getMainColors,
  getSortedDraftCards,
  selectUserCard,
} from '../../utils/draftSimulator';
import confirmationStyles from '../../confirmationModal.module.scss';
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
  const { dispatch } = useContext(Store);
  // Uploaded art loads on demand, as in the collection grid.
  useEffect(() => {
    getLoadingImageSlots(card, false).forEach(slot => getImage(dispatch, card, slot));
  }, [card, dispatch]);
  const render = (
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
  );
  return (
    <CardHoverPreview
      card={card}
      collectionNumber={collectionNumber}
      collectionSize={collectionSize}
      previewWidth={400}
    >
      {onPick ? (
        <button
          type="button"
          className={styles.card}
          aria-label={`Pick ${card.name}`}
          onClick={onPick}
        >
          {render}
          {showName && <span>{card.name}</span>}
        </button>
      ) : (
        <div className={styles.card} role="img" aria-label={card.name}>
          {render}
          {showName && <span>{card.name}</span>}
        </div>
      )}
    </CardHoverPreview>
  );
};

const colorName = (color: ColorType) => color.charAt(0).toUpperCase() + color.slice(1);

// Keys stay stable when a card is inserted in front: the nth copy of a card keeps its key.
const withKeys = (cards: CardInterface[]) => {
  const seen = new Map<string, number>();
  return cards.map(card => {
    const copy = seen.get(card.uuid) ?? 0;
    seen.set(card.uuid, copy + 1);
    return { card, key: `${card.uuid}-${copy}` };
  });
};

const ColorBreakdown = ({ cards, label }: { cards: CardInterface[]; label: string }) => {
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

const BOT_SEATS = ['Bot 1', 'Bot 2', 'Bot 3', 'Bot 4', 'Bot 5', 'Bot 6', 'Bot 7'];

const BotDrafts = ({
  botCards,
  numbers,
  current,
  collectionSize,
}: {
  botCards: CardInterface[][];
  numbers: Map<string, number>;
  current: Map<string, CardInterface>;
  collectionSize: number;
}) => (
  <section className={styles.botSection} aria-labelledby="bot-drafts-heading">
    <h2 id="bot-drafts-heading">Bot drafts</h2>
    <ul className={styles.bots} aria-label="Bot drafts">
      {botCards.map((drafted, index) => {
        const seat = BOT_SEATS[index] ?? `Bot ${index + 1}`;
        const colors = getMainColors(drafted).map(colorName).join('/') || 'Colorless';
        return (
          <li key={seat}>
            <details>
              <summary>
                {seat}: {colors} ({drafted.length} cards)
              </summary>
              <ColorBreakdown cards={drafted} label={`Colors of ${seat}`} />
              <ul className={styles.botCards} aria-label={`${seat} cards`}>
                {withKeys(getSortedDraftCards(drafted)).map(({ card, key }) => (
                  <li key={key}>
                    <CardHoverPreview
                      card={current.get(card.uuid) ?? card}
                      collectionNumber={numbers.get(card.uuid) ?? 0}
                      collectionSize={collectionSize}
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

type ConfirmDiscard = (action: () => void, okText: string) => void;

const DraftContents = ({
  cards,
  allCards,
  onClose,
  hasPicksRef,
  confirmDiscard,
}: {
  cards: CardInterface[];
  allCards: CardInterface[];
  onClose: () => void;
  hasPicksRef: React.RefObject<boolean>;
  confirmDiscard: ConfirmDiscard;
}) => {
  const [draft, setDraft] = useState<DraftState>(() => createDraft(cards, allCards));
  const [copyResult, setCopyResult] = useState<'copied' | 'failed' | null>(null);
  const sortedCards = getSortedDraftCards(draft.userCards);
  const piles = sortedCards.reduce<Map<number, CardInterface[]>>((groups, card) => {
    const cmc = getConvertedManaCost(card.manaCost);
    const pile = groups.get(cmc) ?? [];
    pile.push(card);
    groups.set(cmc, pile);
    return groups;
  }, new Map());
  const numbers = useMemo(
    () => new Map(allCards.map((card, index) => [card.uuid, index + 1])),
    [allCards],
  );
  // The draft keeps the cards it was created with; show their current state, e.g. a loaded cover.
  const current = useMemo(() => new Map(allCards.map(card => [card.uuid, card])), [allCards]);
  const hasPicks = draft.userCards.length > 0;
  const currentPack = draft.packs[0] ?? [];

  useEffect(() => {
    hasPicksRef.current = hasPicks;
  }, [hasPicks, hasPicksRef]);
  useEffect(
    () => () => {
      hasPicksRef.current = false;
    },
    [hasPicksRef],
  );

  const pickCard = (cardUuid: string) => {
    setCopyResult(null);
    setDraft(current => selectUserCard(current, cardUuid));
  };

  const restart = () =>
    confirmDiscard(() => {
      setCopyResult(null);
      setDraft(createDraft(cards, allCards));
    }, 'Restart draft');

  const copyCardList = async () => {
    try {
      await navigator.clipboard.writeText(getDraftCardList(draft.userCards));
      setCopyResult('copied');
    } catch {
      // Clipboard access can be unavailable in Electron or denied by the browser.
      setCopyResult('failed');
    }
  };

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
          <Button onClick={() => confirmDiscard(onClose, 'Close draft')}>Close</Button>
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
        {draft.pool.total > 0 && draft.pool.warnings.length > 0 && (
          <p role="alert">
            The draft pool is too small; duplicates will be needed. {draft.pool.warnings.join(' ')}
          </p>
        )}
      </section>

      {!draft.complete && currentPack.length === 0 && (
        <p role="alert" className={styles.empty}>
          There are no draftable cards to open packs from. Tokens, emblems, basic lands and Colony
          lands don&apos;t count; show more cards in the collection and try again.
        </p>
      )}

      {!draft.complete && currentPack.length > 0 && (
        <>
          <p className={styles.instructions}>
            Choose one card from your pack. The seven bots will choose and pass the packs
            automatically.
          </p>
          <ul className={styles.pack} aria-label="Current pack">
            {withKeys(currentPack).map(({ card, key }) => (
              <li key={key}>
                <DraftCard
                  card={current.get(card.uuid) ?? card}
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
        <div className={styles.poolHeader}>
          <h2 id="drafted-cards-heading">Your drafted cards ({sortedCards.length})</h2>
          <ColorBreakdown cards={draft.userCards} label="Colors of your drafted cards" />
          <Button size="small" onClick={copyCardList} disabled={!hasPicks}>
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
                    <DraftCard
                      card={current.get(card.uuid) ?? card}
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

      {draft.complete && (
        <BotDrafts
          botCards={draft.botCards}
          numbers={numbers}
          current={current}
          collectionSize={allCards.length}
        />
      )}
    </div>
  );
};

const DraftSimulatorModal = ({
  open,
  onClose,
  cards,
  allCards = cards,
  mobile = false,
}: DraftSimulatorModalProps) => {
  const [modal, contextHolder] = Modal.useModal();
  const hasPicksRef = useRef(false);

  // Closing or restarting throws the drafted cards away, so ask first once there are any.
  const confirmDiscard: ConfirmDiscard = (action, okText) => {
    if (!hasPicksRef.current) {
      action();
      return;
    }
    modal.confirm({
      title: 'Discard this draft?',
      content: 'Your drafted cards will be lost.',
      icon: <ExclamationCircleFilled />,
      className: confirmationStyles.confirmationModal,
      okText,
      okType: 'primary',
      cancelText: 'Keep drafting',
      onOk: action,
    });
  };

  return (
    <>
      {contextHolder}
      <Modal
        open={open}
        onCancel={() => confirmDiscard(onClose, 'Close draft')}
        footer={null}
        title="Draft simulator"
        width={mobile ? '100%' : 'min(2400px, 99vw)'}
        destroyOnHidden
        className={styles.modal}
      >
        {open && (
          <DraftContents
            cards={cards}
            allCards={allCards}
            onClose={onClose}
            hasPicksRef={hasPicksRef}
            confirmDiscard={confirmDiscard}
          />
        )}
      </Modal>
    </>
  );
};

export default DraftSimulatorModal;
