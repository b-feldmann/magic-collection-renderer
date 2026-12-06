import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CardInterface from '../../interfaces/CardInterface';
import { CardState, CardType, RarityType } from '../../interfaces/enums';
import { Store, StoreType } from '../../store';
import { UNKNOWN_CREATOR } from '../../utils/constants';
import {
  createLobby,
  joinDraft,
  SharedDraft,
  SharedDraftData,
  startSharedDraft,
  submitPick,
} from '../../utils/sharedDraft';
import DraftSimulatorModal from './DraftSimulatorModal';

vi.mock('../TemplatingCardRender/index', () => ({
  default: ({ cardID }: { cardID: string }) => <span data-testid="card-render">{cardID}</span>,
}));
vi.mock('../../actions/imageActions', () => ({ getImage: vi.fn() }));

// One room on a fake server; every change builds on the stored version, like the middleware.
const server = vi.hoisted(() => ({ room: null as SharedDraft | null, offline: false }));
vi.mock('../../actions/draftActions', () => ({
  createDraftRoom: async (draft: SharedDraftData) => {
    server.room = { ...draft, code: 'ABCDEF', version: 1 };
    return server.room;
  },
  fetchDraftRoom: async () => server.room,
  updateDraftRoom: async (_code: string, change: (current: SharedDraft) => SharedDraft) => {
    if (server.offline) throw new Error('Network Error');
    const next = change(server.room!);
    if (next !== server.room) server.room = { ...next, version: server.room!.version + 1 };
    return server.room;
  },
}));

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const cards = Array.from(
  { length: 20 },
  (_, index) =>
    ({
      uuid: `card-${index}`,
      name: `Card ${index}`,
      manaCost: index % 2 ? '{G}' : '{W}',
      rarity: RarityType.Common,
      creator: UNKNOWN_CREATOR,
      front: { name: `Card ${index}`, cardTypes: [CardType.Creature], cardText: [] },
      meta: {
        comment: '',
        likes: [],
        dislikes: [],
        lastUpdated: 0,
        createdAt: 0,
        state: CardState.Approved,
      },
    }) as CardInterface,
);

const ann = { ...UNKNOWN_CREATOR, uuid: 'user-ann', name: 'Ann' };

const renderModal = (currentUser = ann) => {
  const store: StoreType = {
    cards,
    mechanics: [],
    annotationAccessor: {},
    user: [UNKNOWN_CREATOR, ann],
    currentUser,
    dispatch: () => {},
  };
  return render(
    <Store.Provider value={store}>
      <DraftSimulatorModal open onClose={vi.fn()} cards={cards} allCards={cards} />
    </Store.Provider>,
  );
};

const createRoom = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Draft with others' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create draft room' }));
  await screen.findByText('Waiting for players');
};

describe('drafting with others', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    server.room = null;
    server.offline = false;
    localStorage.clear();
  });

  it('seats the host under the current user without asking for a name', async () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Draft with others' }));
    expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create draft room' }));

    const players = await screen.findByRole('list', { name: 'Players' });
    expect(within(players).getByText(/Ann/)).toBeInTheDocument();
  });

  it('names the seat "Player 1" when no current user is chosen', async () => {
    renderModal(UNKNOWN_CREATOR);
    await createRoom();

    expect(
      within(screen.getByRole('list', { name: 'Players' })).getByText(/Player 1/),
    ).toBeInTheDocument();
  });

  it('creates a room, shows its code and how many bots will fill the seats', async () => {
    renderModal();
    await createRoom();

    expect(screen.getByLabelText('Room code')).toHaveTextContent('ABCDEF');
    expect(
      within(screen.getByRole('list', { name: 'Players' })).getByText(/Ann/),
    ).toBeInTheDocument();
    expect(screen.getByText(/7 bots take the empty seats/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start draft' })).toBeInTheDocument();
  });

  it('waits for the other player and lets a bot take over their seat after 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderModal();
    await createRoom();
    server.room = joinDraft(server.room!, { id: 'ben', name: 'Ben' });

    fireEvent.click(screen.getByRole('button', { name: 'Start draft' }));
    const pack = await screen.findByRole('list', { name: 'Current pack' });
    expect(screen.getByText('Round 1 · Pick 1 of 15')).toBeInTheDocument();
    const waiting = screen.getByRole('region', { name: 'Players still picking' });
    expect(waiting).toHaveTextContent('Ben');

    const packSize = within(pack).getAllByRole('button').length;
    const picked = within(pack).getAllByRole('button')[0].getAttribute('aria-label')!;
    const pickedName = picked.replace('Pick ', '');
    fireEvent.click(within(pack).getAllByRole('button')[0]);

    // The pick shows in the pile at once; the rest of the pack waits until it is passed on.
    expect(screen.getByText('Your drafted cards (1)')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Your drafted cards' })).getByRole('img', {
        name: pickedName,
      }),
    ).toBeInTheDocument();
    const waitingPack = screen.getByRole('list', { name: 'Pack waiting to be passed' });
    const rest = within(waitingPack).getAllByRole('button');
    expect(rest).toHaveLength(packSize - 1);
    rest.forEach(button => expect(button).toHaveAttribute('aria-disabled', 'true'));
    expect(await screen.findByRole('status')).toHaveTextContent(`You picked ${pickedName}.`);
    expect(screen.queryByRole('list', { name: 'Current pack' })).not.toBeInTheDocument();
    expect(server.room!.picks[0]).toBe(picked.replace('Pick Card ', 'card-'));

    // The greyed-out cards can't be picked, but still show their preview.
    fireEvent.click(rest[0]);
    expect(server.room!.picks[0]).toBe(picked.replace('Pick Card ', 'card-'));
    const restName = rest[0].getAttribute('aria-label')!.replace('Pick ', '');
    fireEvent.mouseEnter(rest[0]);
    expect(await screen.findByRole('img', { name: `Preview of ${restName}` })).toBeInTheDocument();
    fireEvent.mouseLeave(rest[0]);

    // A bot can only take over once the pick has been open for 30 seconds.
    const takeOver = () => within(waiting).queryByRole('button', { name: 'Let a bot take over' });
    act(() => {
      vi.advanceTimersByTime(25_000);
    });
    expect(takeOver()).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    fireEvent.click(takeOver()!);
    fireEvent.click(await screen.findByRole('button', { name: 'Let a bot pick' }));

    await waitFor(() => expect(screen.getByText('Round 1 · Pick 2 of 15')).toBeInTheDocument());
    expect(screen.getByText('Your drafted cards (1)')).toBeInTheDocument();
    expect(screen.getByText('Everyone else has picked.')).toBeInTheDocument();
    // The next pack replaces the waiting one.
    expect(
      screen.queryByRole('list', { name: 'Pack waiting to be passed' }),
    ).not.toBeInTheDocument();
    within(screen.getByRole('list', { name: 'Current pack' }))
      .getAllByRole('button')
      .forEach(button => expect(button).not.toHaveAttribute('aria-disabled'));
  });
  it('puts the card back into the pack when the pick does not reach the room', async () => {
    renderModal();
    await createRoom();
    server.room = joinDraft(server.room!, { id: 'ben', name: 'Ben' });
    fireEvent.click(screen.getByRole('button', { name: 'Start draft' }));
    const pack = await screen.findByRole('list', { name: 'Current pack' });
    const packSize = within(pack).getAllByRole('button').length;

    server.offline = true;
    fireEvent.click(within(pack).getAllByRole('button')[0]);
    expect(screen.getByText('Your drafted cards (1)')).toBeInTheDocument();

    expect(await screen.findByText(/Couldn't reach the server./)).toBeInTheDocument();
    expect(screen.getByText('Your drafted cards (0)')).toBeInTheDocument();
    const restored = screen.getByRole('list', { name: 'Current pack' });
    expect(within(restored).getAllByRole('button')).toHaveLength(packSize);
    expect(server.room!.picks[0]).toBeNull();
  });

  it('says that a finished room is deleted soon', async () => {
    const cardsById = new Map(cards.map(card => [card.uuid, card]));
    let room: SharedDraft = startSharedDraft(
      { ...createLobby({ id: 'ann', name: 'Ann' }), code: 'ABCDEF', version: 1 },
      cards,
      cards,
    );
    while (room.status === 'drafting') {
      room = submitPick(room, 'ann', room.packs[0][0], cardsById);
    }
    server.room = room;
    localStorage.setItem('mtg-funset:draftPlayerId', 'ann');

    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Draft with others' }));
    fireEvent.change(screen.getByLabelText('Room code'), { target: { value: 'ABCDEF' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join draft' }));

    expect(await screen.findByText('Draft complete')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      'The draft room is deleted 15 minutes after the last pick.',
    );
    expect(screen.getByText('Your drafted cards (45)')).toBeInTheDocument();
  });

  describe('card pool', () => {
    const ideas = cards.slice(0, 5).map(
      (card, index) =>
        ({
          ...card,
          uuid: `idea-${index}`,
          name: `Idea ${index}`,
          meta: { ...card.meta, state: CardState.Draft },
        }) as CardInterface,
    );
    const renderPool = (shown: CardInterface[]) =>
      render(
        <Store.Provider
          value={{
            cards,
            mechanics: [],
            annotationAccessor: {},
            user: [UNKNOWN_CREATOR, ann],
            currentUser: ann,
            dispatch: () => {},
          }}
        >
          <DraftSimulatorModal
            open
            onClose={vi.fn()}
            cards={shown}
            allCards={[...cards, ...ideas]}
          />
        </Store.Provider>,
      );

    it('lets the host choose the card pool the packs are opened from', async () => {
      renderPool(ideas);
      await createRoom();

      expect(screen.getByRole('radio', { name: 'Current filters' })).toBeChecked();
      expect(screen.getByText('Commons: 5 (max 4 copies)')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: 'All approved cards' }));
      expect(screen.getByText('Commons: 20 (max 4 copies)')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Balance colors per rarity' }));
      expect(screen.getByRole('checkbox', { name: 'Balance colors per rarity' })).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'Start draft' }));
      await screen.findByRole('list', { name: 'Current pack' });
      expect(server.room!.pool?.total).toBe(20);
      expect(server.room!.packs.flat().every(uuid => uuid.startsWith('card-'))).toBe(true);
    });

    it("doesn't start a draft from a pool without draftable cards", async () => {
      renderPool([]);
      await createRoom();

      expect(screen.getByRole('alert')).toHaveTextContent('There are no draftable cards');
      expect(screen.getByRole('button', { name: 'Start draft' })).toBeDisabled();
    });
  });
});
