import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Col, Input, Modal, Row, Select, Tabs, Card, Result } from 'antd';
import { ExclamationCircleFilled } from '@ant-design/icons';
import sortCardsBy from 'lodash/sortBy';
import CollectionActions from './components/CollectionActions/CollectionActions';

import fileDownload from 'js-file-download';

import CardInterface from './interfaces/CardInterface';
import { SORT_BY_LABELS, SortByType } from './interfaces/enums';
import CardCollection from './components/CardCollection/CardCollection';
import CollectionStats from './components/CollectionStats/CollectionStats';
import { getNextVariantId, getVariantGroups, withLatestVariantIds } from './utils/cardVariants';
import CardEditor from './components/CardEditor/CardEditor';

import { Store, StoreType } from './store';

import styles from './App.module.scss';
import confirmationStyles from './confirmationModal.module.scss';
import './card-modal.scss';
import './ant-tabs.scss';

import CollectionFilterControls, {
  CollectionFilterInterface,
} from './components/CollectionFilterControls/CollectionFilterControls';
import { buildSortAccessors } from './utils/sortAccessors';
import { createCard, EMPTY_CARD } from './actions/cardActions';
import { loadCollection } from './actions/collectionActions';

import { hasAccessToken, updateAccessToken } from './utils/accessService';
import MechanicModal from './components/MechanicModal/MechanicModal';
import useLocalStorage from './utils/useLocalStorageHook';
import ChangeLogModal from './components/ChangeLogModal/ChangeLogModal';
import BigCardRenderModal from './components/BigCardRenderModal/BigCardRenderModal';
import SamplePackModal from './components/SamplePack/SamplePackModal';
import DraftSimulatorModal from './components/DraftSimulator/DraftSimulatorModal';
import {
  CollectionPdfProgress,
  useCollectionPdfExport,
} from './components/CollectionPdfExport/CollectionPdfExport';
import { getAnnotations } from './actions/annotationActions';
import {
  addSeenCard,
  getUser,
  hasStoredUser,
  setCurrentUser,
  shouldShowUserSelect,
} from './actions/userActions';
import { COLLECTION_TABS_INSET, UNKNOWN_CREATOR } from './utils/constants';
import { matchesSelectedTags } from './utils/cardTagFilter';
import { matchesColorFilter } from './utils/colorFilter';
import useActiveCardTab from './utils/useActiveCardTab';
import { CARD_TABS, tabKey } from './utils/cardTabs';
import useTabsOverCards from './utils/useTabsOverCards';

const { Search } = Input;
const { confirm } = Modal;

const NO_CARD = '-1';

// Closed heights of the statistics sheet, see collectionStats.module.scss.
const STATS_PREVIEW_HEIGHT = 300;
const STATS_HIDDEN_HEIGHT = 56;
// The grid runs behind the sheet by its corner radius so cards continue under
// the rounded corners instead of ending in a straight line above them.
const STATS_CORNER_OVERLAP = 12;
// Together with the last row's 4px cell padding this leaves the same 8px gap
// below the cards as between the cards and the sidebar.
const LAST_ROW_GAP = 4;

// The mechanic editor, sample pack and draft simulator open in place of the card modal, not on top.
export const openOverCardModal = (
  setCardModalVisible: (visible: boolean) => void,
  setModalVisible: (visible: boolean) => void,
) => {
  setCardModalVisible(false);
  setModalVisible(true);
};

// Guard so the initial data fetch runs once per app load, not again under
// StrictMode's dev double-mount or on remount.
let didInit = false;

const App: React.FC = () => {
  const pdfExport = useCollectionPdfExport();
  const [tmpCard, setTmpCard] = useState<CardInterface | null>(null);
  const pendingDraftRef = useRef<CardInterface | null>(null);
  const [cardEditId, setCardEditId] = useState<string>(NO_CARD);
  const [cardViewId, setCardViewId] = useState<string>(NO_CARD);
  const [showCardModal, setShowCardModal] = useState<boolean>(false);
  const [showSamplePack, setShowSamplePack] = useState(false);
  const [showDraftSimulator, setShowDraftSimulator] = useState(false);
  const [cardNameFilter, setCardNameFilter] = useState<string>('');
  const [mechanicsVisible, setMechanicsVisible] = useState(false);
  const [sortBy, setSortBy] = useLocalStorage('mtg-funset:SortBy', SortByType.LastUpdated) as [
    SortByType,
    (value: SortByType) => void,
  ];
  const [secondarySortBy, setSecondarySortBy] = useLocalStorage(
    'mtg-funset:SecondarySortBy',
    SortByType.Name,
  ) as [SortByType, (value: SortByType) => void];
  const [statsClosedState, setStatsClosedState] = useState<'hidden' | 'preview'>(() => {
    try {
      return localStorage.getItem('mtg-funset:CollectionStatsClosedState') === 'hidden'
        ? 'hidden'
        : 'preview';
    } catch {
      return 'preview';
    }
  });
  const handleStatsStateChange = (state: 'hidden' | 'preview' | 'expanded') => {
    if (state === 'hidden' || state === 'preview') {
      setStatsClosedState(state);
      try {
        localStorage.setItem('mtg-funset:CollectionStatsClosedState', state);
      } catch {
        // Storage may be unavailable in restricted browsing contexts.
      }
    }
  };

  const [collectionFilter, setCollectionFilter] = useState<CollectionFilterInterface>({
    colors: {},
    rarity: {},
    types: {},
    creators: {},
    tags: {},
  });

  const [colSpanSetting, setColSpanSetting] = useState<number>(-1);

  const [activeTabKey, setActiveTabKey] = useActiveCardTab();
  const { hostRef: tabsHostRef, reportScrolled } = useTabsOverCards(activeTabKey);

  const { cards, newUuid, dispatch, annotationAccessor, user, currentUser, tags } =
    useContext<StoreType>(Store);

  // Captured once at mount: avoids flashing the user chooser while the stored
  // user is restored by the async `/user` fetch.
  const [hadStoredUserOnMount] = useState(hasStoredUser);
  const showUserSelect = shouldShowUserSelect(currentUser, user, hadStoredUserOnMount);

  const seenCardObject = useMemo(() => {
    const seen: { [key: string]: boolean } = {};
    currentUser.seenCards.forEach((uuid: string) => {
      seen[uuid] = true;
    });
    return seen;
  }, [currentUser.seenCards]);

  const mergedCollection = useMemo(() => {
    const merged = cards.filter(card => card.uuid !== (tmpCard ? tmpCard.uuid : ''));
    if (tmpCard) merged.push(withLatestVariantIds(tmpCard, cards));
    return merged;
  }, [cards, tmpCard]);

  // Cards belonging to the currently selected tab. Drives the sidebar filter
  // counts so they reflect the active tab rather than the whole collection.
  const activeTab = useMemo(
    () => CARD_TABS.find(tab => tabKey(tab.name) === activeTabKey) || CARD_TABS[0],
    [activeTabKey],
  );
  const tabCollection = useMemo(() => cards.filter(activeTab.filter), [cards, activeTab]);

  const sortList = useMemo(
    () => buildSortAccessors(sortBy, secondarySortBy, annotationAccessor),
    [sortBy, secondarySortBy, annotationAccessor],
  );

  // Defer the rapidly changing name filter so typing stays responsive while the
  // (potentially large) collection is re-sorted and re-filtered.
  const deferredNameFilter = useDeferredValue(cardNameFilter);

  const filteredCollection = useMemo(
    () =>
      sortCardsBy(mergedCollection, sortList).filter(
        o =>
          o.name.toLowerCase().includes(deferredNameFilter.toLowerCase()) &&
          matchesColorFilter(o, collectionFilter.colors) &&
          collectionFilter.rarity[o.rarity] &&
          o.front.cardTypes.some(t => collectionFilter.types[t]) &&
          collectionFilter.creators[o.creator.uuid] !== false &&
          matchesSelectedTags(
            o.tags || [],
            Object.keys(collectionFilter.tags).filter(tag => collectionFilter.tags[tag]),
          ),
      ),
    [mergedCollection, sortList, deferredNameFilter, collectionFilter],
  );

  const visibleCollection = useMemo(
    () => filteredCollection.filter(activeTab.filter),
    [filteredCollection, activeTab],
  );

  // O(1) uuid -> card lookups instead of a linear scan on every call.
  const cardByUuid = useMemo(
    () => new Map(mergedCollection.map(card => [card.uuid, card])),
    [mergedCollection],
  );

  const getCard = (collection: CardInterface[], uuid: string) =>
    cardByUuid.get(uuid) || EMPTY_CARD();

  const getCardUndefined = (collection: CardInterface[], uuid: string) => cardByUuid.get(uuid);

  useEffect(() => {
    if (newUuid) {
      addSeenCard(dispatch, newUuid, currentUser);

      if (cardEditId === NO_CARD) openCardInEditor(newUuid, '');
      else openCardInEditor(newUuid, getCard(filteredCollection, cardEditId).name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newUuid]);

  const refresh = () => {
    loadCollection(dispatch);
    getAnnotations(dispatch);
    getUser(dispatch);
  };

  useEffect(() => {
    if (didInit) return;
    didInit = true;
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const downloadJson = (card: CardInterface) => {
    const data = { ...card };

    fileDownload(JSON.stringify(data), `${card.name}.json`);
  };

  const downloadCollectionAsJson = (cardCollection: CardInterface[]) => {
    const collectionData: object[] = [];

    cardCollection.forEach(card => {
      collectionData.push(card);
    });

    fileDownload(JSON.stringify(collectionData), `magic-collection.json`);
  };

  const downloadImage = (id: string, name: string) => {
    console.log(`image download: ${id} - ${name}`);
  };

  const viewCard = (id: string) => {
    setCardViewId(id);
    setShowCardModal(true);
  };

  const openCardInEditor = (id: string, oldCardName: string) => {
    if (id === cardEditId) {
      viewCard(id);
      return;
    }

    const pendingDraft = pendingDraftRef.current || tmpCard;
    if (pendingDraft) {
      confirm({
        title: `${pendingDraft.name || oldCardName} has changes that aren't saved yet`,
        icon: <ExclamationCircleFilled />,
        className: confirmationStyles.confirmationModal,
        okText: 'Yes, discard changes',
        okType: 'primary',
        cancelText: 'Keep editing',
        onOk() {
          pendingDraftRef.current = null;
          setTmpCard(null);
          setCardEditId(id);
          viewCard(id);
        },
        onCancel() {
          viewCard(cardEditId);
        },
      });
    } else {
      setCardEditId(id);
      viewCard(id);
    }
  };

  const switchCardVariant = (id: string) => {
    const select = () => {
      setCardEditId(id);
      setCardViewId(id);
    };
    const pendingDraft = pendingDraftRef.current || tmpCard;
    if (pendingDraft && id !== cardEditId) {
      confirm({
        title: `${pendingDraft.name} has changes that aren't saved yet`,
        icon: <ExclamationCircleFilled />,
        className: confirmationStyles.confirmationModal,
        okText: 'Yes, discard changes',
        okType: 'primary',
        cancelText: 'Keep editing',
        onOk() {
          pendingDraftRef.current = null;
          setTmpCard(null);
          select();
        },
      });
    } else select();
  };

  const handleCardDeleted = (uuid: string) => {
    const nextVariantId = getNextVariantId(uuid, mergedCollection);
    if (!nextVariantId) return;
    pendingDraftRef.current = null;
    setTmpCard(null);
    setCardEditId(nextVariantId);
    setCardViewId(nextVariantId);
    setShowCardModal(true);
  };

  const createGrid = (collection: CardInterface[]) => {
    const collectionSpan = 18;
    const editorSpan = 6;

    return (
      <Row className={styles.fullHeight}>
        <MechanicModal visible={mechanicsVisible} setVisible={setMechanicsVisible} />
        <Col
          ref={tabsHostRef}
          span={collectionSpan}
          className={`${styles.collection} ${styles.collectionStatsHost}`}
          style={{
            paddingBottom:
              (statsClosedState === 'hidden' ? STATS_HIDDEN_HEIGHT : STATS_PREVIEW_HEIGHT) -
              STATS_CORNER_OVERLAP,
          }}
        >
          <Tabs
            activeKey={activeTabKey}
            onChange={setActiveTabKey}
            className={styles.tabs}
            items={CARD_TABS.map(tabObj => ({
              key: tabKey(tabObj.name),
              label: (
                <span>
                  {tabObj.name}
                  <span className={styles.tabCount}>
                    {
                      getVariantGroups(filteredCollection.filter(tabObj.filter), mergedCollection)
                        .length
                    }
                  </span>
                </span>
              ),
              children: (
                <div className={styles.fullHeight}>
                  <CardCollection
                    cards={filteredCollection.filter(tabObj.filter)}
                    allCards={mergedCollection}
                    topPadding={COLLECTION_TABS_INSET}
                    onScrolledChange={scrolled => reportScrolled(tabKey(tabObj.name), scrolled)}
                    bottomPadding={LAST_ROW_GAP + STATS_CORNER_OVERLAP}
                    currentEditId={cardEditId}
                    onSelectVariant={switchCardVariant}
                    editCard={id => {
                      if (cardEditId === NO_CARD) openCardInEditor(id, '');
                      else openCardInEditor(id, getCard(collection, cardEditId).name);
                    }}
                    downloadImage={id => downloadImage(id, getCard(collection, id).name)}
                    downloadJson={id => downloadJson(getCard(collection, id))}
                    colSpanSetting={colSpanSetting}
                    seenCardUuids={seenCardObject}
                    addSeenCard={uuid => addSeenCard(dispatch, uuid, currentUser)}
                  />
                </div>
              ),
            }))}
          />
          <CollectionStats
            collection={visibleCollection}
            allCards={mergedCollection}
            onStateChange={handleStatsStateChange}
          />
        </Col>
        <Col span={editorSpan} className={styles.editor}>
          <CardEditor
            card={getCardUndefined(collection, cardEditId)}
            saveTmpCard={setTmpCard}
            onCardDeleted={handleCardDeleted}
            onOpenCard={id => openCardInEditor(id, getCard(collection, cardEditId).name)}
            onDraftChange={draft => {
              pendingDraftRef.current = draft;
            }}
          />
        </Col>
      </Row>
    );
  };

  if (!hasAccessToken()) {
    return (
      <div className={styles.authWrapper}>
        <Result
          status="403"
          title="401"
          subTitle="Sorry, you are not authorized to access this page. But please try to authenticate yourself."
          extra={
            <Search
              className={styles.accessKeyInput}
              placeholder="Enter access key"
              enterButton="Enter"
              onSearch={value => {
                updateAccessToken(value);
                window.location.reload();
              }}
            />
          }
        />
      </div>
    );
  }

  return (
    <div>
      <ChangeLogModal />
      <div className={`${styles.loginWrapper} ${showUserSelect ? '' : styles.authenticated}`}>
        <Card title="Choose current user" style={{ width: '300px' }}>
          <Select
            onChange={(key: string) =>
              setCurrentUser(dispatch, user.find(o => o.uuid === key) || UNKNOWN_CREATOR)
            }
            style={{ width: '100%' }}
            options={user
              .filter(u => u.name !== 'ADMIN')
              .map(d => ({ key: `login-user-${d.uuid}`, value: d.uuid, label: d.name }))}
          />
        </Card>
      </div>
      <Row
        className={`${styles.app} ${
          currentUser.uuid === UNKNOWN_CREATOR.uuid ? styles.unauthenticated : styles.authenticated
        }`}
      >
        <Col span={3} className={styles.sidebarCol}>
          <aside className={styles.sidebar} aria-label="Collection sidebar">
            <CollectionFilterControls
              collection={tabCollection}
              setCollectionColSpan={setColSpanSetting}
              setCollectionFilter={setCollectionFilter}
              availableTags={tags}
              setNameFilter={setCardNameFilter}
              sortControls={
                <div className={styles.sortRow}>
                  <div className={styles.sortField}>
                    <label htmlFor="collection-primary-sort">Sort by</label>
                    <Select
                      id="collection-primary-sort"
                      className={styles.sortSelect}
                      // @ts-ignore
                      value={sortBy || SortByType.Color}
                      // @ts-ignore
                      onChange={(newSortByValue: SortByType) => setSortBy(newSortByValue)}
                      aria-label="Primary sort"
                      options={(Object.keys(SortByType) as (keyof typeof SortByType)[]).map(d => ({
                        key: `collection-sort-primary-${d}`,
                        value: SortByType[d],
                        label: SORT_BY_LABELS[SortByType[d]],
                      }))}
                    />
                  </div>
                  <div className={styles.sortField}>
                    <label htmlFor="collection-secondary-sort">Then by</label>
                    <Select
                      id="collection-secondary-sort"
                      className={styles.sortSelect}
                      // @ts-ignore
                      value={secondarySortBy || SortByType.Name}
                      // @ts-ignore
                      onChange={(newSortByValue: SortByType) => setSecondarySortBy(newSortByValue)}
                      aria-label="Secondary sort"
                      options={(Object.keys(SortByType) as (keyof typeof SortByType)[]).map(d => ({
                        key: `collection-sort-secondary-${d}`,
                        value: SortByType[d],
                        label: SORT_BY_LABELS[SortByType[d]],
                      }))}
                    />
                  </div>
                </div>
              }
            />
            <CollectionActions
              currentUser={currentUser}
              users={user}
              onCreate={() => createCard(dispatch, currentUser)}
              onEditMechanics={() => openOverCardModal(setShowCardModal, setMechanicsVisible)}
              onSwitchUser={nextUser => setCurrentUser(dispatch, nextUser)}
              onDownload={() => downloadCollectionAsJson(visibleCollection)}
              onDownloadPdf={() => pdfExport.start(visibleCollection, filteredCollection)}
              onOpenSamplePack={() => openOverCardModal(setShowCardModal, setShowSamplePack)}
              onOpenDraftSimulator={() =>
                openOverCardModal(setShowCardModal, setShowDraftSimulator)
              }
              onReload={refresh}
            />
          </aside>
        </Col>
        <Col span={21} className={styles.contentCol}>
          {createGrid(filteredCollection)}
        </Col>
      </Row>
      <CollectionPdfProgress progress={pdfExport.progress} onCancel={pdfExport.cancel} />
      <SamplePackModal
        open={showSamplePack}
        onClose={() => setShowSamplePack(false)}
        cards={visibleCollection}
        allCards={mergedCollection}
      />
      <DraftSimulatorModal
        open={showDraftSimulator}
        onClose={() => setShowDraftSimulator(false)}
        cards={visibleCollection}
        allCards={mergedCollection}
      />
      <BigCardRenderModal
        onSelectVariant={switchCardVariant}
        card={getCard(filteredCollection, cardViewId)}
        visible={showCardModal && cards.some(card => card.uuid === cardViewId)}
        hide={() => setShowCardModal(false)}
        collectionNumber={
          filteredCollection.findIndex((o: CardInterface) => o.uuid === cardViewId) + 1
        }
        collectionSize={filteredCollection.length}
      />
    </div>
  );
};

export default App;
