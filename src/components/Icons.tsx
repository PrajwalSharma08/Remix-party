import React from "react";

export function MarigoldSvg({ className = "h-5 w-5" }: { className?: string }) {
  const petals = Array.from({ length: 12 }, (_, idx) => idx * 30);
  const inner = Array.from({ length: 10 }, (_, idx) => idx * 36 + 18);

  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      {petals.map((deg) => (
        <ellipse
          key={`outer-${deg}`}
          cx="20"
          cy="7"
          rx="3.4"
          ry="7.5"
          fill="#d00000"
          transform={`rotate(${deg} 20 20)`}
        />
      ))}
      {inner.map((deg) => (
        <ellipse
          key={`inner-${deg}`}
          cx="20"
          cy="11"
          rx="2.8"
          ry="5.5"
          fill="#ff6b00"
          transform={`rotate(${deg} 20 20)`}
        />
      ))}
      <circle cx="20" cy="20" r="5" fill="#ffd166" />
    </svg>
  );
}

export function CloseSvg({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </svg>
  );
}

export function PauseBarsSvg({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 10 10"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="1.5" y="1" width="2.5" height="8" rx="0.6" />
      <rect x="6" y="1" width="2.5" height="8" rx="0.6" />
    </svg>
  );
}

export function InstagramSvg({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
