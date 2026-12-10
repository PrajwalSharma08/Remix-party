import React from "react";
import Link from "next/link";
import { BRAND } from "@/config/brand";

interface LegalShellProps {
  title: string;
  updated: string;
  children: React.ReactNode;
}

export function LegalShell({ title, updated, children }: LegalShellProps) {
  return (
    <div className="naux-root min-h-dvh bg-ink font-sans text-white">
      <main className="mx-auto min-h-dvh max-w-3xl px-6 py-12 md:px-10">
        <Link href="/" className="font-display text-3xl tracking-wide text-lime">
          {BRAND.name}
        </Link>
        <h1 className="mt-10 font-display text-[clamp(48px,7vw,96px)] uppercase leading-[0.9]">
          {title}
        </h1>
        <p className="mt-3 text-lg text-white/45">{updated}</p>
        <div className="mt-10 space-y-6 text-xl leading-relaxed text-white/80 [&_a]:text-lime [&_a]:underline [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-3xl [&_h2]:uppercase [&_h2]:tracking-wide [&_h2]:text-white [&_li]:ml-6 [&_li]:list-disc">
          {children}
        </div>
      </main>
    </div>
  );
}
