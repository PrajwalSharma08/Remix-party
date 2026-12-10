import React from "react";
import Link from "next/link";
import { LegalShell } from "@/components/LegalShell";
import { BRAND } from "@/config/brand";

export const metadata = {
  title: `Contact — ${BRAND.displayName}`,
};

export default function ContactPage() {
  return (
    <LegalShell title="Contact" updated="Last updated December 2026">
      <p>
        {BRAND.displayName} is created and operated by {BRAND.creatorName}, in
        India.
      </p>

      <h2>Email</h2>
      <p>
        <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>
      </p>

      <h2>Instagram</h2>
      <p>
        <a href={BRAND.instagramUrl} target="_blank" rel="noopener noreferrer">
          {BRAND.creatorHandle}
        </a>
      </p>

      <h2>GitHub</h2>
      <p>
        <a href={BRAND.githubUrl} target="_blank" rel="noopener noreferrer">
          github.com/PrajwalSharma08
        </a>
      </p>

      <p className="pt-4 text-base text-white/50">
        <Link href="/refunds">Payments and refunds</Link> ·{" "}
        <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link>
      </p>
    </LegalShell>
  );
}
