// The invisible grid. Every space is a multiple of 4: 8 inside a group, 12 or 16 between parts of a
// card, 20 (p-5) from the card's edge to its content, 24 (gap-6) between cards.
import { useWindowDimensions } from 'react-native';

/** Side margin shared by titles, cards and footers, so their edges line up in all screens. */
export const useGutter = () => (useNarrow() ? 16 : 20);
/** Very small phones, where drawings give their room to the numbers. */
export const useNarrow = () => useWindowDimensions().width < 340;
/** On tablets and folded-out phones the content stays in a readable column. */
export const COLUMN = { width: '100%', maxWidth: 640, alignSelf: 'center' } as const;
