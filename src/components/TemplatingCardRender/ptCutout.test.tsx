import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';

import { CARD_ZOOM_ATTRIBUTE } from './designSizeLayout';
import { PT_BOX_ATTRIBUTE, PT_CUTOUT_ATTRIBUTE, PtCutout, wrapAroundPtBox } from './ptCutout';
import TemplatingCardRender from './TemplatingCardRender';
import { Store, StoreType } from '../../store';
import { CardType, RarityType } from '../../interfaces/enums';
import { UNKNOWN_CREATOR } from '../../utils/constants';

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
}

const rect = (left: number, top: number, right: number, bottom: number) =>
  ({
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

/**
 * A text box (x 0–100, y 0–150) with top-aligned text, and a P/T box reaching
 * into its bottom right corner (x 80–130, y 90–160). The text ends at
 * `textEnd`, one 20px line lower once a cut-out takes room beside it.
 */
const setUp = (textEnd: number, ptLoaded = true) => {
  const { container } = render(
    <div {...{ [CARD_ZOOM_ATTRIBUTE]: '' }}>
      <img alt="" {...{ [PT_BOX_ATTRIBUTE]: '' }} />
      <div data-testid="box">
        <div>
          <PtCutout placement="test" />
          <p>Rules text</p>
        </div>
      </div>
    </div>,
  );
  const box = container.querySelector<HTMLElement>('[data-testid="box"]')!;
  const cutout = container.querySelector<HTMLElement>(`[${PT_CUTOUT_ATTRIBUTE}]`)!;
  const spacer = cutout.previousElementSibling as HTMLElement;
  const content = box.firstElementChild as HTMLElement;
  const img = container.querySelector('img')!;

  Object.defineProperty(img, 'complete', { value: ptLoaded });
  Object.defineProperty(img, 'naturalWidth', { value: ptLoaded ? 377 : 0 });
  Object.defineProperty(box, 'offsetHeight', { value: 150 });
  img.getBoundingClientRect = () => rect(80, 90, 130, 160);
  box.getBoundingClientRect = () => rect(0, 0, 100, 150);
  content.getBoundingClientRect = () => rect(0, 0, 100, 150);
  spacer.getBoundingClientRect = () => rect(100, 0, 100, parseFloat(spacer.style.height) || 0);
  content.querySelector('p')!.getBoundingClientRect = () =>
    rect(0, 0, 100, textEnd + (parseFloat(cutout.style.height) ? 20 : 0));

  return { box, spacer, cutout };
};

describe('wrapAroundPtBox', () => {
  it('cuts the P/T box out of the text down to the last line', () => {
    const { box, spacer, cutout } = setUp(100);

    wrapAroundPtBox(box);

    // The spacer reaches down to the P/T box; the cut-out covers it from
    // there to the last line (which wrapping pushed down by a line).
    expect(spacer.style.height).toBe('90px');
    expect(cutout.style.width).toBe('20px');
    expect(cutout.style.height).toBe('30px');
  });

  it('takes no room when the text ends above the P/T box', () => {
    const { box, spacer, cutout } = setUp(80);

    wrapAroundPtBox(box);

    expect(spacer.style.height).toBe('');
    expect(cutout.style.height).toBe('');
  });

  it('waits for the P/T box image to load', () => {
    const { box, cutout } = setUp(100, false);

    wrapAroundPtBox(box);

    expect(cutout.style.height).toBe('');
  });
});

const mockStoreValue: StoreType = {
  cards: [],
  mechanics: [],
  annotationAccessor: {},
  user: [UNKNOWN_CREATOR],
  currentUser: UNKNOWN_CREATOR,
  dispatch: () => {},
};

const renderCard = (cardTypes: CardType[]) =>
  render(
    <Store.Provider value={mockStoreValue}>
      <TemplatingCardRender
        name="Test Card"
        rarity={RarityType.Common}
        cardID="test-pt-cutout"
        manaCost="{2}"
        cardTypes={cardTypes}
        cardText={['Some rules text.']}
        cardStats="3/2"
        collectionNumber={1}
        collectionSize={10}
      />
    </Store.Provider>,
  );

describe('TemplatingCardRender - rules text around the P/T box', () => {
  it('wraps a creature’s rules text around its P/T box', () => {
    const { container } = renderCard([CardType.Creature]);

    expect(container.querySelector(`img[${PT_BOX_ATTRIBUTE}]`)).toBeInTheDocument();
    expect(container.querySelector(`[${PT_CUTOUT_ATTRIBUTE}]`)).toBeInTheDocument();
  });

  it('leaves the rules text of a card without P/T box a plain rectangle', () => {
    const { container } = renderCard([CardType.Instant]);

    expect(container.querySelector(`[${PT_CUTOUT_ATTRIBUTE}]`)).not.toBeInTheDocument();
  });
});
