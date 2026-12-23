// The Archify mark: a crimson capital A with rounded corners on a pure-black rounded square.
// Same geometry as src-tauri/icons/app-icon.svg (the source of every window, taskbar and installer icon)
// and public/archify.svg (the favicon), so the brand is identical everywhere.
const GLYPH =
  "M482.9 222.0L541.1 222.0Q572.0 222.0 582.5 251.0L767.4 761.8Q782.0 802.0 739.2 802.0L673.0 802.0Q652.0 802.0 644.8 782.2L619.4 711.9Q615.1 700.0 602.5 700.0L421.5 700.0Q408.9 700.0 404.6 711.9L379.2 782.2Q372.0 802.0 351.0 802.0L284.8 802.0Q242.0 802.0 256.6 761.8L441.5 251.0Q452.0 222.0 482.9 222.0ZM530.8 467.1L570.6 577.2Q577.4 596.0 557.5 596.0L466.5 596.0Q446.6 596.0 453.4 577.2L493.2 467.1Q512.0 415.0 530.8 467.1Z";

export function LogoMark({
  size = 28,
  className,
  decorative = false,
}: {
  size?: number;
  className?: string;
  decorative?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      className={className}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Archify"}
      aria-hidden={decorative ? true : undefined}
    >
      <rect width="1024" height="1024" rx="216" fill="var(--brand-black, #000)" />
      <path fill="var(--brand-crimson, #d6163b)" fillRule="evenodd" d={GLYPH} />
    </svg>
  );
}
