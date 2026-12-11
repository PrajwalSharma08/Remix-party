import React from "react";
import Link from "next/link";
import { LegalShell } from "@/components/LegalShell";
import { BRAND } from "@/config/brand";

export const metadata = {
  title: `Payments and refunds — ${BRAND.displayName}`,
};

export default function RefundsPage() {
  return (
    <LegalShell title="Payments and refunds" updated="Last updated December 2026">
      <div className="rounded-2xl border-2 border-lime bg-lime/10 p-6 md:p-8">
        <p className="font-display text-[clamp(36px,5.5vw,64px)] uppercase leading-[0.95] text-lime">
          100% Free.
          <br />
          No payments.
        </p>
        <p className="mt-4 text-xl text-white/85">
          {BRAND.displayName} has no paid tiers, subscriptions, or paywalls.
          Nothing is on sale and {BRAND.displayName} takes no payments from
          anyone.
        </p>
      </div>

      <p>
        {BRAND.displayName} is operated by {BRAND.creatorName}.
      </p>

      <h2>{BRAND.displayName} never charges for music</h2>
      <p>
        Ad-Free sets stream directly via the public Audius API, local audio
        files, or custom MP3 URLs with zero ads. Optional YouTube playback runs
        via the official YouTube embed player (ad-free when signed into YouTube
        Premium in your browser).
      </p>

      <h2>Questions</h2>
      <p>
        Email <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>.
      </p>

      <p className="pt-4 text-base text-white/50">
        <Link href="/contact">Contact</Link> · <Link href="/terms">Terms</Link>{" "}
        · <Link href="/privacy">Privacy</Link>
      </p>
    </LegalShell>
  );
}
