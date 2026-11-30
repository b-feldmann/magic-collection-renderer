import { flushSync } from 'react-dom';

/** The view transition name the picked card carries from the pack to its pile. */
export const PICK_TRANSITION_NAME = 'draft-pick';
/** Set on <html> while a pick animates, so the page-wide crossfade can be turned off. */
export const PICK_TRANSITION_CLASS = 'draft-pick-transition';
/** Marks a drafted card in the piles; its value is the card's uuid. */
export const DRAFTED_CARD_ATTRIBUTE = 'data-drafted-uuid';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const draftedCopies = (cardUuid: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(`[${DRAFTED_CARD_ATTRIBUTE}]`)).filter(
    element => element.getAttribute(DRAFTED_CARD_ATTRIBUTE) === cardUuid,
  );

/**
 * Applies a pick and lets the picked card fly from the pack into its pile. Without view
 * transitions (older browsers, tests) or with reduced motion the update simply happens.
 */
export const animatePick = (picked: HTMLElement | null, cardUuid: string, update: () => void) => {
  if (!picked || typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
    update();
    return;
  }
  const before = new Set(draftedCopies(cardUuid));
  const root = document.documentElement;
  picked.style.viewTransitionName = PICK_TRANSITION_NAME;
  root.classList.add(PICK_TRANSITION_CLASS);

  const transition = document.startViewTransition(() => {
    flushSync(update);
    // The old card was captured already; a card with the same key in the next pack keeps its
    // element, so the name must go before the new copy in the pile takes it over.
    picked.style.viewTransitionName = '';
    const landed = draftedCopies(cardUuid).find(element => !before.has(element));
    if (landed) landed.style.viewTransitionName = PICK_TRANSITION_NAME;
  });
  transition.finished
    .finally(() => {
      root.classList.remove(PICK_TRANSITION_CLASS);
      draftedCopies(cardUuid).forEach(element => {
        element.style.viewTransitionName = '';
      });
      picked.style.viewTransitionName = '';
    })
    // A failed update already surfaced through React; the animation has nothing to add.
    .catch(() => undefined);
};
