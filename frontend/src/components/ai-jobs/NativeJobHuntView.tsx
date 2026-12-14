// SPDX-License-Identifier: Apache-2.0
import { Alert, Button, Card, Segmented, Space, Typography } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";

import { startBrowser } from "../../api/apply";
import CollectResultPanel from "../../features/apply/CollectResultPanel";
import { useCandidates } from "../../hooks/useCandidates";
import { useCollectTask } from "../../hooks/useCollectTask";
import { usePersistentNumber } from "../../hooks/usePersistentNumber";
import { usePersistentValue } from "../../hooks/usePersistentValue";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import type { CollectSource } from "../../types";
import type { JobHuntStatus } from "../../types/jobHunt";
import BlocklistCard from "./BlocklistCard";
import { findCatalogCity, NATIONWIDE_CITY_CODE, useCityCatalog } from "./cityCatalogCache";
import CollectProgressPanel from "./CollectProgressPanel";
import HuntFilterForm, { DEFAULT_FILTERS, DEFAULT_KEYWORDS } from "./HuntFilterForm";
import HuntSourceRow from "./HuntSourceRow";
import InterestCollectPanel from "./InterestCollectPanel";
import KeywordHistoryPopover from "./KeywordHistoryPopover";
import {
  HUNT_STORAGE_KEYS,
  normalizeBoolean,
  normalizeCity,
  normalizeFilters,
  normalizeKeywords,
  normalizeMaxPages,
  normalizeSalary,
  normalizeSiteKey,
} from "./huntFilterStorage";
import {
  COLLECT_KEYWORD_LIMIT,
  keywordCollectionKey,
  normalizeKeywordPool,
  normalizeKeywordPresets,
  normalizeRecentKeywordCollections,
} from "./keywordHistory";
import { splitKeywords } from "./splitKeywords";
import { useInterestCollectTask } from "./useInterestCollectTask";

const { Text } = Typography;

interface Props {
  status: JobHuntStatus;
}

export default function NativeJobHuntView({ status }: Props) {
  useLocale();
  const collectTask = useCollectTask();
  const { task, error, starting } = collectTask.state;
  const collecting = task?.status === "running" || task?.status === "paused";
  const restoreCollectTask = collectTask.restore;

  const [siteKey, setSiteKey] = usePersistentValue(
    HUNT_STORAGE_KEYS.siteKey,
    status.platforms[0]?.key ?? "boss",
    (raw) => normalizeSiteKey(raw, status.platforms[0]?.key ?? "boss"),
  );
  const [keywords, setKeywords] = usePersistentValue<string[]>(
    HUNT_STORAGE_KEYS.keywords,
    DEFAULT_KEYWORDS,
    normalizeKeywords,
  );
  const [keywordPool, setKeywordPool] = usePersistentValue(
    HUNT_STORAGE_KEYS.keywordPool,
    [],
    normalizeKeywordPool,
  );
  const [recentKeywordCollections, setRecentKeywordCollections] = usePersistentValue(
    HUNT_STORAGE_KEYS.recentKeywordCollections,
    [],
    normalizeRecentKeywordCollections,
  );
  const [keywordPresets, setKeywordPresets] = usePersistentValue(
    HUNT_STORAGE_KEYS.keywordPresets,
    [],
    normalizeKeywordPresets,
  );
  const [filters, setFilters] = usePersistentValue<Record<string, string[]>>(
    HUNT_STORAGE_KEYS.filters,
    DEFAULT_FILTERS,
    normalizeFilters,
  );
  const [newestFirst, setNewestFirst] = usePersistentValue(
    HUNT_STORAGE_KEYS.newestFirst,
    true,
    (raw) => normalizeBoolean(raw, true),
  );
  const [salary, setSalary] = usePersistentValue(
    HUNT_STORAGE_KEYS.salary,
    { min: 0, max: 0 },
    normalizeSalary,
  );
  const [city, setCity] = usePersistentValue(
    HUNT_STORAGE_KEYS.city,
    t("aiJobs.native.defaultCity"),
    (raw) => normalizeCity(raw, t("aiJobs.native.defaultCity")),
  );
  const cities = useCityCatalog();
  const selectedCity = findCatalogCity(cities, city);
  const nationwide = selectedCity?.code === NATIONWIDE_CITY_CODE;
  const [maxPages, setMaxPages] = usePersistentValue(
    HUNT_STORAGE_KEYS.maxPages,
    1,
    normalizeMaxPages,
  );
  const [autoScore, setAutoScore] = usePersistentValue(HUNT_STORAGE_KEYS.autoScore, true, (raw) =>
    normalizeBoolean(raw, true),
  );
  const [threshold, setThreshold] = usePersistentNumber("aiJobs.scoreThreshold", 70);
  const [collapsed, setCollapsed] = usePersistentValue("aiJobs.filtersCollapsed", false, (raw) =>
    normalizeBoolean(raw, false),
  );
  const [blocklistOpen, setBlocklistOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const refreshResults = useCallback(() => setRefreshTick((tick) => tick + 1), []);
  const [mode, setMode] = useState<CollectSource | null>(null);
  const interestMode = mode === "interest";
  const interestCollection = useInterestCollectTask(mode !== null, refreshResults);
  const interestTask = interestCollection.notFound ? null : interestCollection.task;
  const pendingDisabled = collecting || interestCollection.active;
  const runKey = interestMode ? (interestTask?.id ?? null) : (task?.task_id ?? null);
  const runStatus = interestMode ? interestTask?.status : task?.status;
  const completedRunKey = runStatus === "completed" || runStatus === "stopped" ? runKey : null;
  const { scoreTask, watchScoreTask } = useCandidates(undefined, {
    fetchList: false,
    onScoreFinished: refreshResults,
  });
  const scoreRunning = Boolean(scoreTask?.running);

  useEffect(() => {
    void restoreCollectTask();
  }, [restoreCollectTask]);

  const taskId = task?.task_id;
  const autoScoreStarted = task?.score_started;
  useEffect(() => {
    if (autoScoreStarted) watchScoreTask();
  }, [taskId, autoScoreStarted, watchScoreTask]);

  const candidateCount = task?.candidate_count ?? 0;
  const finished = task?.finished ?? false;
  const previous = useRef<{ id?: string; count: number; finished: boolean }>({
    count: 0,
    finished: false,
  });
  useEffect(() => {
    const prior = previous.current;
    const sameTask = prior.id === taskId;
    previous.current = { id: taskId, count: candidateCount, finished };
    if (
      taskId &&
      (candidateCount > (sameTask ? prior.count : 0) || (finished && !(sameTask && prior.finished)))
    ) {
      refreshResults();
    }
  }, [taskId, candidateCount, finished, refreshResults]);

  const [startingBrowser, setStartingBrowser] = useState(false);
  const updateKeywordPool = (words: string[]) => {
    if (words.length) setKeywordPool(normalizeKeywordPool([...words, ...keywordPool]));
  };
  const changeKeywords = (next: string[]) => {
    const cleaned = splitKeywords(next);
    const selected = new Set(keywords);
    setKeywords(cleaned);
    updateKeywordPool(cleaned.filter((word) => !selected.has(word)));
  };
  const tooManyKeywords = keywords.length > COLLECT_KEYWORD_LIMIT;
  const searchBlocked = tooManyKeywords || interestCollection.active;
  const onCollect = async (prepare?: () => Promise<unknown>) => {
    if (searchBlocked) return;
    updateKeywordPool(keywords);
    if (keywords.length) {
      setRecentKeywordCollections(
        normalizeRecentKeywordCollections([
          { keywords, collectedAt: Date.now() },
          ...recentKeywordCollections,
        ]),
      );
    }
    if (prepare) await prepare();
    await collectTask.start({
      site_key: siteKey,
      keywords: keywords.length === 1 ? keywords[0] : "",
      keyword_list: keywords,
      filters,
      sort: newestFirst ? "newest" : "default",
      salary_min_k: salary.min,
      salary_max_k: salary.max,
      city:
        siteKey === "boss"
          ? (selectedCity?.code ?? city)
          : nationwide
            ? ""
            : (selectedCity?.name ?? city),
      max_pages: maxPages,
      persist: true,
      auto_score: autoScore,
    });
  };
  const onStartBrowser = async () => {
    setStartingBrowser(true);
    try {
      await onCollect(() => startBrowser(true));
    } catch {
      // The collection error remains available for another retry.
    } finally {
      setStartingBrowser(false);
    }
  };

  const actions = collecting ? (
    <Space wrap size={8}>
      {task?.status === "paused" ? (
        <Button
          aria-label={t("aiJobs.pipeline.resume")}
          onClick={() => void collectTask.control("resume")}
        >
          {t("aiJobs.pipeline.resume")}
        </Button>
      ) : (
        <Button
          aria-label={t("aiJobs.pipeline.pause")}
          onClick={() => void collectTask.control("pause")}
        >
          {t("aiJobs.pipeline.pause")}
        </Button>
      )}
      <Button
        danger
        aria-label={t("aiJobs.pipeline.stop")}
        onClick={() => void collectTask.control("stop")}
      >
        {t("aiJobs.pipeline.stop")}
      </Button>
    </Space>
  ) : (
    <Button
      type="primary"
      loading={starting}
      disabled={searchBlocked || undefined}
      onClick={() => void onCollect()}
    >
      {t("aiJobs.native.collect")}
    </Button>
  );
  const platform = status.platforms.find((item) => item.key === siteKey)?.name ?? siteKey;
  const summary = [
    platform,
    nationwide ? t("aiJobs.hunt.cityNationwide") : (selectedCity?.name ?? city),
    t("aiJobs.hunt.summaryKeywords", { count: keywords.length }),
    salary.min || salary.max
      ? t("aiJobs.hunt.summarySalary", {
          min: salary.min || t("aiJobs.hunt.filterAny"),
          max: salary.max || t("aiJobs.hunt.filterAny"),
        })
      : "",
    t("aiJobs.native.pages", { n: maxPages }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Segmented<CollectSource>
        aria-label={t("applyCollect.field.source")}
        style={{ alignSelf: "flex-start" }}
        value={mode ?? "search"}
        onChange={setMode}
        disabled={starting || startingBrowser || interestCollection.starting || undefined}
        options={[
          { label: t("applyCollect.source.search"), value: "search" },
          { label: t("applyCollect.source.interestSync"), value: "interest" },
        ]}
      />
      {interestMode && (
        <InterestCollectPanel
          collection={interestCollection}
          disabled={collecting}
          pendingRefreshKey={refreshTick}
          onPendingChanged={refreshResults}
        />
      )}
      {!interestMode && error && (
        <Alert
          type="error"
          showIcon
          title={t("aiJobs.native.collectFailed")}
          description={error}
          action={
            <Button
              size="small"
              onClick={() => void onStartBrowser()}
              loading={startingBrowser}
              disabled={searchBlocked || undefined}
            >
              {t("aiJobs.native.startBrowser")}
            </Button>
          }
        />
      )}
      <Card
        size="small"
        style={interestMode ? { display: "none" } : undefined}
        title={t("aiJobs.hunt.filtersTitle")}
        extra={
          <Button
            size="small"
            aria-expanded={!collapsed}
            aria-controls="hunt-collection-filters"
            onClick={() => setCollapsed(!collapsed)}
          >
            {t(collapsed ? "aiJobs.hunt.expandFilters" : "aiJobs.hunt.collapseFilters")}
          </Button>
        }
      >
        {tooManyKeywords && (
          <Alert
            type="warning"
            showIcon
            title={t("aiJobs.hunt.keywordLimit", { limit: COLLECT_KEYWORD_LIMIT })}
          />
        )}
        {collapsed && (
          <div className="hunt-collapsed-summary">
            <Text type="secondary">{summary}</Text>
            {actions}
          </div>
        )}
        <div id="hunt-collection-filters" hidden={collapsed}>
          {!collapsed && (
            <>
              <div className="hunt-section">
                <HuntFilterForm
                  keywords={keywords}
                  onKeywordsChange={changeKeywords}
                  keywordPool={keywordPool}
                  keywordHistory={
                    <KeywordHistoryPopover
                      keywords={keywords}
                      recent={recentKeywordCollections}
                      presets={keywordPresets}
                      onApply={(words, append) =>
                        changeKeywords(append ? [...keywords, ...words] : words)
                      }
                      onSavePreset={(name) =>
                        setKeywordPresets(
                          normalizeKeywordPresets([{ name, keywords }, ...keywordPresets]),
                        )
                      }
                      onDeletePreset={(name) =>
                        setKeywordPresets(keywordPresets.filter((preset) => preset.name !== name))
                      }
                      onDeleteRecent={(key) =>
                        setRecentKeywordCollections(
                          recentKeywordCollections.filter(
                            (collection) => keywordCollectionKey(collection.keywords) !== key,
                          ),
                        )
                      }
                    />
                  }
                  filters={filters}
                  onFiltersChange={setFilters}
                  newestFirst={newestFirst}
                  onNewestFirstChange={setNewestFirst}
                  salaryMinK={salary.min}
                  salaryMaxK={salary.max}
                  onSalaryRangeChange={(min, max) => setSalary({ min, max })}
                  unapplied={task?.unapplied_filters ?? []}
                />
                <div>
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0 }}
                    aria-expanded={blocklistOpen}
                    onClick={() => setBlocklistOpen((open) => !open)}
                  >
                    {blocklistOpen ? "− " : "+ "}
                    {t("aiJobs.hunt.blocklistToggle")}
                  </Button>
                  {blocklistOpen && <BlocklistCard />}
                </div>
              </div>
              <HuntSourceRow
                status={status}
                siteKey={siteKey}
                onSiteKeyChange={setSiteKey}
                city={city}
                cities={cities}
                onCityChange={setCity}
                maxPages={maxPages}
                onMaxPagesChange={setMaxPages}
                autoScore={autoScore}
                onAutoScoreChange={setAutoScore}
                keywords={keywords.length}
                actions={actions}
              />
            </>
          )}
        </div>
        {(task || scoreRunning) && (
          <CollectProgressPanel
            task={task}
            scoreTask={scoreTask}
            collecting={collecting}
            onStartBrowser={() => void onStartBrowser()}
            startingBrowser={startingBrowser}
            disabled={pendingDisabled}
            pendingRefreshKey={refreshTick}
            onPendingChanged={refreshResults}
          />
        )}
      </Card>
      <Card
        size="small"
        title={t("aiJobs.hunt.resultTitle")}
        extra={
          <Button size="small" aria-label={t("aiJobs.native.refresh")} onClick={refreshResults}>
            {t("aiJobs.native.refresh")}
          </Button>
        }
      >
        <CollectResultPanel
          taskId={interestMode ? (interestTask?.id ?? null) : null}
          runKey={runKey}
          completedRunKey={completedRunKey}
          duplicateItems={
            interestMode ? interestTask?.config.duplicate_items : task?.duplicate_items
          }
          scope={interestMode ? "interest" : "search"}
          disabled={pendingDisabled}
          currentRunIds={interestMode ? undefined : (task?.candidate_ids ?? [])}
          scoreThreshold={threshold}
          onScoreThresholdChange={setThreshold}
          showDirectQueue={false}
          showFolderImport
          hideQueueColumn
          hideTitle
          scoreRunning={scoreRunning}
          onScoreStarted={watchScoreTask}
          refreshKey={refreshTick}
          onPendingChanged={refreshResults}
        />
      </Card>
    </div>
  );
}
