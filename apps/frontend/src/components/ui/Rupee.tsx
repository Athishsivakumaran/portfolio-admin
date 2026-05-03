// Renders the Indian Rupee symbol (₹) using a font stack that draws it well.
// DM Sans's ₹ glyph looks thin/disconnected next to its digits; system + Noto Sans
// versions of the glyph have proper weight and baseline.

const RUPEE_FONT = "'Noto Sans', 'Segoe UI', system-ui, -apple-system, sans-serif";

interface Props {
  /** Optional space between the symbol and the next character. Defaults to a hair space. */
  trailing?: 'none' | 'thin' | 'normal';
}

export function Rupee({ trailing = 'thin' }: Props = {}) {
  const space =
    trailing === 'normal' ? ' ' :
    trailing === 'thin'   ? ' ' :   // U+2009 thin space
    '';
  return <span style={{ fontFamily: RUPEE_FONT, fontWeight: 'inherit' }}>{`₹${space}`}</span>;
}
