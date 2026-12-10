import React from "react";
import { PartyWizard } from "@/components/PartyWizard";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{
    set?: string;
    lang?: string;
    kind?: string;
    shaadi?: string;
  }>;
}) {
  const params = await searchParams;
  return (
    <PartyWizard
      initialSetSlug={params.set ?? null}
      initialLang={params.lang ?? null}
      initialKind={params.kind ?? null}
      initialShaadi={params.shaadi ?? null}
    />
  );
}
