// SPDX-License-Identifier: Apache-2.0
export const KEYWORD_SEPARATORS = ["\u3001", ",", "\uff0c", ";", "\uff1b", "\n", "\r"];

const separatorPattern = new RegExp(`[${KEYWORD_SEPARATORS.join("")}]`);

export function hasKeywordSeparator(value: string): boolean {
  return separatorPattern.test(value);
}

export function splitKeywords(values: readonly unknown[], { ignoreCase = false } = {}): string[] {
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    for (const segment of value.split(separatorPattern)) {
      const word = segment.trim();
      const key = ignoreCase ? word.toLowerCase() : word;
      if (!word || seen.has(key)) continue;
      seen.add(key);
      keywords.push(word);
    }
  }
  return keywords;
}
