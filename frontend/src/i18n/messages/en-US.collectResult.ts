// SPDX-License-Identifier: Apache-2.0
/**
 * Results of one collection (Apply page · automatic collection): table, import actions,
 * per-item feedback and the bulk-enqueue path.
 *
 * `outcome` values stay untranslated protocol values in the component; only their display
 * copy lives here. The two `success` strings end with a comma on purpose — a jump button
 * follows them and i18n has no rich-text interpolation.
 */
const collectResult = {
  "collectResult.signal.direct": "Direct hiring",
  "collectResult.signal.warning": "Potential stale listing",
  "collectResult.signal.hr": "Recruiter",
  "collectResult.signal.only": "Direct hiring only ({count})",
  "collectResult.signal.hide": "Hide potentially stale listings ({count})",
  "collectResult.signal.poster": "Posted by {name} · {title} · Activity {active}",
  "collectResult.signal.history": "First seen {date} · {days} days · {count} sightings",
  "collectResult.filter.keyword": "Search jobs, companies, or cities",
  "collectResult.emptySearch": "No jobs match your search",
  "collectResult.column.actions": "Actions",
  "collectResult.action.inspect": "Details",
  "collectResult.action.discard": "Discard",
  "collectResult.action.deleteSelected": "Discard selected",
  "collectResult.action.confirmDelete": "Discard {count} jobs?",
  "collectResult.action.deleteHint": "You can restore these jobs from Trash.",
  "collectResult.action.deleted": "Discarded {count} candidate jobs",
  "collectResult.action.deleteFailed": "Could not discard jobs. Try again.",
  "collectResult.action.batchLimit":
    "You can process up to {limit} jobs at once. Select fewer jobs.",
  "collectResult.action.selectPriorities": "Select all qualifying ({count})",
  "collectResult.action.scoreSelected": "Score selected ({count})",
  "collectResult.action.scoreUnscored": "Score unscored jobs ({count})",
  "collectResult.action.scoreFailed": "Could not start scoring. Try again.",
  "collectResult.inspect.title": "Job details",
  "collectResult.inspect.import": "Import to Job Pool",
  "collectResult.inspect.score": "Score now",
  "collectResult.inspect.discard": "Discard to Trash",
  "collectResult.inspect.jd": "Full job description",
  "collectResult.inspect.jdEmpty": "No job details were collected",
  "collectResult.inspect.description": "Job description",
  "collectResult.inspect.requirements": "Requirements",
  "collectResult.inspect.additional": "Additional information",
  "collectResult.inspect.raw": "Original text",
  "collectResult.review.title": "Imported {count} jobs to Job Pool",
  "collectResult.review.hint":
    "Review the job and company in Job Pool before adding it to your application queue.",
  "collectResult.review.open": "Review in Job Pool",
  "collectResult.imported.openJob": "Open in Job Pool",
  "collectResult.title": "Collected jobs",
  "collectResult.hint":
    "Every collected job not yet imported to your Job Pool, across all runs. Only selected jobs are imported; the rest stay here so you can pick them later.",
  "collectResult.empty":
    "Nothing to import yet (everything may already be imported, or nothing was collected)",
  "collectResult.hintCurrentTask": "Import jobs newly staged or found again in this run.",
  "collectResult.emptyCurrentTask": "No jobs to import from this run",

  "collectResult.view.current": "This run ({count})",
  "collectResult.view.pending": "All pending ({count})",
  "collectResult.view.eligiblePending": "Pending import ({count})",
  "collectResult.view.lowScore": "Filtered by score ({count})",
  "collectResult.hintLowScore":
    "These scored jobs are below the minimum and are kept out of pending import. Keeping them here prevents duplicate collection and scoring. Lower the minimum to bring them back immediately.",
  "collectResult.emptyLowScore": "No jobs filtered by score",
  "collectResult.emptyCurrentLowScore":
    "No jobs from this run reached {score}. The {count} low-scoring jobs are under Filtered by score.",
  "collectResult.view.imported": "Imported",
  "collectResult.sort.label": "Sort jobs pending import",
  "collectResult.sort.latest": "Newest collected",
  "collectResult.sort.score": "Match score",
  "collectResult.run.new": "New this run",
  "collectResult.run.existing": "Already pending import",
  "collectResult.imported.hint":
    "Staged records already imported into Job Pool; remove entries whose job was deleted to collect them again.",
  "collectResult.imported.empty": "No imported staged records yet",
  "collectResult.imported.column.jobStatus": "Job status",
  "collectResult.imported.status.live": "In Job Pool",
  "collectResult.imported.status.orphaned": "Job removed",
  "collectResult.imported.deleteSelected": "Remove from staging",
  "collectResult.imported.deleteSelectedWithCount": "Remove {count} selected",
  "collectResult.imported.cleanOrphaned": "Clean {count} orphaned",
  "collectResult.imported.deleteSuccess": "Removed {count} staged records",
  "collectResult.imported.deleteFailed": "Could not remove staged records; please try again",
  "collectResult.imported.footnote":
    "Removing from staging moves entries to Trash (recoverable) and never deletes live jobs in Job Pool.",

  "collectResult.column.title": "Job",
  "collectResult.column.location": "City",
  "collectResult.column.salary": "Salary",
  "collectResult.column.collectedAt": "Collected",
  "collectResult.column.queue": "Apply queue",
  "collectResult.cell.inQueue": "In queue",
  "collectResult.cell.notInQueue": "Not queued",
  "collectResult.cell.manual": "Added manually",
  "collectResult.column.source": "Source site",
  "collectResult.action.openSource": "View",

  "collectResult.row.unknownTitle": "(Job title not recognized)",
  "collectResult.row.unknownCompany": "(Company not recognized)",

  "collectResult.outcome.duplicate":
    "This job is already in your Job Pool (linked to the existing entry, no duplicate created)",
  "collectResult.outcome.trashed":
    "A job with this title is already in the Job Pool Trash — restore it from Trash first, or delete it permanently and import again",
  "collectResult.outcome.invalid": "This entry has no job title, so it cannot become a Job",
  "collectResult.outcome.missing":
    "This candidate no longer exists (it may have been deleted somewhere else)",

  "collectResult.problem.title": "{count} jobs were not created (the rest were handled)",

  "collectResult.import.label": "Import selected jobs",
  "collectResult.import.labelWithCount": "Import {count} selected jobs",
  "collectResult.import.success": "Imported {count} jobs into Job Pool, ",
  "collectResult.import.successAction": "View Job Pool",
  "collectResult.import.noneAdded":
    'No new jobs were added; see "{count} jobs were not created" for the reasons',
  "collectResult.import.failed": "Could not import the selected jobs",

  "collectResult.backfillCompany.label": "Fill full company names ({count})",
  "collectResult.backfillCompany.tooltip":
    "Fetch registered full company names from BOSS detail pages for brand short names. Selected candidates run first, up to 200 per batch.",
  "collectResult.backfillCompany.started": "Started filling full company names for {count} jobs, ",
  "collectResult.backfillCompany.failed": "Could not fill full company names; please try again",
  "collectResult.backfillCompany.action": "View progress",

  "collectResult.queue.tooltip":
    "Bulk-apply mode: import into Job Pool and add to the Apply Queue in one step (unanalyzed jobs are queued without a per-job confirmation; eligibility is still checked before applying)",
  "collectResult.queue.label": "Import and add to Apply Queue",
  "collectResult.queue.aria": "Import {count} selected jobs and add them to the Apply Queue",
  "collectResult.queue.nothingToQueue":
    "No jobs can be added to the Apply Queue (none of the selected jobs were imported into Job Pool)",
  "collectResult.queue.success": "Imported {count} jobs, {summary}, ",
  "collectResult.queue.successAction": "View Apply Queue",
  "collectResult.queue.failed": "Could not import and add to the Apply Queue",

  "collectResult.action.selectAll": "Select all",
  "collectResult.action.clearSelection": "Clear selection",
  "collectResult.footnote":
    "After importing, arrange the jobs you want in Apply Queue and start applying.",
} as const;

export default collectResult;
