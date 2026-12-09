import Link from "next/link";

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" width={size} height={size} className="rounded-[10px]" />
      <span className="font-display text-lg font-bold tracking-tight">Hold 2 Earn</span>
    </Link>
  );
}
