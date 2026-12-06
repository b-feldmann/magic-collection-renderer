import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import Button from 'antd/es/button';
import Modal from 'antd/es/modal';
import { ExclamationCircleFilled } from '@ant-design/icons';
import CardInterface from '../../interfaces/CardInterface';
import { createDraft, DraftState, selectUserCard } from '../../utils/draftSimulator';
import {
  DEFAULT_DRAFT_CARD_POOL,
  DraftCardPoolSource,
  emptyDraftCardPoolMessage,
  getDraftCardPool,
  toDraftCardPoolSource,
} from '../../utils/draftCardPool';
import useLocalStorage from '../../utils/useLocalStorageHook';
import { Store } from '../../store';
import confirmationStyles from '../../confirmationModal.module.scss';
import {
  CardPoolPicker,
  createCardLookup,
  DraftedCards,
  OtherDrafts,
  Pack,
  PoolSummary,
  useCopyCardList,
} from './DraftParts';
import { animatePick } from './pickTransition';
import SharedDraftView from './SharedDraftView';
import { ConfirmLeave, LeaveWarning } from './types';
import styles from './DraftSimulatorModal.module.scss';

interface DraftSimulatorModalProps {
  open: boolean;
  onClose: () => void;
  /** The cards the collection shows with the current filters and tab. */
  cards: CardInterface[];
  allCards?: CardInterface[];
  mobile?: boolean;
}

const DISCARD_WARNING: LeaveWarning = {
  title: 'Discard this draft?',
  content: 'Your drafted cards will be lost.',
};

const SoloDraft = ({
  cards,
  allCards,
  poolSource,
  onPoolSourceChange,
  balanceColors,
  onBalanceColorsChange,
  onClose,
  onDraftWithOthers,
  warningRef,
  confirmLeave,
}: {
  cards: CardInterface[];
  allCards: CardInterface[];
  poolSource: DraftCardPoolSource;
  onPoolSourceChange: (source: DraftCardPoolSource) => void;
  balanceColors: boolean;
  onBalanceColorsChange: (balanceColors: boolean) => void;
  onClose: () => void;
  onDraftWithOthers: () => void;
  warningRef: React.RefObject<LeaveWarning | null>;
  confirmLeave: ConfirmLeave;
}) => {
  const [draft, setDraft] = useState<DraftState>(() =>
    createDraft(cards, allCards, Math.random, { balanceColors }),
  );
  const { copyResult, copy, reset } = useCopyCardList();
  const lookup = useMemo(() => createCardLookup(allCards), [allCards]);
  const hasPicks = draft.userCards.length > 0;
  const currentPack = draft.packs[0] ?? [];

  useEffect(() => {
    warningRef.current = hasPicks ? DISCARD_WARNING : null;
  }, [hasPicks, warningRef]);
  useEffect(
    () => () => {
      warningRef.current = null;
    },
    [warningRef],
  );

  const pickCard = (cardUuid: string, element: HTMLElement) =>
    animatePick(element, cardUuid, () => {
      reset();
      setDraft(current => selectUserCard(current, cardUuid));
    });

  const restart = () =>
    confirmLeave(() => {
      reset();
      setDraft(createDraft(cards, allCards, Math.random, { balanceColors }));
    }, 'Restart draft');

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
          <Button onClick={() => confirmLeave(onDraftWithOthers, 'Draft with others')}>
            Draft with others
          </Button>
          <Button onClick={restart}>Restart draft</Button>
          <Button onClick={() => confirmLeave(onClose, 'Close draft')}>Close</Button>
        </div>
      </div>

      <CardPoolPicker
        value={poolSource}
        onChange={source => confirmLeave(() => onPoolSourceChange(source), 'Change card pool')}
        balanceColors={balanceColors}
        onBalanceColorsChange={checked =>
          confirmLeave(() => onBalanceColorsChange(checked), 'Open new packs')
        }
      />

      <PoolSummary pool={draft.pool} />

      {!draft.complete && currentPack.length === 0 && (
        <p role="alert" className={styles.empty}>
          {emptyDraftCardPoolMessage(poolSource)}
        </p>
      )}

      {!draft.complete && currentPack.length > 0 && (
        <>
          <p className={styles.instructions}>
            Choose one card from your pack. The seven bots will choose and pass the packs
            automatically.
          </p>
          <Pack
            key={`${draft.round}-${draft.pick}`}
            cards={currentPack}
            lookup={lookup}
            onPick={pickCard}
            direction={draft.direction}
          />
        </>
      )}

      <DraftedCards
        cards={draft.userCards}
        lookup={lookup}
        copyResult={copyResult}
        onCopy={() => copy(draft.userCards)}
      />

      {draft.complete && (
        <OtherDrafts
          title="Bot drafts"
          drafts={draft.botCards.map((botCards, index) => ({
            name: `Bot ${index + 1}`,
            cards: botCards,
          }))}
          lookup={lookup}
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
  const [mode, setMode] = useState<'solo' | 'shared'>('solo');
  const { currentUser } = useContext(Store);
  const [storedPoolSource, setPoolSource] = useLocalStorage(
    'mtg-funset:draftCardPool',
    DEFAULT_DRAFT_CARD_POOL,
  ) as [string, (value: DraftCardPoolSource) => void];
  const poolSource = toDraftCardPoolSource(storedPoolSource);
  const [storedBalanceColors, setStoredBalanceColors] = useLocalStorage(
    'mtg-funset:draftBalanceColors',
    'false',
  ) as [string, (value: string) => void];
  const balanceColors = storedBalanceColors === 'true';
  const setBalanceColors = (checked: boolean) => setStoredBalanceColors(String(checked));
  const poolCards = useMemo(
    () =>
      getDraftCardPool(poolSource, {
        filteredCards: cards,
        allCards,
        userUuid: currentUser.uuid,
      }),
    [poolSource, cards, allCards, currentUser.uuid],
  );
  const warningRef = useRef<LeaveWarning | null>(null);

  // Closing or switching modes can throw a draft away, so the view says what to ask first.
  const confirmLeave: ConfirmLeave = (action, okText) => {
    const warning = warningRef.current;
    if (!warning) {
      action();
      return;
    }
    modal.confirm({
      title: warning.title,
      content: warning.content,
      icon: <ExclamationCircleFilled />,
      className: confirmationStyles.confirmationModal,
      okText,
      okType: 'primary',
      cancelText: 'Keep drafting',
      onOk: action,
    });
  };

  const close = () => {
    setMode('solo');
    onClose();
  };

  return (
    <>
      {contextHolder}
      <Modal
        open={open}
        onCancel={() => confirmLeave(close, 'Close draft')}
        footer={null}
        title="Draft simulator"
        width={mobile ? '100%' : 'min(2400px, 99vw)'}
        destroyOnHidden
        className={styles.modal}
      >
        {open && mode === 'solo' && (
          <SoloDraft
            // A new pool or another way of filling the packs opens new packs.
            key={`${poolSource}-${balanceColors}`}
            cards={poolCards}
            allCards={allCards}
            poolSource={poolSource}
            onPoolSourceChange={setPoolSource}
            balanceColors={balanceColors}
            onBalanceColorsChange={setBalanceColors}
            onClose={close}
            onDraftWithOthers={() => setMode('shared')}
            warningRef={warningRef}
            confirmLeave={confirmLeave}
          />
        )}
        {open && mode === 'shared' && (
          <SharedDraftView
            cards={poolCards}
            allCards={allCards}
            poolSource={poolSource}
            onPoolSourceChange={setPoolSource}
            balanceColors={balanceColors}
            onBalanceColorsChange={setBalanceColors}
            onClose={close}
            onDraftAlone={() => setMode('solo')}
            warningRef={warningRef}
            confirmLeave={confirmLeave}
          />
        )}
      </Modal>
    </>
  );
};

export default DraftSimulatorModal;
