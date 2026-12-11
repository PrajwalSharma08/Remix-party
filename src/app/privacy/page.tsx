import React from "react";
import Link from "next/link";
import { LegalShell } from "@/components/LegalShell";
import { BRAND } from "@/config/brand";

export const metadata = {
  title: `Privacy — ${BRAND.displayName}`,
};

export default function PrivacyPage() {
  return (
    <LegalShell title="Privacy" updated="Last updated December 2026">
      <p>
        {BRAND.displayName} plays music at parties. Everything runs directly in
        your browser with no account required and no personal data collected on
        our servers.
      </p>

      <h2>What gets stored</h2>
      <ul>
        <li>
          <strong>Saved sets.</strong> Any party set you choose to save stays in
          your browser&apos;s local storage.
        </li>
        <li>
          <strong>Hook edits.</strong> When you drag the IN or OUT markers on a
          track or use the Tune page, those timings are saved locally in your
          browser.
        </li>
        <li>
          <strong>Song requests &amp; custom tracks.</strong> Custom audio links,
          playlists, or YouTube requests added during a session remain local to
          your device.
        </li>
      </ul>

      <h2>Streaming Providers</h2>
      <p>
        Ad-Free DJ sets stream public tracks via Audius (
        <code>api.audius.co</code>) or directly from local files selected on
        your device. When you choose the optional YouTube mode, playback uses
        YouTube&apos;s official embedded player (
        <code>youtube.com/iframe_api</code>) under Google&apos;s Privacy Policy.
      </p>

      <h2>Contact</h2>
      <p>
        Questions? Email{" "}
        <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>.
      </p>

      <p className="pt-4 text-base text-white/50">
        <Link href="/contact">Contact</Link> · <Link href="/terms">Terms</Link>{" "}
        · <Link href="/refunds">Payments and refunds</Link>
      </p>
    </LegalShell>
  );
}
