import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CardInterface from '../../interfaces/CardInterface';
import { CardState, CardType, RarityType } from '../../interfaces/enums';
import { Store, StoreType } from '../../store';
import { UNKNOWN_CREATOR } from '../../utils/constants';
import DraftSimulatorModal from './DraftSimulatorModal';

vi.mock('../TemplatingCardRender/index', () => ({
  default: ({ cardID, cover }: { cardID: string; cover?: string }) => (
    <span data-testid="card-render" data-cover={cover}>
      {cardID}
    </span>
  ),
}));

const getImage = vi.hoisted(() => vi.fn());
vi.mock('../../actions/imageActions', () => ({ getImage }));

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

const store: StoreType = {
  cards,
  mechanics: [],
  annotationAccessor: {},
  user: [UNKNOWN_CREATOR],
  currentUser: UNKNOWN_CREATOR,
  dispatch: () => {},
};

const renderModal = (onClose = vi.fn()) =>
  render(
    <Store.Provider value={store}>
      <DraftSimulatorModal open onClose={onClose} cards={cards} allCards={cards} />
    </Store.Provider>,
  );

// The toolbar button; the modal's own X button is labelled "Close" too.
const closeButton = () =>
  screen.getByText('Close', { selector: 'button > span' }).closest('button')!;

describe('DraftSimulatorModal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows the current pack and requires a card selection before advancing', () => {
    renderModal();

    const dialog = screen.getByRole('dialog', { name: 'Draft simulator' });
    expect(within(dialog).getByText('Round 1 · Pick 1 of 15')).toBeInTheDocument();
    expect(within(dialog).getByRole('list', { name: 'Draft pool' })).toBeInTheDocument();
    expect(within(dialog).getByText('Commons: 20 (max 4 copies)')).toBeInTheDocument();
    const warning = within(dialog).getByRole('alert');
    expect(warning).toHaveTextContent('The draft pool is too small; duplicates will be needed.');
    expect(warning.textContent?.match(/duplicates will be needed/g)).toHaveLength(1);
    expect(within(dialog).getByRole('list', { name: 'Current pack' })).toBeInTheDocument();
    expect(within(dialog).getByText('Your drafted cards (0)')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Next pick/ })).not.toBeInTheDocument();
  });

  it('drafts the selected card, rotates the pack, and sorts the user pool', () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Draft simulator' });
    const pack = within(dialog).getByRole('list', { name: 'Current pack' });
    fireEvent.click(within(pack).getAllByRole('button')[0]);

    expect(within(dialog).getByText('Round 1 · Pick 2 of 15')).toBeInTheDocument();
    expect(within(dialog).getByText('Your drafted cards (1)')).toBeInTheDocument();
    expect(within(dialog).getByRole('list', { name: 'Your drafted cards' })).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: /CMC 1/ })).toBeInTheDocument();
  });

  it('shows a larger card preview on hover', () => {
    vi.useFakeTimers();
    renderModal();
    const pack = screen.getByRole('list', { name: 'Current pack' });
    const cardButton = within(pack).getAllByRole('button')[0];
    const cardName = cardButton.getAttribute('aria-label')!.replace('Pick ', '');
    act(() => {
      fireEvent.mouseEnter(cardButton);
      vi.advanceTimersByTime(150);
    });

    expect(screen.getByRole('img', { name: `Preview of ${cardName}` })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('completes after 45 user picks, shows the bot drafts and restarts after asking', async () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Draft simulator' });

    for (let pick = 0; pick < 45; pick += 1) {
      const pack = within(dialog).getByRole('list', { name: 'Current pack' });
      fireEvent.click(within(pack).getAllByRole('button')[0]);
    }
    expect(within(dialog).getByText('Draft complete')).toBeInTheDocument();
    expect(within(dialog).getByText('Your drafted cards (45)')).toBeInTheDocument();

    const bots = within(dialog).getByRole('list', { name: 'Bot drafts' });
    expect(within(bots).getAllByText(/\(45 cards\)/)).toHaveLength(7);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Restart draft' }));
    const restartButtons = await screen.findAllByRole('button', { name: 'Restart draft' });
    fireEvent.click(restartButtons[restartButtons.length - 1]);
    await waitFor(() =>
      expect(within(dialog).getByText('Round 1 · Pick 1 of 15')).toBeInTheDocument(),
    );
    expect(within(dialog).getByText('Your drafted cards (0)')).toBeInTheDocument();
  });

  it('closes right away before the first pick', () => {
    const onClose = vi.fn();
    renderModal(onClose);

    fireEvent.click(closeButton());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before closing a draft with picks', async () => {
    const onClose = vi.fn();
    renderModal(onClose);
    const pack = screen.getByRole('list', { name: 'Current pack' });
    fireEvent.click(within(pack).getAllByRole('button')[0]);

    fireEvent.click(closeButton());
    // antd puts the confirm title in two elements.
    expect(await screen.findAllByText('Discard this draft?')).not.toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep drafting' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Round 1 · Pick 2 of 15')).toBeInTheDocument();

    fireEvent.click(closeButton());
    const confirmButtons = await screen.findAllByRole('button', { name: 'Close draft' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('shows the colors of the drafted cards and copies them as a list', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderModal();
    const copy = screen.getByRole('button', { name: 'Copy card list' });
    expect(copy).toBeDisabled();

    const pack = screen.getByRole('list', { name: 'Current pack' });
    const picked = within(pack).getAllByRole('button')[0].getAttribute('aria-label')!;
    fireEvent.click(within(pack).getAllByRole('button')[0]);

    const colors = screen.getByRole('list', { name: 'Colors of your drafted cards' });
    expect(colors).toHaveTextContent(/(White|Green) 1/);
    fireEvent.click(copy);

    expect(await screen.findByRole('status')).toHaveTextContent('Card list copied.');
    expect(writeText).toHaveBeenCalledWith(`1 ${picked.replace('Pick ', '')}`);
  });

  it('loads uploaded covers and shows them once they are in the store', () => {
    getImage.mockClear();
    const uploaded = cards.map(card => ({
      ...card,
      front: { ...card.front, cover: 'loading:art.png' },
    }));
    const view = (allCards: CardInterface[]) => (
      <Store.Provider value={store}>
        <DraftSimulatorModal open onClose={vi.fn()} cards={uploaded} allCards={allCards} />
      </Store.Provider>
    );
    const { rerender } = render(view(uploaded));
    const pack = screen.getByRole('list', { name: 'Current pack' });
    const packSize = within(pack).getAllByRole('button').length;
    const requested = new Set(getImage.mock.calls.map(([, card, slot]) => `${card.uuid}/${slot}`));
    expect(requested.size).toBe(packSize);
    expect([...requested].every(key => key.endsWith('/0'))).toBe(true);

    // The store replaces the cards once their images arrive; the draft keeps its own copies.
    const loaded = uploaded.map(card => ({
      ...card,
      front: { ...card.front, cover: 'data:image/png;base64,AAAA' },
    }));
    rerender(view(loaded));

    within(pack)
      .getAllByTestId('card-render')
      .forEach(render =>
        expect(render).toHaveAttribute('data-cover', 'data:image/png;base64,AAAA'),
      );
  });

  it('explains when there are no draftable cards', () => {
    const tokens = cards.map(card => ({
      ...card,
      front: { ...card.front, cardTypes: [CardType.Token] },
    }));
    render(
      <Store.Provider value={store}>
        <DraftSimulatorModal open onClose={vi.fn()} cards={tokens} allCards={tokens} />
      </Store.Provider>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('There are no draftable cards');
    expect(screen.queryByRole('list', { name: 'Current pack' })).not.toBeInTheDocument();
  });

  describe('card pool', () => {
    // Five ideas the collection shows, one of them liked by the current user; the approved cards
    // are hidden by the filters.
    const ideas = Array.from(
      { length: 5 },
      (_, index) =>
        ({
          ...cards[index],
          uuid: `idea-${index}`,
          name: `Idea ${index}`,
          front: { ...cards[index].front, name: `Idea ${index}` },
          meta: {
            ...cards[index].meta,
            state: CardState.Draft,
            likes: index === 0 ? [UNKNOWN_CREATOR.uuid] : [],
          },
        }) as CardInterface,
    );
    const collection = [...cards, ...ideas];
    const renderPool = (shown = ideas, allCards = collection) =>
      render(
        <Store.Provider value={store}>
          <DraftSimulatorModal open onClose={vi.fn()} cards={shown} allCards={allCards} />
        </Store.Provider>,
      );
    const packNames = () =>
      within(screen.getByRole('list', { name: 'Current pack' }))
        .getAllByRole('button')
        .map(button => button.getAttribute('aria-label'));

    it('drafts from the current filters by default', () => {
      renderPool();

      const picker = screen.getByRole('radiogroup', { name: 'Card pool' });
      expect(within(picker).getByRole('radio', { name: 'Current filters' })).toBeChecked();
      expect(screen.getByText('Commons: 5 (max 4 copies)')).toBeInTheDocument();
      expect(packNames().every(name => name?.startsWith('Pick Idea'))).toBe(true);
    });

    it('opens new packs from the chosen pool and remembers the choice', () => {
      const { unmount } = renderPool();

      fireEvent.click(screen.getByRole('radio', { name: 'All approved cards' }));
      expect(screen.getByText('Commons: 20 (max 4 copies)')).toBeInTheDocument();
      expect(packNames().some(name => name?.startsWith('Pick Idea'))).toBe(false);

      fireEvent.click(screen.getByRole('radio', { name: 'Approved + cards you liked' }));
      expect(screen.getByText('Commons: 21 (max 4 copies)')).toBeInTheDocument();

      unmount();
      renderPool();
      expect(screen.getByRole('radio', { name: 'Approved + cards you liked' })).toBeChecked();
    });

    it('asks before changing the pool of a draft with picks', async () => {
      renderPool();
      fireEvent.click(
        within(screen.getByRole('list', { name: 'Current pack' })).getAllByRole('button')[0],
      );

      fireEvent.click(screen.getByRole('radio', { name: 'All approved cards' }));
      expect(await screen.findAllByText('Discard this draft?')).not.toHaveLength(0);
      expect(screen.getByText('Your drafted cards (1)')).toBeInTheDocument();

      const confirm = await screen.findAllByRole('button', { name: 'Change card pool' });
      fireEvent.click(confirm[confirm.length - 1]);
      await waitFor(() => expect(screen.getByText('Your drafted cards (0)')).toBeInTheDocument());
      expect(screen.getByRole('radio', { name: 'All approved cards' })).toBeChecked();
      expect(screen.getByText('Commons: 20 (max 4 copies)')).toBeInTheDocument();
    });

    it('balances the colors per rarity when asked, after asking about the picks made', async () => {
      const { unmount } = renderPool();
      const balance = screen.getByRole('checkbox', { name: 'Balance colors per rarity' });
      expect(balance).not.toBeChecked();
      expect(balance).toHaveAccessibleDescription(/as often as the card pool has them/);
      fireEvent.click(
        within(screen.getByRole('list', { name: 'Current pack' })).getAllByRole('button')[0],
      );

      fireEvent.click(balance);
      const confirm = await screen.findAllByRole('button', { name: 'Open new packs' });
      fireEvent.click(confirm[confirm.length - 1]);
      await waitFor(() => expect(screen.getByText('Your drafted cards (0)')).toBeInTheDocument());
      const balanced = screen.getByRole('checkbox', { name: 'Balance colors per rarity' });
      expect(balanced).toBeChecked();
      expect(balanced).toHaveAccessibleDescription(/Every color shows up about equally often/);

      unmount();
      renderPool();
      expect(screen.getByRole('checkbox', { name: 'Balance colors per rarity' })).toBeChecked();
    });

    it('explains when the chosen pool has no cards instead of drafting the whole collection', () => {
      renderPool(ideas, ideas);

      fireEvent.click(screen.getByRole('radio', { name: 'All approved cards' }));

      expect(screen.getByRole('alert')).toHaveTextContent('There are no approved cards');
      expect(screen.queryByRole('list', { name: 'Current pack' })).not.toBeInTheDocument();
    });
  });
});
