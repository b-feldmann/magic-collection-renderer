import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App, { openOverCardModal } from './App';

describe('App', () => {
  it('renders without crashing', () => {
    render(<App />);
  });

  it('closes the card modal before opening another modal', () => {
    const setCardModalVisible = vi.fn();
    const setModalVisible = vi.fn();

    openOverCardModal(setCardModalVisible, setModalVisible);

    expect(setCardModalVisible).toHaveBeenCalledBefore(setModalVisible);
    expect(setCardModalVisible).toHaveBeenCalledWith(false);
    expect(setModalVisible).toHaveBeenCalledWith(true);
  });
});
