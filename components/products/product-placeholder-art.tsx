/**
 * Authored stock illustrations for an item or starter-pack row with no photo.
 * A chemist's bottle is deliberately not a generic "pill" glyph.
 */
export function ProductPlaceholderArt({
  isPharmacy,
  className,
}: {
  isPharmacy: boolean;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 88 88"
      fill="none"
      focusable="false"
      aria-hidden="true"
    >
      {isPharmacy ? (
        <>
          <ellipse cx="44" cy="78" rx="23" ry="3.5" fill="#1D4B3B" opacity="0.1" />
          <rect x="34" y="9" width="20" height="10" rx="2" fill="#1D4B3B" />
          <path
            d="M31 25h26l8 11v29c0 5.5-4.5 10-10 10H33c-5.5 0-10-4.5-10-10V36l8-11Z"
            fill="#FCFAF5"
            stroke="#1D4B3B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M31 25c7 4.2 19 4.2 26 0"
            stroke="#1D4B3B"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect
            x="30"
            y="46"
            width="28"
            height="21"
            rx="1.5"
            fill="#E3EBE5"
            stroke="#1D4B3B"
            strokeWidth="1.4"
          />
          <path
            d="M44 51.5v10M39 56.5h10"
            stroke="#1D4B3B"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M32 73h24"
            stroke="#1D4B3B"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.4"
          />
        </>
      ) : (
        <>
          <ellipse cx="44" cy="78" rx="25" ry="3.5" fill="#1D4B3B" opacity="0.1" />
          <path
            d="M20 37h48v29c0 4.5-3.5 8-8 8H28c-4.5 0-8-3.5-8-8V37Z"
            fill="#FCFAF5"
            stroke="#1D4B3B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="m20 37 15-13h38l-5 13H20ZM35 24v13"
            fill="#E3EBE5"
            stroke="#1D4B3B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M45 50h13v16H45z"
            fill="#E3EBE5"
            stroke="#1D4B3B"
            strokeWidth="1.3"
          />
          <path
            d="M48.5 56h6M48.5 60h4"
            stroke="#1D4B3B"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
