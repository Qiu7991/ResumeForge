// SPDX-License-Identifier: Apache-2.0
/**
 * 队列的排序与参考分档位（#14B/#14H）：纯函数，不碰 React，便于单测。
 *
 * 三条约定（都来自详册 #14）：
 * 1. 参考分是**派生值**，「未分析」（`null`）永远排在最后，且档位是 `none`
 *    ——不把"没有信息"渲染成"0 分"；
 * 2. 默认把待投递和投递失败的条目放在前面，组内保持后端顺序；
 * 3. 排序是**稳定**的：同分之间保持原顺序，用户不会看到表格自己跳来跳去。
 */
import type { ApplyQueueItem } from "../../../types";
import { parseServerTime } from "../../../utils/serverTime";

/** 参考分档位：`<60` 低、`60–79` 中、`≥80` 高，没有分数是 `none`。 */
export type QueueScoreBand = "none" | "low" | "mid" | "high";

export function scoreBand(score: number | null | undefined): QueueScoreBand {
  if (score === null || score === undefined || !Number.isFinite(score)) return "none";
  if (score >= 80) return "high";
  if (score >= 60) return "mid";
  return "low";
}

export type QueueSortColumn = "score" | "createdAt";
export type QueueSortKey = "joined" | QueueSortColumn;

export function nextSortKey(current: QueueSortKey, column: QueueSortColumn): QueueSortKey {
  return current === column ? "joined" : column;
}

export function effectiveScore(item: ApplyQueueItem): number | null {
  return item.match_score ?? item.candidate_score ?? null;
}

export function needsQueueGreeting(item: ApplyQueueItem): boolean {
  return item.status === "pending" && (!item.greeting.trim() || item.greeting_confirmed !== true);
}

/**
 * Keep the source order for ties. Missing or invalid sort values go last.
 */
export function sortQueueItems(
  items: readonly ApplyQueueItem[],
  key: QueueSortKey,
): ApplyQueueItem[] {
  if (key === "joined") {
    const actionable: ApplyQueueItem[] = [];
    const finished: ApplyQueueItem[] = [];
    for (const item of items) {
      (item.status === "pending" || item.status === "failed" ? actionable : finished).push(item);
    }
    return [...actionable, ...finished];
  }
  return items
    .map((item) => {
      const value =
        key === "score" ? effectiveScore(item) : parseServerTime(item.created_at)?.getTime();
      return {
        item,
        value: value != null && Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY,
      };
    })
    .sort((left, right) => (left.value === right.value ? 0 : right.value - left.value))
    .map((entry) => entry.item);
}

/** 取一段文本的首行（招呼语在表格里只放得下一行，全文走 Tooltip）。 */
export function firstLine(text: string): string {
  const [head = ""] = text.split(String.fromCharCode(10));
  return head;
}
