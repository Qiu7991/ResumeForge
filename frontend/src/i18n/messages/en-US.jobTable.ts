// SPDX-License-Identifier: Apache-2.0
/**
 * Job list table: column titles, sort hints, the job-name cell, row action menu and the
 * pagination total.
 *
 * The values of `STATUS_LABELS` ("开放中") are stored data values and the lookup key into
 * `JOB_STATUS_META`, not UI copy: turning them into locale keys would make the Tag miss
 * its color and label (silently falling back to `default`). That normalization stays in
 * the component; localizing the status label itself requires converting
 * `JOB_STATUS_META` in `types/job.ts` to labelKeys first (separate batch).
 */
const jobTable = {
  "company.lookupHint":
    'Look up "{name}" on Riskbird (opens in a new tab; wechat login needed once)',
  "company.lookupFullHint":
    'View the registered details of "{name}" on Riskbird (opens in a new tab; wechat login needed once)',
  "company.shortBadge": "short",
  "company.shortSearchHint":
    '"{name}" is a brand short name, not the registered company name. Click to search Riskbird, or re-fetch job details for the full name.',
  "company.searchWithCity": 'Search Riskbird for "{city} {name}"',
  "company.anonymousHint":
    "The employer is not disclosed, so there is no company registration to look up.",
  "company.truncatedHint":
    'The company name was truncated by the job site (trailing "..."). Re-fetch the job details to get the registered full name.',
  "company.shortNameHint":
    "The job site only gave a brand short name. Riskbird needs the registered full name, which is filled in after re-fetching details.",
  "jobTable.column.favorite": "Favorite",
  "jobTable.column.title": "Job",
  "jobTable.column.company": "Company",
  "jobTable.column.location": "City",
  "jobTable.column.salary": "Salary",
  "jobTable.column.jobType": "Type",
  "jobTable.column.status": "Status",
  "jobTable.column.note": "Note",
  "jobTable.column.postedAt": "Posted",
  "jobTable.column.importedAt": "Imported",
  "jobTable.column.actions": "Actions",
  "jobTable.action.favorite": "Favorite this job",
  "jobTable.action.unfavorite": "Remove from favorites",
  "jobTable.action.detail": "Details",
  "jobTable.action.generate": "Generate resume",
  "jobTable.action.write": "Write it myself",
  "jobTable.action.addToTrack": "Add to job tracker",
  "jobTable.action.resumes": "Related resumes",
  "jobTable.action.resumeGraph": "View resume relationships",
  "jobGraph.wide": "Full screen",
  "jobGraph.wideExit": "Exit full screen",
  "jobGraph.title": "Resume relationships",
  "jobGraph.hint": "Drag to pan. Hold Ctrl or ⌘ and scroll to zoom",
  "jobGraph.external": "External",
  "jobGraph.internal": "Internal",
  "jobGraph.limit": "Showing the latest 60 of {total} resumes",
  "jobGraph.empty": "No resumes are linked to this job",
  "jobGraph.generate": "Generate resume",
  "jobGraph.loadFailed": "Could not load resume relationships. Try again",
  "jobGraph.zoomIn": "Zoom in",
  "jobGraph.zoomOut": "Zoom out",
  "jobGraph.reset": "Fit to window",
  "jobGraph.canvas": "Resume relationships canvas",
  "jobTable.action.edit": "Edit",
  "jobTable.markApplied.action": "Mark as applied",
  "jobTable.markApplied.done": "Marked as applied",
  "jobTable.markApplied.error": "Could not mark as applied. Try again.",
  "jobTable.revert.action": "Correct to not applied",
  "jobTable.revert.hint":
    "This also corrects the delivery record and moves any unadvanced automatic tracking record to Trash.",
  "jobTable.revert.only": "Mark open only",
  "jobTable.revert.requeue": "Correct and return to queue",
  "jobTable.revert.done": "Application status corrected.",
  "jobTable.revert.queued": "Application status corrected and returned to the queue.",
  "jobTable.revert.error":
    "Could not correct the application status. Refresh the job and try again.",
  "jobTable.action.note": "Edit note",
  "jobTable.sort.title": "Sort by job title",
  "jobTable.sort.company": "Sort by company name",
  "jobTable.sort.postedAt": "Sort by posting date (jobs without one use their import date)",
  "jobTable.tooltip.importedAt": "Imported at {time}",
  "jobTable.source.collected": "Collected",
  "jobTable.source.manual": "Manual",
  "jobTable.note.imageCount": "{count} images",
  "jobTable.note.imageHint": "The note has {count} images - open the details to view them",
  "jobTable.note.placeholder": "A short note about this job (optional)",
  "jobTable.note.saved": "Job note saved",
  "jobTable.note.failed": "Could not save the job note. Try again",
  "jobTable.pagination.total": "{total} jobs in total",
  // One level of submenu used only when the row menu cannot fit a short window.
  "jobTable.menuGroup.resume": "Resume actions",
  "jobTable.menuGroup.edit": "Edit details",
} as const;

export default jobTable;
