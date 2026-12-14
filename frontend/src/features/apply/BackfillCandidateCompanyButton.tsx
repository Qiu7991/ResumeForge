// SPDX-License-Identifier: Apache-2.0
/** One-click full-company-name backfill for candidates waiting to be imported. */
import { App, Button, Tooltip } from "antd";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { startCandidateCompanyBackfill } from "../../api/apply";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { CandidateJob } from "../../types";
import { needsCompanyFullName } from "../../utils/companyLookup";

const MAX_TARGETS = 200;

interface Props {
  candidates: CandidateJob[];
  selectedIds: number[];
  disabled?: boolean;
}

export default function BackfillCandidateCompanyButton({
  candidates,
  selectedIds,
  disabled = false,
}: Props) {
  useLocale();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const needing = candidates.filter((row) => needsCompanyFullName(row.company, row.source_url));
  if (needing.length === 0) return null;

  const selected = new Set(selectedIds);
  const selectedNeeding = needing.filter((row) => selected.has(row.id));
  const targetIds = (selectedNeeding.length > 0 ? selectedNeeding : needing)
    .slice(0, MAX_TARGETS)
    .map((row) => row.id);

  const runBackfill = async () => {
    if (targetIds.length === 0) return;
    setSubmitting(true);
    try {
      await startCandidateCompanyBackfill(targetIds);
      message.success({
        content: (
          <span>
            {t("collectResult.backfillCompany.started", { count: targetIds.length })}
            <Button
              type="link"
              size="small"
              style={{ padding: 0 }}
              onClick={() => navigate("/apply")}
            >
              {t("collectResult.backfillCompany.action")}
            </Button>
          </span>
        ),
        duration: 6,
      });
    } catch (err) {
      message.error(err instanceof Error ? err.message : t("collectResult.backfillCompany.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Tooltip title={t("collectResult.backfillCompany.tooltip")}>
      <span>
        <Button
          size="small"
          loading={submitting}
          disabled={disabled || submitting || undefined}
          onClick={() => void runBackfill()}
        >
          {t("collectResult.backfillCompany.label", { count: targetIds.length })}
        </Button>
      </span>
    </Tooltip>
  );
}
