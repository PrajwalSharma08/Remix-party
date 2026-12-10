import React from "react";
import Link from "next/link";
import { LegalShell } from "@/components/LegalShell";
import { BRAND } from "@/config/brand";

export const metadata = {
  title: `Terms — ${BRAND.displayName}`,
};

export default function TermsPage() {
  return (
    <LegalShell title="Terms" updated="Last updated December 2026">
      <p>
        {BRAND.displayName} is a web app that plays music at parties through
        YouTube&apos;s embedded player. By using it you agree to these terms.
      </p>

      <h2>YouTube</h2>
      <p>
        All audio and video playback happens through YouTube&apos;s embedded
        IFrame Player API. Availability of individual songs depends on YouTube
        and regional licensing.
      </p>

      <h2>Use it fairly</h2>
      <ul>
        <li>Use {BRAND.displayName} for personal and private party playback.</li>
        <li>
          Do not attempt to rip, download, or bypass YouTube&apos;s playback
          controls.
        </li>
        <li>Respect copyright holders and YouTube&apos;s Terms of Service.</li>
      </ul>

      <h2>Plans and pricing</h2>
      <p>
        {BRAND.displayName} is completely free to use. Read more on{" "}
        <Link href="/refunds">Payments and refunds</Link>.
      </p>

      <h2>No guarantees</h2>
      <p>
        Provided as-is for house parties, weddings, and personal events.
      </p>

      <h2>Contact</h2>
      <p>
        Operated by {BRAND.creatorName}. Reach out at{" "}
        <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>.
      </p>
    </LegalShell>
  );
}
