import React, { useContext, useEffect, useMemo, useState } from 'react';
import Button from 'antd/es/button';
import Input from 'antd/es/input';
import Popconfirm from 'antd/es/popconfirm';
import CardInterface from '../../interfaces/CardInterface';
import { Store } from '../../store';
import { UNKNOWN_CREATOR } from '../../utils/constants';
import { createDraftRoom, fetchDraftRoom, updateDraftRoom } from '../../actions/draftActions';
import {
  createLobby,
  DraftPlayer,
  getWaitingSeats,
  joinDraft,
  leaveDraft,
  MAX_PLAYERS,
  replaceWithBot,
  seatIndexOf,
  SharedDraft,
  SharedDraftError,
  startSharedDraft,
  submitPick,
} from '../../utils/sharedDraft';
import { getDraftPoolSummary } from '../../utils/draftSimulator';
import { DraftCardPoolSource, emptyDraftCardPoolMessage } from '../../utils/draftCardPool';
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
import { ConfirmLeave, LeaveWarning } from './types';
import styles from './DraftSimulatorModal.module.scss';

const POLL_INTERVAL = 1500;
// How long a pick has to be open before another player may let a bot take over a waiting seat.
export const BOT_TAKEOVER_DELAY = 30_000;

// Identifies the pick in progress; null when no pick is open.
const openPickOf = (draft: SharedDraft | null) =>
  draft?.status === 'drafting' ? `${draft.code}-${draft.round}-${draft.pick}` : null;
const PLAYER_ID_KEY = 'mtg-funset:draftPlayerId';
const LAST_ROOM_KEY = 'mtg-funset:lastDraftRoom';

const randomId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// One id per browser, so a reload or a closed modal can come back to the same seat.
let fallbackPlayerId: string | null = null;
const getPlayerId = () => {
  try {
    const stored = localStorage.getItem(PLAYER_ID_KEY);
    if (stored) return stored;
    const id = randomId();
    localStorage.setItem(PLAYER_ID_KEY, id);
    return id;
  } catch {
    fallbackPlayerId ??= randomId();
    return fallbackPlayerId;
  }
};

const readLastRoom = () => {
  try {
    return localStorage.getItem(LAST_ROOM_KEY) ?? '';
  } catch {
    return '';
  }
};

const rememberRoom = (code: string) => {
  try {
    localStorage.setItem(LAST_ROOM_KEY, code);
  } catch {
    // Without storage the code just isn't prefilled next time.
  }
};

const LEAVE_WARNING: LeaveWarning = {
  title: 'Leave this draft?',
  content:
    'The draft goes on without you: the others wait for your picks until one of them lets a bot ' +
    'take your seat. Join again with the room code to continue.',
};

const errorMessage = (error: unknown) =>
  error instanceof SharedDraftError
    ? error.message
    : "Couldn't reach the server. Check the connection and try again.";

const resolve = (uuids: string[], cardsById: Map<string, CardInterface>) =>
  uuids.flatMap(uuid => {
    const card = cardsById.get(uuid);
    return card ? [card] : [];
  });

const SharedDraftView = ({
  cards,
  allCards,
  poolSource,
  onPoolSourceChange,
  balanceColors,
  onBalanceColorsChange,
  onClose,
  onDraftAlone,
  warningRef,
  confirmLeave,
}: {
  /** The cards of the chosen card pool; only the host's pool opens packs. */
  cards: CardInterface[];
  allCards: CardInterface[];
  poolSource: DraftCardPoolSource;
  onPoolSourceChange: (source: DraftCardPoolSource) => void;
  balanceColors: boolean;
  onBalanceColorsChange: (balanceColors: boolean) => void;
  onClose: () => void;
  onDraftAlone: () => void;
  warningRef: React.RefObject<LeaveWarning | null>;
  confirmLeave: ConfirmLeave;
}) => {
  const { currentUser } = useContext(Store);
  const [playerId] = useState(getPlayerId);
  // Seats are named after the current user; without one the room hands out "Player n".
  const userName = currentUser.uuid === UNKNOWN_CREATOR.uuid ? '' : currentUser.name.trim();
  const [codeInput, setCodeInput] = useState(readLastRoom);
  const [room, setRoom] = useState<SharedDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  // A pick the room hasn't confirmed yet, with the round and pick (`at`) it was made in.
  const [pendingPick, setPendingPick] = useState<{ uuid: string; at: string } | null>(null);
  const { copyResult, copy, reset } = useCopyCardList();
  const lookup = useMemo(() => createCardLookup(allCards), [allCards]);
  const cardsById = lookup.current;

  const seatIndex = room ? seatIndexOf(room, playerId) : -1;
  const seat = room?.seats[seatIndex];
  const isHost = room?.hostId === playerId;
  const roomCode = room?.code;
  const roomStatus = room?.status;
  const isDrafting = roomStatus === 'drafting' && !!seat && !seat.bot;
  // Counted from when this client first sees the pick, so the players' clocks don't matter;
  // polling shows a new pick within a few seconds of it opening.
  const openPick = openPickOf(room);
  const [takeoverAllowedFor, setTakeoverAllowedFor] = useState<string | null>(null);
  const canLetBotTakeOver = openPick !== null && takeoverAllowedFor === openPick;

  useEffect(() => {
    warningRef.current = isDrafting ? LEAVE_WARNING : null;
  }, [isDrafting, warningRef]);
  useEffect(
    () => () => {
      warningRef.current = null;
    },
    [warningRef],
  );

  useEffect(() => {
    if (!openPick) return undefined;
    const timer = setTimeout(() => setTakeoverAllowedFor(openPick), BOT_TAKEOVER_DELAY);
    return () => clearTimeout(timer);
  }, [openPick]);

  // The other players' picks arrive by polling the room.
  useEffect(() => {
    if (!roomCode || roomStatus === 'complete') return undefined;
    let cancelled = false;
    const timer = setInterval(() => {
      fetchDraftRoom(roomCode)
        .then(latest => {
          if (cancelled) return;
          setRoom(current =>
            current && current.code === latest.code && latest.version > current.version
              ? latest
              : current,
          );
        })
        .catch(pollError => {
          // A failed poll is retried by the next one; only a vanished room is worth saying.
          if (!cancelled && pollError instanceof SharedDraftError) setError(pollError.message);
        });
    }, POLL_INTERVAL);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [roomCode, roomStatus]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(errorMessage(actionError));
    } finally {
      setBusy(false);
    }
  };

  const player: DraftPlayer = { id: playerId, name: userName };

  const enterRoom = (entered: SharedDraft) => {
    rememberRoom(entered.code);
    setCodeInput(entered.code);
    setRoom(entered);
  };

  const createRoom = () => run(async () => enterRoom(await createDraftRoom(createLobby(player))));

  const joinRoom = () => {
    const code = codeInput.trim().toUpperCase();
    if (!code) {
      setError('Enter the room code you got from the host.');
      return;
    }
    run(async () => enterRoom(await updateDraftRoom(code, current => joinDraft(current, player))));
  };

  const change = (update: (current: SharedDraft) => SharedDraft, settled?: () => void) => {
    if (!room) return;
    run(async () => {
      try {
        const updated = await updateDraftRoom(room.code, update, room);
        setRoom(current => (current && updated.version < current.version ? current : updated));
      } finally {
        settled?.();
      }
    });
  };

  const startDraft = () =>
    change(current =>
      current.hostId === playerId
        ? startSharedDraft(current, cards, allCards, Math.random, { balanceColors })
        : current,
    );

  const pickCard = (cardUuid: string, element: HTMLElement) => {
    reset();
    // The pick lands in the pile at once; the room confirms it in the background. Once the room
    // has it (or turned it down), the room's own state takes over.
    if (!room) return;
    const at = `${room.round}-${room.pick}`;
    // The request starts with the update, so its answer can't arrive before the pick is shown.
    animatePick(element, cardUuid, () => {
      setPendingPick({ uuid: cardUuid, at });
      change(
        current => submitPick(current, playerId, cardUuid, cardsById),
        () => setPendingPick(null),
      );
    });
  };

  const leaveRoom = () => {
    if (room?.status === 'lobby') {
      const { code } = room;
      run(async () => {
        await updateDraftRoom(code, current => leaveDraft(current, playerId), room);
        setRoom(null);
      });
    } else {
      setRoom(null);
    }
  };

  const copyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCodeCopied(true);
    } catch {
      setCodeCopied(false);
    }
  };

  const errorAlert = error && (
    <p role="alert" className={styles.empty}>
      {error}
    </p>
  );

  if (!room) {
    return (
      <div className={styles.content}>
        <div className={styles.toolbar}>
          <strong>Draft with others</strong>
          <div className={styles.actions}>
            <Button onClick={onDraftAlone}>Draft alone</Button>
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
        <p className={styles.instructions}>
          Up to {MAX_PLAYERS} players draft from the same packs; bots take the empty seats. One
          player creates a room and shares its code, the others join with it. The host chooses the
          card pool the packs are opened from before starting the draft.
        </p>
        <div className={styles.sharedForm}>
          <Button type="primary" onClick={createRoom} loading={busy}>
            Create draft room
          </Button>
        </div>
        <div className={styles.sharedForm}>
          <label>
            Room code
            <Input
              value={codeInput}
              onChange={event => setCodeInput(event.target.value.toUpperCase())}
              onPressEnter={joinRoom}
              maxLength={6}
              autoComplete="off"
            />
          </label>
          <Button onClick={joinRoom} loading={busy}>
            Join draft
          </Button>
        </div>
        {errorAlert}
      </div>
    );
  }

  const roomToolbar = (status: React.ReactNode) => (
    <div className={styles.toolbar}>
      <div>
        {status}
        <span className={styles.direction}>Room {room.code}</span>
      </div>
      <div className={styles.actions}>
        <Button onClick={() => confirmLeave(leaveRoom, 'Leave draft')}>Leave room</Button>
        <Button onClick={() => confirmLeave(onClose, 'Close draft')}>Close</Button>
      </div>
    </div>
  );

  if (room.status === 'lobby') {
    const emptySeats = MAX_PLAYERS - room.seats.length;
    const pool = isHost ? getDraftPoolSummary(cards, allCards) : null;
    return (
      <div className={styles.content}>
        {roomToolbar(<strong>Waiting for players</strong>)}
        <div className={styles.roomCode}>
          <span>
            Room code <strong aria-label="Room code">{room.code}</strong>
          </span>
          <Button size="small" onClick={copyCode}>
            {codeCopied ? 'Code copied' : 'Copy code'}
          </Button>
        </div>
        <section aria-labelledby="draft-players-heading">
          <h2 id="draft-players-heading" className={styles.sectionHeading}>
            Players ({room.seats.length}/{MAX_PLAYERS})
          </h2>
          <ul className={styles.seats} aria-label="Players">
            {room.seats.map(entry => (
              <li key={entry.id}>
                {entry.name}
                {entry.id === room.hostId && <span className={styles.rarity}> · host</span>}
                {entry.id === playerId && <span className={styles.rarity}> · you</span>}
              </li>
            ))}
          </ul>
        </section>
        <p className={styles.instructions}>
          {emptySeats > 0
            ? `Share the code with the other players. When the draft starts, ${emptySeats} ${
                emptySeats === 1 ? 'bot takes the empty seat' : 'bots take the empty seats'
              }.`
            : 'All seats are taken.'}
        </p>
        {seat ? null : (
          <p role="alert" className={styles.empty}>
            You are not in this room any more. Leave it and join again.
          </p>
        )}
        {pool ? (
          <>
            <CardPoolPicker
              value={poolSource}
              onChange={onPoolSourceChange}
              balanceColors={balanceColors}
              onBalanceColorsChange={onBalanceColorsChange}
              disabled={busy}
            />
            <PoolSummary pool={pool} />
            {pool.total === 0 && (
              <p role="alert" className={styles.empty}>
                {emptyDraftCardPoolMessage(poolSource)}
              </p>
            )}
            <Button type="primary" onClick={startDraft} loading={busy} disabled={pool.total === 0}>
              Start draft
            </Button>
          </>
        ) : (
          <p className={styles.instructions}>
            Waiting for the host to choose the card pool and start the draft.
          </p>
        )}
        {errorAlert}
      </div>
    );
  }

  const waiting = getWaitingSeats(room);
  const pack = seatIndex >= 0 ? resolve(room.packs[seatIndex] ?? [], cardsById) : [];
  const pickKey = `${room.round}-${room.pick}`;
  // The room's pick, or one still on its way; a poll that already passed the packs on wins.
  const unconfirmedPick =
    pendingPick?.at === pickKey && isDrafting && !room.picks[seatIndex] ? pendingPick.uuid : null;
  const myPick = (seatIndex >= 0 ? room.picks[seatIndex] : null) ?? unconfirmedPick;
  const pickedCard = myPick ? cardsById.get(myPick) : undefined;
  // The pick is shown in the pile right away, before the packs are passed on.
  const drafted = [
    ...(seatIndex >= 0 ? resolve(room.drafted[seatIndex] ?? [], cardsById) : []),
    ...(pickedCard ? [pickedCard] : []),
  ];
  const status =
    room.status === 'complete' ? (
      <strong>Draft complete</strong>
    ) : (
      <>
        <strong>
          Round {room.round} · Pick {room.pick} of 15
        </strong>
        <span className={styles.direction}>
          Passing {room.direction === 'clockwise' ? 'clockwise' : 'counter-clockwise'}
        </span>
      </>
    );
  const othersWaiting = waiting.filter(entry => entry.id !== playerId);

  return (
    <div className={styles.content}>
      {roomToolbar(status)}
      {room.pool && <PoolSummary pool={room.pool} />}

      {room.status === 'complete' && (
        <p role="note" className={styles.instructions}>
          The draft room is deleted 15 minutes after the last pick. Copy your card list to keep it.
        </p>
      )}

      {room.status === 'drafting' && (
        <section className={styles.waiting} aria-label="Players still picking">
          {othersWaiting.length ? (
            <>
              <span>Waiting for:</span>
              <ul>
                {othersWaiting.map(entry => (
                  <li key={entry.id}>
                    {entry.name}
                    {canLetBotTakeOver && (
                      <Popconfirm
                        title={`Let a bot take over ${entry.name}'s seat?`}
                        description="The bot picks for them for the rest of the draft."
                        okText="Let a bot pick"
                        cancelText="Keep waiting"
                        onConfirm={() =>
                          // Only for the pick that has been open long enough, not the next one.
                          change(current =>
                            openPickOf(current) === openPick
                              ? replaceWithBot(current, entry.id, cardsById)
                              : current,
                          )
                        }
                      >
                        <Button size="small" type="link" disabled={busy}>
                          Let a bot take over
                        </Button>
                      </Popconfirm>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <span>Everyone else has picked.</span>
          )}
        </section>
      )}

      {room.status === 'drafting' && seat?.bot && (
        <p role="alert" className={styles.empty}>
          A bot has taken over your seat. You can still follow the draft.
        </p>
      )}
      {room.status === 'drafting' && !seat && (
        <p role="alert" className={styles.empty}>
          You don&apos;t have a seat in this draft. It started before you joined.
        </p>
      )}

      {isDrafting && myPick && (
        <p role="status" className={styles.instructions}>
          You picked {pickedCard?.name ?? 'a card'}. The packs are passed once every player has
          picked.
        </p>
      )}
      {isDrafting && !myPick && pack.length > 0 && (
        <p className={styles.instructions}>
          Choose one card from your pack. The packs are passed once every player has picked.
        </p>
      )}
      {isDrafting && pack.length > 0 && (
        // The pack stays until it is passed on, so the next one replaces it.
        <Pack
          key={pickKey}
          cards={pack}
          lookup={lookup}
          onPick={pickCard}
          direction={room.direction}
          disabled={busy}
          pickedUuid={myPick}
        />
      )}

      {errorAlert}

      {seat && (
        <DraftedCards
          cards={drafted}
          lookup={lookup}
          copyResult={copyResult}
          onCopy={() => copy(drafted)}
        />
      )}

      {room.status === 'complete' && (
        <OtherDrafts
          title="Other drafts"
          drafts={room.seats.flatMap((entry, index) =>
            index === seatIndex
              ? []
              : [
                  {
                    name:
                      entry.bot && !entry.id.startsWith('bot-')
                        ? `${entry.name} (bot)`
                        : entry.name,
                    cards: resolve(room.drafted[index] ?? [], cardsById),
                  },
                ],
          )}
          lookup={lookup}
        />
      )}
    </div>
  );
};

export default SharedDraftView;
