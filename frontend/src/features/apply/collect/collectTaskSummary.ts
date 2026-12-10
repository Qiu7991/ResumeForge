// SPDX-License-Identifier: Apache-2.0
/**
 * 采集批次的 task.config 账目纯函数：把后端写进 `task.config` 的筛选账目解析为界面文案。
 *
 * 这些函数不碰网络、不碰状态——「后端记的账」与「界面怎么摆出来」之间的唯一转换层。
 */
import type { ApplyTask, ApplyTaskDetail } from "../../../types";

export function isInterestCollectTask(task: ApplyTask | null | undefined): boolean {
  const config = task?.config;
  return (
    task?.kind === "collect" &&
    config?.source === "interest" &&
    ![config.backfill_job_ids, config.backfill_candidate_ids].some(
      (ids) => Array.isArray(ids) && ids.length > 0,
    )
  );
}

export function interestCollectionOutcome(task: ApplyTask) {
  const readCount = (key: string) => {
    const count = task.config?.[key];
    return typeof count === "number" ? count : 0;
  };
  return {
    interestInvalid: readCount("interest_invalid"),
    interestPreviouslyCollected: readCount("interest_previously_collected"),
    interestScanned: readCount("interest_scanned"),
    skippedTrashed: readCount("skipped_trashed"),
  };
}

export function interestCollectionCompletion(task: ApplyTask) {
  const outcome = interestCollectionOutcome(task);
  const items = Array.isArray(task.config.duplicate_items) ? task.config.duplicate_items : [];
  const pending = items.filter(({ reason }) => reason === "existing_candidate").length;
  const existing = items.filter(({ reason }) => reason === "existing_job").length;
  const incompleteBreakdown =
    typeof task.config.interest_previously_collected === "number"
      ? outcome.interestPreviouslyCollected > pending + existing
      : task.config.duplicate_items_truncated ||
        (task.config.duplicate_items_total ?? 0) > items.length;
  const hasScannedCount = typeof task.config.interest_scanned === "number";
  return {
    ...outcome,
    scanned: hasScannedCount ? outcome.interestScanned : task.processed + task.skipped,
    hasScannedCount,
    pending,
    existing,
    incompleteBreakdown,
    detailMissing: Number(task.config.detail_missing) || 0,
    blocked: Number(task.config.blocked) || 0,
  };
}

export function unmappedConditions(task: ApplyTaskDetail | null): string[] {
  const raw = task?.config?.unmapped_conditions;
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is string => typeof value === "string" && value.length > 0);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];
}

export interface SiteFilterSummary {
  /** 这次真正生效的站点筛选条件（形如「学历要求：本科」）。 */
  applied: string[];
  /** 选了、但没能生效的——**必须说出来**，否则用户以为筛过了。 */
  unapplied: string[];
}

/**
 * 站点侧筛选的账目。
 *
 * 后端把「哪几条生效 / 哪几条没生效」写进了 `task.config`，这里只是把它摆到用户眼前。
 * **不显示就等于没记账**：用户选了「公司规模：1000人以上」却拿到各种规模的岗位时，
 * 这句话是唯一的解释来源。
 */
export function siteFilterSummary(task: ApplyTaskDetail | null): SiteFilterSummary | null {
  const config = task?.config;
  if (!config) return null;
  const applied = stringList(config.site_filter_applied);
  const unapplied = stringList(config.site_filter_unapplied);
  if (applied.length === 0 && unapplied.length === 0) return null;
  return { applied, unapplied };
}
