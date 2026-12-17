// SPDX-License-Identifier: Apache-2.0
import { Button, InputNumber, Space } from "antd";
import { t } from "../../../i18n";
import { useLocale } from "../../../i18n/i18nContext";

const PRESETS = [0, 50, 60, 70, 80];

interface Props {
  threshold: number;
  onChange?: (next: number) => void;
}

export default function ScoreThresholdBar({ threshold, onChange }: Props) {
  useLocale();
  const label = t("aiJobs.hunt.threshold");

  return (
    <div className="collect-result-score-filter" role="group" aria-label={label}>
      <span className="collect-result-filter-label">{label}</span>
      <Space size={4} wrap>
        {PRESETS.map((preset) => (
          <Button
            key={preset}
            size="small"
            autoInsertSpace={false}
            type={threshold === preset ? "primary" : "default"}
            aria-pressed={threshold === preset}
            disabled={!onChange || undefined}
            onClick={() => onChange?.(preset)}
          >
            {preset === 0 ? t("aiJobs.hunt.thresholdAny") : preset}
          </Button>
        ))}
      </Space>
      <InputNumber
        aria-label={label}
        size="small"
        min={0}
        max={100}
        step={5}
        value={threshold}
        disabled={!onChange || undefined}
        onChange={(value) => {
          if (value !== null) onChange?.(Math.min(100, Math.max(0, value)));
        }}
      />
    </div>
  );
}
