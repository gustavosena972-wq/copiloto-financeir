import { useState } from 'react';

/** True while a finger is on the button or a mouse is over it. Spread `handlers` on the button. */
export function useTouch() {
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  return {
    lit: pressed || hovered,
    handlers: {
      onPressIn: () => setPressed(true),
      onPressOut: () => setPressed(false),
      onHoverIn: () => setHovered(true),
      onHoverOut: () => setHovered(false),
    },
  };
}

// How each kind of button reacts to a mouse over it or a finger on it. One look per kind, in every screen.
/** A row inside a card: a soft background that goes 8 px past the content, so the text stays on the grid. */
export const ROW = '-mx-2 rounded-xl px-2 hover:bg-muted active:bg-muted';
/** A whole card that opens something: it lifts a little. */
export const CARD = 'rounded-2xl hover:-translate-y-0.5 web:hover:shadow-md';
/** Text that works as a button. */
export const LINK = 'hover:opacity-60 active:opacity-60';
