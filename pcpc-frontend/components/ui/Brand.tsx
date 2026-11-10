import Image from 'next/image';

/**
 * To use the real PLENG logo, copy `Pleng-logo.jpeg` into `public/images/` and change this
 * constant to '/images/Pleng-logo.jpeg'. Until then a simple drafting-style mark is shown.
 */
export const BRAND_LOGO_SRC = '/images/Pleng-logo.jpeg';

export function BrandMark({ className = 'size-9' }: { className?: string }) {
  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      <Image src={BRAND_LOGO_SRC} alt="PLENG" width={40} height={40} priority className="h-full w-full object-contain" />
    </span>
  );
}
