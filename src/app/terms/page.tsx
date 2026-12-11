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
        {BRAND.displayName} is a web app that mixes music at parties using
        ad-free Audius streams, local audio files, custom MP3 playlists, and an
        optional YouTube embedded player. By using it you agree to these terms.
      </p>

      <h2>Streaming &amp; Audio Sources</h2>
      <p>
        Ad-Free streaming uses Audius&apos;s public streaming API, user-supplied
        MP3/M3U links, and device-local audio files. Optional YouTube mode uses
        YouTube&apos;s embedded IFrame Player API; song availability depends on
        the respective provider and regional licensing.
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
