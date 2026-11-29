import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UNKNOWN_CREATOR } from '../../utils/constants';
import CollectionActions from './CollectionActions';

describe('CollectionActions draft simulator', () => {
  it('shows a draft simulator action and invokes it', () => {
    const onOpenDraftSimulator = vi.fn();
    render(
      <CollectionActions
        currentUser={{ ...UNKNOWN_CREATOR, seenCards: [], lastSeenVersion: 0 }}
        users={[]}
        onCreate={() => {}}
        onEditMechanics={() => {}}
        onSwitchUser={() => {}}
        onReload={() => {}}
        onOpenDraftSimulator={onOpenDraftSimulator}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Draft simulator' }));
    expect(onOpenDraftSimulator).toHaveBeenCalledOnce();
  });
});
