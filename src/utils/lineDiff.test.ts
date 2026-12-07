import { describe, expect, it } from 'vitest';
import { diffWords } from './lineDiff';

describe('diffWords', () => {
  it('marks a replaced word as removed, then added', () => {
    expect(diffWords('You lose one life.', 'You lose 1 life.')).toEqual([
      { type: 'same', text: 'You lose ' },
      { type: 'removed', text: 'one' },
      { type: 'added', text: '1' },
      { type: 'same', text: ' life.' },
    ]);
  });

  it('marks inserted and removed words', () => {
    expect(diffWords('Draw a card and lose 2 life.', 'Draw a card and you lose 2 life.')).toEqual([
      { type: 'same', text: 'Draw a card and ' },
      { type: 'added', text: 'you ' },
      { type: 'same', text: 'lose 2 life.' },
    ]);
    expect(diffWords('Discard a card from your hand.', 'Discard a card.')).toEqual([
      { type: 'same', text: 'Discard a card' },
      { type: 'removed', text: ' from your hand' },
      { type: 'same', text: '.' },
    ]);
    // A comma after a word doesn't change the word.
    expect(
      diffWords('When ~ enters the battlefield, draw a card.', 'When ~ enters, draw a card.'),
    ).toEqual([
      { type: 'same', text: 'When ~ enters' },
      { type: 'removed', text: ' the battlefield' },
      { type: 'same', text: ', draw a card.' },
    ]);
  });

  it('returns the line unchanged when nothing changes', () => {
    expect(diffWords('Draw a card.', 'Draw a card.')).toEqual([
      { type: 'same', text: 'Draw a card.' },
    ]);
  });
});
