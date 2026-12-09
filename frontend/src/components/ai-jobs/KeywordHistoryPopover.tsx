// SPDX-License-Identifier: Apache-2.0
import { Button, Flex, Input, Popover, Typography } from "antd";
import type { InputRef } from "antd";
import { useRef, useState } from "react";

import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import {
  KEYWORD_PRESET_LIMIT,
  KEYWORD_PRESET_NAME_LIMIT,
  keywordCollectionKey,
  type KeywordPreset,
  type RecentKeywordCollection,
} from "./keywordHistory";

const { Text } = Typography;

interface Props {
  keywords: string[];
  recent: RecentKeywordCollection[];
  presets: KeywordPreset[];
  onApply: (words: string[], append: boolean) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (name: string) => void;
  onDeleteRecent: (key: string) => void;
}

function KeywordHistoryRow({
  words,
  name,
  time,
  onApply,
  onDelete,
}: {
  words: string[];
  name?: string;
  time?: { formatted: string; iso: string };
  onApply: (words: string[], append: boolean) => void;
  onDelete: () => void;
}) {
  useLocale();
  const preview = words.slice(0, 3).join(" · ");
  return (
    <li className="hunt-history-row">
      {name && <Text strong>{name}</Text>}
      <Text className="hunt-history-preview" title={preview}>
        {preview}
      </Text>
      <Flex gap={8} wrap>
        <Text type="secondary">{t("aiJobs.hunt.history.count", { count: words.length })}</Text>
        {time && (
          <Text type="secondary">
            <time dateTime={time.iso}>{time.formatted}</time>
          </Text>
        )}
      </Flex>
      <Flex gap={4} wrap>
        <Button size="small" type="text" onClick={() => onApply(words, false)}>
          {t("aiJobs.hunt.history.replace")}
        </Button>
        <Button size="small" type="text" onClick={() => onApply(words, true)}>
          {t("aiJobs.hunt.history.append")}
        </Button>
        <Button size="small" type="text" danger onClick={onDelete}>
          {t("aiJobs.hunt.history.delete")}
        </Button>
      </Flex>
    </li>
  );
}

export default function KeywordHistoryPopover({
  keywords,
  recent,
  presets,
  onApply,
  onSavePreset,
  onDeletePreset,
  onDeleteRecent,
}: Props) {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const inputRef = useRef<InputRef>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const name = nameInput.trim();
  const existing = presets.some((preset) => preset.name === name);
  const atCapacity = presets.length >= KEYWORD_PRESET_LIMIT && !existing;
  const cannotSave = !name || !keywords.length || atCapacity;
  const savePreset = () => {
    if (cannotSave) return;
    onSavePreset(name);
    setNameInput("");
  };
  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const apply = (words: string[], append: boolean) => {
    onApply(words, append);
    close();
  };
  const historyLabel = t("aiJobs.hunt.history.trigger");
  const presetsLabel = t("aiJobs.hunt.history.presets");
  const recentLabel = t("aiJobs.hunt.history.recent");
  const nameLabel = t("aiJobs.hunt.history.name");
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });

  return (
    <Popover
      trigger="click"
      placement="bottom"
      open={open}
      onOpenChange={setOpen}
      afterOpenChange={(visible) => {
        if (visible) inputRef.current?.focus();
      }}
      content={
        <div
          className="hunt-history-popover"
          role="dialog"
          aria-label={historyLabel}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.stopPropagation();
            close();
          }}
        >
          <section aria-label={presetsLabel}>
            <Text strong>{presetsLabel}</Text>
            <Flex gap={6} wrap className="hunt-history-save">
              <Input
                ref={inputRef}
                size="small"
                aria-label={nameLabel}
                placeholder={nameLabel}
                maxLength={KEYWORD_PRESET_NAME_LIMIT}
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                onPressEnter={(event) => {
                  if (!event.nativeEvent.isComposing) savePreset();
                }}
              />
              <Button size="small" onClick={savePreset} disabled={cannotSave || undefined}>
                {t(existing ? "aiJobs.hunt.history.update" : "aiJobs.hunt.history.save")}
              </Button>
            </Flex>
            {atCapacity && (
              <Text type="secondary">
                {t("aiJobs.hunt.history.presetLimit", { count: KEYWORD_PRESET_LIMIT })}
              </Text>
            )}
            {presets.length > 0 ? (
              <ul className="hunt-history-list">
                {presets.map((preset) => (
                  <KeywordHistoryRow
                    key={preset.name}
                    name={preset.name}
                    words={preset.keywords}
                    onApply={apply}
                    onDelete={() => onDeletePreset(preset.name)}
                  />
                ))}
              </ul>
            ) : (
              <Text type="secondary">{t("aiJobs.hunt.history.noPresets")}</Text>
            )}
          </section>
          <section aria-label={recentLabel}>
            <Text strong>{recentLabel}</Text>
            {recent.length > 0 ? (
              <ul className="hunt-history-list">
                {recent.map(({ keywords: words, collectedAt }) => {
                  const key = keywordCollectionKey(words);
                  const time = {
                    formatted: dateFormat.format(collectedAt),
                    iso: new Date(collectedAt).toISOString(),
                  };
                  return (
                    <KeywordHistoryRow
                      key={key}
                      words={words}
                      time={time}
                      onApply={apply}
                      onDelete={() => onDeleteRecent(key)}
                    />
                  );
                })}
              </ul>
            ) : (
              <div>
                <Text type="secondary">{t("aiJobs.hunt.history.noRecent")}</Text>
              </div>
            )}
          </section>
        </div>
      }
    >
      <Button ref={triggerRef} size="small" aria-haspopup="dialog" aria-expanded={open}>
        {historyLabel}
      </Button>
    </Popover>
  );
}
