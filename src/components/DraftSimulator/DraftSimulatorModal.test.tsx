import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CardInterface from '../../interfaces/CardInterface';
import { CardState, CardType, RarityType } from '../../interfaces/enums';
import { Store, StoreType } from '../../store';
import { UNKNOWN_CREATOR } from '../../utils/constants';
import DraftSimulatorModal from './DraftSimulatorModal';

vi.mock('../TemplatingCardRender/index', () => ({
  default: ({ cardID }: { cardID: string }) => <span>{cardID}</span>,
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

const store: StoreType = {
  cards,
  mechanics: [],
  annotationAccessor: {},
  user: [UNKNOWN_CREATOR],
  currentUser: UNKNOWN_CREATOR,
  dispatch: () => {},
};

const renderModal = () =>
  render(
    <Store.Provider value={store}>
      <DraftSimulatorModal open onClose={vi.fn()} cards={cards} allCards={cards} />
    </Store.Provider>,
  );

describe('DraftSimulatorModal', () => {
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

  it('restarts a draft and completes after 45 user picks', () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Draft simulator' });

    for (let pick = 0; pick < 45; pick += 1) {
      const pack = within(dialog).getByRole('list', { name: 'Current pack' });
      fireEvent.click(within(pack).getAllByRole('button')[0]);
    }
    expect(within(dialog).getByText('Draft complete')).toBeInTheDocument();
    expect(within(dialog).getByText('Your drafted cards (45)')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Restart draft' }));
    expect(within(dialog).getByText('Round 1 · Pick 1 of 15')).toBeInTheDocument();
    expect(within(dialog).getByText('Your drafted cards (0)')).toBeInTheDocument();
  });
});
