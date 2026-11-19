import Image from 'next/image';

/** The round emblem has no background and a navy ring, so it sits on a white disc: visible on the navy sidebar and on light screens alike. */
export const BRAND_LOGO_SRC = '/images/pleng-emblem.png';

export function BrandMark({ className = 'size-9' }: { className?: string }) {
  return (
    <span className={`relative inline-block shrink-0 rounded-full bg-white ${className}`}>
      <Image src={BRAND_LOGO_SRC} alt="PLENG" width={120} height={112} priority className="absolute inset-[1%] h-[98%] w-[98%] object-contain" />
    </span>
  );
}
