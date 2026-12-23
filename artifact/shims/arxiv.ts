import { reportBlocked } from "../blocked";
import type { LiteratureResult } from "@/services/citations";

// In der App laufen diese beiden Abfragen über den eigenen Server, den es im Artifact nicht gibt.
export async function searchArxiv(_: { data: { query: string } }): Promise<LiteratureResult[]> {
  throw reportBlocked("arXiv-Suche");
}
export async function lookupArxiv(_: { data: { id: string } }): Promise<LiteratureResult | null> {
  throw reportBlocked("arXiv-Suche");
}
