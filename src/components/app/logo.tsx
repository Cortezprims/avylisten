"use client";

// Logo AVYLISTEN : casque + barres d'égaliseur animées

import { cn } from "@/lib/utils";

export function AvyLogo({
  size = 36,
  animated = true,
  className,
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Logo AVYLISTEN"
    >
      <defs>
        <linearGradient id="avyLogoGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="0.55" stopColor="#059669" />
          <stop offset="1" stopColor="#065f46" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill="url(#avyLogoGrad)" />
      <path
        d="M 150 268 a 106 106 0 0 1 212 0"
        fill="none"
        stroke="#ffffff"
        strokeWidth="30"
        strokeLinecap="round"
      />
      <rect x="118" y="258" width="58" height="108" rx="28" fill="#ffffff" />
      <rect x="336" y="258" width="58" height="108" rx="28" fill="#ffffff" />
      {animated ? (
        <g transform="translate(256 310)">
          <rect
            className="avy-eq-bar"
            x="-38"
            y="-24"
            width="20"
            height="48"
            rx="10"
            fill="#ffffff"
            opacity="0.72"
            style={{ animationDelay: "0ms" }}
          />
          <rect
            className="avy-eq-bar"
            x="-10"
            y="-46"
            width="20"
            height="88"
            rx="10"
            fill="#ffffff"
            style={{ animationDelay: "180ms" }}
          />
          <rect
            className="avy-eq-bar"
            x="18"
            y="-24"
            width="20"
            height="48"
            rx="10"
            fill="#ffffff"
            opacity="0.72"
            style={{ animationDelay: "360ms" }}
          />
        </g>
      ) : (
        <g>
          <rect x="218" y="286" width="20" height="48" rx="10" fill="#ffffff" opacity="0.72" />
          <rect x="246" y="264" width="20" height="88" rx="10" fill="#ffffff" />
          <rect x="274" y="286" width="20" height="48" rx="10" fill="#ffffff" opacity="0.72" />
        </g>
      )}
    </svg>
  );
}

/** Grandes barres d'égaliseur pour les visuels de page. */
export function EqualizerBars({
  className,
  barClassName,
  count = 5,
}: {
  className?: string;
  barClassName?: string;
  count?: number;
}) {
  const delays = [0, 140, 280, 90, 220, 60, 180, 120];
  return (
    <div className={cn("flex items-end gap-1.5", className)} aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "avy-eq-bar block w-2 rounded-full bg-emerald-500 dark:bg-emerald-400",
            barClassName
          )}
          style={{
            height: `${28 + ((i * 37) % 44)}px`,
            animationDelay: `${delays[i % delays.length]}ms`,
          }}
        />
      ))}
    </div>
  );
}

/** Nom du produit avec typographie soignée. */
export function AvyWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-bold tracking-tight", className)}>
      AVY<span className="text-primary">LISTEN</span>
    </span>
  );
}
