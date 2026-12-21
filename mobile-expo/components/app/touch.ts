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
