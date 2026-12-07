// SPDX-License-Identifier: Apache-2.0
import { Alert, Button, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import { t, type MessageKey } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";
import type { CandidateJobImportResult } from "../../../types";

export interface ImportReview {
  count: number;
  ids: number[];
}

const OUTCOME_LABEL_KEYS: Record<string, MessageKey> = {
  duplicate: "collectResult.outcome.duplicate",
  trashed: "collectResult.outcome.trashed",
  invalid: "collectResult.outcome.invalid",
  missing: "collectResult.outcome.missing",
};

export default function CollectImportFeedback({
  review,
  result,
  onCloseReview,
  onCloseProblems,
}: {
  review: ImportReview | null;
  result: CandidateJobImportResult | null;
  onCloseReview: () => void;
  onCloseProblems: () => void;
}) {
  useLocale();
  const navigate = useNavigate();
  const problems = (result?.results ?? []).filter((item) => item.outcome !== "imported");
  return (
    <>
      {review && (
        <Alert
          type="success"
          showIcon
          closable
          onClose={onCloseReview}
          title={t("collectResult.review.title", { count: review.count })}
          description={t("collectResult.review.hint")}
          action={
            <Button
              size="small"
              onClick={() =>
                navigate(
                  review.count === 1 && review.ids.length === 1
                    ? `/jobs?job_id=${review.ids[0]}`
                    : "/jobs",
                )
              }
            >
              {t("collectResult.review.open")}
            </Button>
          }
        />
      )}
      {problems.length > 0 && (
        <Alert
          type="warning"
          showIcon
          closable
          onClose={onCloseProblems}
          title={t("collectResult.problem.title", { count: problems.length })}
          description={
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {problems.map((item) => {
                const labelKey = OUTCOME_LABEL_KEYS[item.outcome];
                return (
                  <li key={item.candidate_id}>
                    <Typography.Text strong>
                      {item.title || `#${item.candidate_id}`}
                    </Typography.Text>
                    {" — "}
                    {labelKey ? t(labelKey) : item.outcome}
                  </li>
                );
              })}
            </ul>
          }
        />
      )}
    </>
  );
}
