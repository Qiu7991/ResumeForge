// SPDX-License-Identifier: Apache-2.0
import { splitKeywords } from "./splitKeywords";

const KEYWORD_POOL_LIMIT = 80;
const RECENT_COLLECTION_LIMIT = 10;
export const KEYWORD_PRESET_LIMIT = 20;
export const KEYWORD_PRESET_NAME_LIMIT = 32;
// Matches JobHuntTaskStartIn.keyword_list in the collection API.
export const COLLECT_KEYWORD_LIMIT = 20;

export interface RecentKeywordCollection {
  keywords: string[];
  collectedAt: number;
}

export interface KeywordPreset {
  name: string;
  keywords: string[];
}

function asRecord(raw: unknown): Record<string, unknown> | undefined {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : undefined;
}

function normalizeWords(raw: unknown): string[] {
  return Array.isArray(raw) ? splitKeywords(raw) : [];
}

export function normalizeKeywordPool(raw: unknown): string[] {
  return normalizeWords(raw).slice(0, KEYWORD_POOL_LIMIT);
}

export function keywordCollectionKey(keywords: readonly string[]): string {
  return JSON.stringify([...keywords].sort());
}

export function normalizeRecentKeywordCollections(raw: unknown): RecentKeywordCollection[] {
  if (!Array.isArray(raw)) return [];
  const rows: RecentKeywordCollection[] = [];
  for (const item of raw) {
    const record = asRecord(item);
    const collectedAt = record?.collectedAt;
    if (
      typeof collectedAt !== "number" ||
      !Number.isSafeInteger(collectedAt) ||
      collectedAt <= 0 ||
      !Number.isFinite(new Date(collectedAt).getTime())
    ) {
      continue;
    }
    const keywords = normalizeWords(record?.keywords);
    if (keywords.length && keywords.length <= COLLECT_KEYWORD_LIMIT) {
      rows.push({ keywords, collectedAt });
    }
  }
  rows.sort((a, b) => b.collectedAt - a.collectedAt);
  const seen = new Set<string>();
  const recent: RecentKeywordCollection[] = [];
  for (const row of rows) {
    const key = keywordCollectionKey(row.keywords);
    if (seen.has(key)) continue;
    seen.add(key);
    recent.push(row);
    if (recent.length === RECENT_COLLECTION_LIMIT) break;
  }
  return recent;
}

export function normalizeKeywordPresets(raw: unknown): KeywordPreset[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const presets: KeywordPreset[] = [];
  for (const item of raw) {
    const record = asRecord(item);
    const name = typeof record?.name === "string" ? record.name.trim() : "";
    if (!name || name.length > KEYWORD_PRESET_NAME_LIMIT || seen.has(name)) continue;
    const keywords = normalizeWords(record?.keywords);
    if (!keywords.length) continue;
    seen.add(name);
    presets.push({ name, keywords });
    if (presets.length === KEYWORD_PRESET_LIMIT) break;
  }
  return presets;
}
