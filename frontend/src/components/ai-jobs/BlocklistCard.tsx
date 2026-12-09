// SPDX-License-Identifier: Apache-2.0
/**
 * Blocklist editor: companies and keywords skipped during collection.
 *
 * Why a separate component: the blocklist is a long-lived preference, not part of the
 * one-off collect form. Keeping it in a card makes it obvious where to change it, and
 * lets the collect flow stay focused on "search -> preview -> import".
 *
 * Matching rule lives on the backend (`is_blocked`): case-insensitive substring against
 * company name or job title. This component only edits the lists.
 */
import { Alert, Button, Card, Flex, Input, Tag, Typography } from "antd";
import { useEffect, useState } from "react";

import { getBlocklist, saveBlocklist } from "../../api/jobHunt";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { JobHuntBlocklist } from "../../types/jobHunt";
import { hasKeywordSeparator, splitKeywords } from "./splitKeywords";

const { Text } = Typography;
const EMPTY_LISTS: JobHuntBlocklist = { companies: [], keywords: [] };
const EMPTY_DRAFTS = { companies: "", keywords: "" };
const IGNORE_CASE = { ignoreCase: true };
const BLOCKLIST_FIELDS = [
  { key: "companies", labelKey: "aiJobs.native.blocklistCompanies" },
  { key: "keywords", labelKey: "aiJobs.native.blocklistKeywords" },
] as const;

function addEntries(current: string[], values: string[]): string[] {
  // Keep legacy merged entries intact until the user explicitly splits them.
  const seen = new Set(current.map((value) => value.trim().toLowerCase()));
  return [
    ...current,
    ...splitKeywords(values, IGNORE_CASE).filter((value) => !seen.has(value.toLowerCase())),
  ];
}

function BlocklistField({
  label,
  entries,
  draft,
  disabled,
  onChange,
  onAdd,
  onRemove,
}: {
  label: string;
  entries: string[];
  draft: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onAdd: (values: string[]) => void;
  onRemove: (entry: string) => void;
}) {
  return (
    <Flex vertical gap={6}>
      <Text strong>{label}</Text>
      <Input
        aria-label={label}
        placeholder={label}
        value={draft}
        disabled={disabled || undefined}
        onChange={(event) => onChange(event.target.value)}
        onPressEnter={(event) => {
          if (!event.nativeEvent.isComposing) onAdd([draft]);
        }}
        onPaste={(event) => {
          const batch = event.clipboardData.getData("text/plain");
          if (!hasKeywordSeparator(batch)) return;
          event.preventDefault();
          const { value, selectionStart, selectionEnd } = event.currentTarget;
          const remaining =
            value.slice(0, selectionStart ?? value.length) +
            value.slice(selectionEnd ?? value.length);
          onAdd([remaining, batch]);
        }}
      />
      {entries.length > 0 && (
        <Flex wrap gap={4}>
          {entries.map((entry) => (
            <Tag key={entry} closable={disabled ? undefined : true} onClose={() => onRemove(entry)}>
              {entry}
            </Tag>
          ))}
        </Flex>
      )}
    </Flex>
  );
}

export default function BlocklistCard() {
  useLocale();
  const [lists, setLists] = useState(EMPTY_LISTS);
  const [drafts, setDrafts] = useState(EMPTY_DRAFTS);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [splitPending, setSplitPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getBlocklist()
      .then((config) => {
        if (active) setLists(config);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const hasMergedEntries = [...lists.companies, ...lists.keywords].some(hasKeywordSeparator);
  const disabled = loading || loadFailed || saving;
  const splitMerged = () => {
    setLists({
      companies: splitKeywords(lists.companies, IGNORE_CASE),
      keywords: splitKeywords(lists.keywords, IGNORE_CASE),
    });
    setSplitPending(true);
    setSaved(false);
  };

  const save = async () => {
    const next = {
      companies: addEntries(lists.companies, [drafts.companies]),
      keywords: addEntries(lists.keywords, [drafts.keywords]),
    };
    setLists(next);
    setDrafts(EMPTY_DRAFTS);
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await saveBlocklist(next);
      setSaved(true);
      setSplitPending(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const renderField = (key: keyof JobHuntBlocklist, label: string) => (
    <BlocklistField
      key={key}
      label={label}
      entries={lists[key]}
      draft={drafts[key]}
      disabled={disabled}
      onChange={(value) => {
        setDrafts((current) => ({ ...current, [key]: value }));
        setSaved(false);
      }}
      onAdd={(values) => {
        setLists((current) => ({ ...current, [key]: addEntries(current[key], values) }));
        setDrafts((current) => ({ ...current, [key]: "" }));
        setSaved(false);
      }}
      onRemove={(entry) => {
        setLists((current) => ({
          ...current,
          [key]: current[key].filter((item) => item !== entry),
        }));
        setSaved(false);
      }}
    />
  );

  return (
    <Card
      size="small"
      title={t("aiJobs.native.blocklistTitle")}
      extra={
        <Button
          size="small"
          type="primary"
          aria-label={t("aiJobs.native.blocklistSave")}
          loading={saving}
          disabled={disabled || undefined}
          onClick={() => void save()}
        >
          {t("aiJobs.native.blocklistSave")}
        </Button>
      }
    >
      <Flex vertical gap={10}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {t("aiJobs.native.blocklistHint")}
        </Text>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {t("aiJobs.native.blocklistMatchHint")}
        </Text>
        {loadFailed && (
          <Alert
            type="error"
            showIcon
            title={t("aiJobs.native.blocklistLoadFailed")}
            action={
              <Button
                size="small"
                onClick={() => {
                  setLoadFailed(false);
                  setLoading(true);
                  setLoadAttempt((attempt) => attempt + 1);
                }}
              >
                {t("aiJobs.native.blocklistRetry")}
              </Button>
            }
          />
        )}
        {error && <Alert type="error" showIcon title={error} />}
        {saved && <Alert type="success" showIcon title={t("aiJobs.native.blocklistSaved")} />}
        {hasMergedEntries && (
          <Alert
            type="warning"
            showIcon
            title={t("aiJobs.native.blocklistMerged")}
            description={t("aiJobs.native.blocklistMergedHint")}
            action={
              <Button size="small" onClick={splitMerged} disabled={disabled || undefined}>
                {t("aiJobs.native.blocklistSplit")}
              </Button>
            }
          />
        )}
        {splitPending && (
          <Alert type="info" showIcon title={t("aiJobs.native.blocklistSplitPending")} />
        )}
        {BLOCKLIST_FIELDS.map(({ key, labelKey }) => renderField(key, t(labelKey)))}
      </Flex>
    </Card>
  );
}
