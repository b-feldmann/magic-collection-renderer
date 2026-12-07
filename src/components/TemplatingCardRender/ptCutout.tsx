import React from 'react';

import styles from './TemplatingCardRender.module.scss';

import { CARD_ZOOM_ATTRIBUTE, TEXT_BLOCKS } from './designSizeLayout';

// The P/T box overlaps the bottom right corner of the rules box, and print
// wraps the rules text around it: lines beside the box end before it, lines
// above it keep the full measure. The text area is the rules box minus the
// P/T box.
//
// CSS can only wrap text around floats, which sit at the top of their block.
// Two floats at the top of the text's content block reach the P/T box: an
// invisible zero-width spacer down to the P/T box's top, then (cleared below
// it) the cut-out itself, as wide as the P/T box reaches into the text. The
// content block is a flex item (the rules text is centered in its box), which
// grows to hold its floats, so the cut-out only reaches down to the last line:
// it never makes the text taller than its lines do. Where the P/T box starts
// and where the last line ends depend on each other (wrapping adds lines,
// centered text then moves up), so `wrapAroundPtBox` sizes the floats by
// measuring until they settle.

/** Marks the P/T box image the rules text wraps around. */
export const PT_BOX_ATTRIBUTE = 'data-pt-box';
const SPACER_ATTRIBUTE = 'data-pt-spacer';
/** Marks the float that keeps the text clear of the P/T box. */
export const PT_CUTOUT_ATTRIBUTE = 'data-pt-cutout';

interface PtCutoutProps {
  /**
   * Whether the P/T box image has loaded (its size is only known then), and
   * what places it (its image, the art style). Kept in the markup, so the text
   * is fitted again when the P/T box loads or moves: TextResize only notices
   * changes to its own content and size.
   */
  placement: string | null;
}

/** The floats that wrap rules text around the P/T box; the first children of the text's content block. */
export const PtCutout = ({ placement }: PtCutoutProps) => (
  <>
    <div className={styles.ptSpacer} {...{ [SPACER_ATTRIBUTE]: '' }} />
    <div className={styles.ptCutout} {...{ [PT_CUTOUT_ATTRIBUTE]: placement ?? 'pending' }} />
  </>
);

// Enough for the floats to settle (usually two or three rounds).
const MAX_ROUNDS = 8;
const EPSILON = 0.5;

const setSize = (el: HTMLElement, width: number, height: number) => {
  el.style.width = width ? `${width}px` : '';
  el.style.height = height ? `${height}px` : '';
};

const textBottom = (content: HTMLElement) => {
  let bottom = -Infinity;
  content.querySelectorAll<HTMLElement>(TEXT_BLOCKS).forEach(block => {
    const rect = block.getBoundingClientRect();
    if (rect.height) bottom = Math.max(bottom, rect.bottom);
  });
  return bottom;
};

/**
 * Sizes the cut-out floats inside the fitted text `el` (a TextResize box) so
 * no line runs into the card's P/T box. Without a P/T box beside the text, or
 * with text that ends above it, the floats take no room. Run it whenever the
 * text's size or position changed.
 */
export const wrapAroundPtBox = (el: HTMLElement) => {
  const spacer = el.querySelector<HTMLElement>(`[${SPACER_ATTRIBUTE}]`);
  const cutout = el.querySelector<HTMLElement>(`[${PT_CUTOUT_ATTRIBUTE}]`);
  const content = spacer?.parentElement;
  if (!spacer || !cutout || !content) return;
  setSize(spacer, 0, 0);
  setSize(cutout, 0, 0);

  const pt = el
    .closest(`[${CARD_ZOOM_ATTRIBUTE}]`)
    ?.querySelector<HTMLImageElement>(`img[${PT_BOX_ATTRIBUTE}]`);
  if (!pt?.complete || !pt.naturalWidth) return;

  const box = el.getBoundingClientRect();
  // Rects are in (zoomed) viewport px, float sizes in CSS px.
  const scale = el.offsetHeight ? box.height / el.offsetHeight : 1;
  if (!scale) return;

  const ptBox = pt.getBoundingClientRect();
  const width = (content.getBoundingClientRect().right - ptBox.left) / scale;
  if (width <= EPSILON || ptBox.right <= box.left || ptBox.top >= box.bottom) return;

  let spacerHeight = 0;
  let cutoutHeight = 0;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const top = spacer.getBoundingClientRect().top;
    const cutoutTop = Math.max(top, ptBox.top);
    // Down to the last line, but not past the P/T box or the text box.
    const floor = Math.min(ptBox.bottom, box.bottom);
    const wantedCutout = Math.max(0, (Math.min(textBottom(content), floor) - cutoutTop) / scale);
    const wantedSpacer = wantedCutout ? (cutoutTop - top) / scale : 0;
    if (
      Math.abs(wantedCutout - cutoutHeight) < EPSILON &&
      Math.abs(wantedSpacer - spacerHeight) < EPSILON
    ) {
      return;
    }
    spacerHeight = wantedSpacer;
    cutoutHeight = wantedCutout;
    setSize(spacer, 0, spacerHeight);
    setSize(cutout, cutoutHeight ? width : 0, cutoutHeight);
  }

  // Not settled (wrapping a line moved the text off the P/T box and back):
  // keep every line in reach of the P/T box clear of it, even if the floats
  // then make the text block a little taller.
  const top = spacer.getBoundingClientRect().top;
  const cutoutTop = Math.max(top, ptBox.top);
  const floor = Math.min(ptBox.bottom, box.bottom);
  if (textBottom(content) > cutoutTop) {
    setSize(spacer, 0, (cutoutTop - top) / scale);
    setSize(cutout, width, Math.max(0, (floor - cutoutTop) / scale));
  }
};

/** Whether `block` has a line beside the (sized) P/T cut-out inside `el`. */
export const besidePtCutout = (el: HTMLElement, block: HTMLElement) => {
  const cutout = el.querySelector<HTMLElement>(`[${PT_CUTOUT_ATTRIBUTE}]`);
  if (!cutout?.offsetHeight) return false;
  const rect = cutout.getBoundingClientRect();
  const blockRect = block.getBoundingClientRect();
  return blockRect.bottom > rect.top + EPSILON && blockRect.top < rect.bottom - EPSILON;
};
