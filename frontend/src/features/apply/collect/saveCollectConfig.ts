// SPDX-License-Identifier: Apache-2.0
import { getCollectConfig, updateCollectConfig } from "../../../api/apply";
import type { CollectConfig } from "../../../types";

export async function saveCollectConfig(
  changes: Pick<CollectConfig, "source"> & Partial<CollectConfig>,
) {
  const { defaults, ...current } = await getCollectConfig();
  // Search keeps the favorites limits but resets the retired search fields to their defaults.
  const base =
    changes.source === "search"
      ? {
          ...defaults,
          interest_scan_limit: current.interest_scan_limit,
          interest_max_pages: current.interest_max_pages,
        }
      : current;
  await updateCollectConfig({ ...base, ...changes });
}
