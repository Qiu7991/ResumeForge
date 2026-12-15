// SPDX-License-Identifier: Apache-2.0
/** 投递队列页（与 zh-CN.applyQueue.ts 一一对应）。 */
const applyQueue = {
  "applyQueue.action.viewDetail": "View details",
  "applyQueue.action.researchCompany": "Research this company",
  "applyQueue.action.edit": "Edit",
  "applyQueue.action.remove": "Remove from queue",
  "applyQueue.action.removeShort": "Remove",
  "applyQueue.confirm.removeTitle": "Remove from the queue?",
  "applyQueue.confirm.removeBody":
    "This only takes it out of the queue; the Job and application records are kept.",

  "applyQueue.toast.removed": "Removed from the queue",
  "applyQueue.toast.removeFailed": "Could not remove it from the queue",
  "applyQueue.toast.removePartial": "Removed {ok}; {failed} failed",
  "applyQueue.toast.removedCount": "Removed {count} Jobs from the queue",
  "applyQueue.toast.notEligible":
    "The selected items can no longer be applied to — refresh the queue and try again",
  "applyQueue.toast.needBrowser": "Start the browser before applying",
  "applyQueue.toast.startedSelected": "Started applying to {count} selected Jobs",
  "applyQueue.toast.startedAll": "Started applying to the queue",
  "applyQueue.toast.startFailed": "Could not start applying",

  "applyQueue.guide.title": "The queue holds Jobs you plan to apply to but have not applied to yet",
  "applyQueue.guide.step1":
    "Open a Job in Job Square, then click Add to apply desk to queue it (Jobs imported from Auto collect use the same entry).",
  "applyQueue.guide.step2":
    "Check each Job's eligibility verdict here. When unsure, run Match analysis back in Job Square — anything with a real gap is not applied to by default.",
  "applyQueue.guide.step3":
    "Click a Job name to view details or edit it, so you can swap in a better-fitting Resume or rewrite the greeting.",
  "applyQueue.guide.step4":
    "Tick the Jobs for this round (ticking nothing means the whole queue in order), then click Start applying — no recruiting site opens before that.",

  "applyQueue.unsupported.chip": "{count} source not supported",
  "applyQueue.unsupported.chipHint":
    "These Jobs come from sources the apply desk cannot drive, so they cannot be applied to automatically; applying to the whole queue stops on them",
  "applyQueue.unsupported.chipTitle": "Remove these {count} items?",
  "applyQueue.unsupported.chipBody":
    "This only takes them out of the queue; the Jobs and application records are kept.",
  "applyQueue.toast.removedUnsupported": "Removed {count} source-unsupported Jobs",
  "applyQueue.truncated":
    "The queue has {total} Jobs and the list shows only the {shown} most recently added. Narrow it with filters, or apply to what is queued first.",

  "applyQueue.guide.trigger": "How it works",
  "applyQueue.guide.triggerAria": "Show how the queue works",

  "applyQueue.startBar.count": "{selected} selected / {eligible} applicable",
  "applyQueue.startBar.hint": "Select nothing to apply the whole queue in order",
  "applyQueue.action.startCount": "Start applications ({count})",

  "applyQueue.empty.title": "The queue is empty — pick a few Jobs in Job Square first.",
  "applyQueue.empty.action": "Pick Jobs in Job Square",
  "applyQueue.empty.body":
    "In Job Square, open a Job and click Add to apply desk to queue it. Back on this page, tick the Jobs you want and click Start applying.",

  "applyQueue.detail.deletedJob": "(Job deleted)",
  "applyQueue.detail.autoApply": "Auto-apply",
  "applyQueue.detail.unsupported": "Source not supported — apply on the original site",
  "applyQueue.detail.supported": "Supported — the source is a job board the desk can apply on",
  "applyQueue.detail.status": "Status",
  "applyQueue.detail.queuePosition": "Queue position",
  "applyQueue.detail.position": "No. {index}",
  "applyQueue.detail.resume": "Resume",
  "applyQueue.detail.defaultResume": "Resolved by default rules",
  "applyQueue.detail.joinedAt": "Added",
  "applyQueue.detail.lastFailureReason": "Reason for the latest failure or skip",
  "applyQueue.detail.updatedAt": "Last updated",
  "applyQueue.detail.greeting": "Greeting",
  "applyQueue.detail.defaultGreeting": "Default greeting",
  "applyQueue.detail.noResume": "No tailored Resume yet",
  "applyQueue.greeting.unconfirmed": "Greeting not confirmed",
  "applyQueue.greeting.unconfirmedHint":
    "No greeting saved yet: this item is skipped when sending. Click this tag to edit, generate and save one.",
  "applyQueue.greeting.pendingConfirm": "Greeting pending review",
  "applyQueue.greeting.pendingConfirmHint":
    "Generated for this Job but unconfirmed — skipped when sending. Click to edit and save, or select Jobs and use “Confirm greetings in bulk” in the toolbar.",
  "applyQueue.greeting.clickToEdit": "Click to edit",
  "applyQueue.greeting.editAria": "Edit greeting for {job}",

  "applyQueue.admission.needsConfirm": "Confirm each one",
  "applyQueue.admission.unanalyzed": "Not analyzed",

  "applyQueue.column.job": "Job",
  "applyQueue.column.admission": "Admission",
  "applyQueue.column.applyResult": "Result",
  "applyQueue.admission.columnHint":
    "Match admission verdict: answers “should I apply?”, while the Result column shows whether it was sent and succeeded.",
  "applyQueue.applyResult.never": "Not applied",
  "applyQueue.applyResult.success": "Applied",
  "applyQueue.applyResult.failed": "Failed",
  "applyQueue.applyResult.skipped": "Skipped",
  "applyQueue.applyResult.running": "Applying",
  "applyQueue.applyResult.failure.captcha": "Captcha required",
  "applyQueue.applyResult.failure.selector": "Page layout changed",
  "applyQueue.applyResult.failure.login": "Login required",
  "applyQueue.applyResult.failure.network": "Network issue",
  "applyQueue.applyResult.failure.rateLimited": "Rate limited",
  "applyQueue.applyResult.failure.jobClosed": "Job closed",
  "applyQueue.applyResult.failure.unknown": "Unknown reason",
  "applyQueue.column.status": "Status",
  "applyQueue.column.assets": "Application materials",
  "applyQueue.column.actions": "Actions",
  "applyQueue.column.score": "Score",
  "applyQueue.column.match": "Match",
  // I-17: the disclaimer used to be hidden inside a header tooltip; it now lives in a
  // table footnote — one always-visible sentence plus the full wording behind `ⓘ`.
  "applyQueue.score.disclaimer":
    "This reference score is estimated by local rules and meant only for display and self-assessment; it is not a real ATS parsing result or a probability of success. Eligibility still follows the five match verdicts.",
  "applyQueue.score.disclaimerSummary":
    "Reference scores come from local rules — not a real ATS result or success rate.",
  "applyQueue.score.disclaimerAria": "About reference scores",
  "applyQueue.score.unanalyzed": "Not analyzed",
  "applyQueue.score.sortByScore": "Sort by reference score",
  "applyQueue.score.sortByJoinedAt": "Show pending and failed applications first",
  "applyQueue.column.deliveryStatus": "Delivery status",
  "applyQueue.column.importedAt": "Imported at",
  "applyQueue.table.sortByImportedAt": "Sort by most recent import",
  "applyQueue.bucket.all": "All ({count})",
  "applyQueue.bucket.pending": "Pending ({count})",
  "applyQueue.bucket.greeting": "Greetings to add or review ({count})",
  "applyQueue.bucket.failed": "Failed ({count})",
  "applyQueue.bucket.done": "Sent ({count})",
  "applyQueue.bucket.skipped": "Closed / skipped ({count})",
  "applyQueue.delivery.greetingMissing": "Add greeting",
  "applyQueue.delivery.greetingReview": "Review greeting",
  "applyQueue.delivery.ready": "Ready to apply",
  "applyQueue.delivery.previousFailure": "Last attempt failed",
  "applyQueue.greeting.confirmedHint": "Greeting confirmed",
  "applyQueue.greeting.reviewHint": "Click to edit and confirm the greeting",
  "applyQueue.score.fromCollect": "Collection score",
  "applyQueue.action.copyGreeting": "Copy greeting",
  "applyQueue.action.openSource": "Open original posting",
  "applyQueue.action.requeue": "Mark as unsent and return to queue",
  "applyQueue.action.requeueRetry": "Return to queue for retry",
  "applyQueue.confirm.requeueTitle": "Return to queue",
  "applyQueue.confirm.requeueBody":
    "The item will return to Pending and any corresponding successful attempt will be marked failed",
  "applyQueue.confirm.requeueAction": "Return to queue",
  "applyQueue.toast.requeued": "Returned to queue",
  "applyQueue.toast.requeueFailed": "Could not return to queue",
  "applyQueue.toast.noGreeting": "No greeting to copy",
  "applyQueue.toast.greetingCopied": "Greeting copied",
  "applyQueue.toast.greetingCopyFailed": "Could not copy the greeting",
  "applyQueue.table.favorite": "Favorited",
  "applyQueue.table.joinedAt": "Queued at {time}",
  "applyQueue.table.viewDetailAria": "View queue item details: {title}",
  "applyQueue.table.deletedJobShort": "Job deleted",
  "applyQueue.table.unsupportedTag": "Source not supported",
  "applyQueue.table.unsupportedHint":
    "Its source is not a job board the apply desk supports, so it cannot be applied to automatically; remove it from the queue or apply on the original site",
  "applyQueue.table.moreActionsAria": "More actions for {job}",
  "applyQueue.table.total": "{total} in total",

  "applyQueue.filter.byStatus": "Filter by status",
  "applyQueue.filter.byAdmission": "Filter by admission",
  "applyQueue.filter.favoriteOnly": "Favorites only",
  "applyQueue.filter.count": "{total} Jobs, {selected} selected",
  "applyQueue.filter.countFiltered": "{total} Jobs, {shown} shown, {selected} selected",
  "applyQueue.filter.selectAllHint":
    "Tick every applicable Job in the current list (works across pages); ticking nothing applies the whole queue in order",
  "applyQueue.filter.selectAll": "Select all in queue",
  "applyQueue.filter.clearSelection": "Clear selection",
  "applyQueue.confirm.removeSelectedTitle": "Remove the selected Jobs from the queue?",
  "applyQueue.action.removeClosed": "Clear closed ({count})",
  "applyQueue.confirm.removeClosedTitle": "Remove closed jobs?",
  "applyQueue.confirm.removeClosedBody":
    "Remove {count} jobs from this queue. Jobs and application history will be kept.",
  "applyQueue.toast.removedClosed": "Removed {count} closed jobs",
  "applyQueue.action.removeSelected": "Remove selected",
  "applyQueue.action.start": "Start applying",

  "applyQueue.editor.title": "Edit “{title}”",
  "applyQueue.editor.untitledJob": "this Job",
  "applyQueue.editor.resumeHint":
    "Leave empty to use this Job's latest tailored Resume at run time",
  "applyQueue.editor.resumePlaceholder": "Resolved by default rules (type to search)",
  "applyQueue.editor.generate": "Generate a greeting for this Job",
  "applyQueue.editor.focusProject.label": "Focus project (optional)",
  "applyQueue.editor.focusProject.hint":
    "Affects only this greeting, never the Resume; leave empty to pick the most relevant project from the JD.",
  "applyQueue.editor.focusProject.placeholder": "Auto: pick from the JD",
  "applyQueue.editor.focusProject.empty": "This Resume has no projects",
  "applyQueue.editor.angle.label": "Angle (optional)",
  "applyQueue.editor.angle.hint":
    "Affects only this greeting, never the Resume; leave empty to infer from the JD.",
  "applyQueue.editor.angle.placeholder": "Auto: infer from the JD",
  "applyQueue.editor.angle.product": "Product",
  "applyQueue.editor.angle.devAuto": "Engineering & automation",
  "applyQueue.editor.angle.aigc": "AIGC & content",
  "applyQueue.editor.angle.delivery": "Operations & delivery",
  "applyQueue.editor.viewJd": "View job description",
  "applyQueue.editor.hideJd": "Hide job description",
  "applyQueue.editor.jdLoading": "Loading the JD…",
  "applyQueue.editor.jdDescription": "Description",
  "applyQueue.editor.jdRequirements": "Requirements",
  "applyQueue.editor.jdEmpty": "This Job has no JD yet: fetch its details in the Job board first.",
  "applyQueue.editor.jdFailed": "Could not load the JD",
  "applyQueue.editor.jdNoJob": "The job was deleted, so its JD is unavailable",
  "applyQueue.editor.saveConfirm": "Save & confirm",
  "applyQueue.editor.saveConfirmHint":
    "Saving counts as confirming: this greeting is sent to the recruiter as written. Changing the Resume requires confirming again.",
  "applyQueue.toast.greetingGenerated": "Generated a greeting for this Job",
  "applyQueue.toast.greetingDefault": "Filled in the default greeting (no model configured)",
  "applyQueue.toast.greetingFailed": "Could not generate the greeting",
  "applyQueue.toast.greetingNoResume":
    "This Job has no tailored Resume yet: generate one in the Job board first",
  "applyQueue.toast.resumeChangedGreeting":
    "The Resume changed, so the greeting needs to be confirmed again",
  /** Label shown in the header task bar: the task runs on the server, switching pages is fine. */
  "applyQueue.task.greetingLabel": "Preview greeting for {title}",
  "applyQueue.toast.updated": "Queue item updated",
  "applyQueue.toast.savedConfirmed": "Saved and confirmed — ready to send",
  "applyQueue.toast.updateFailed": "Could not update the queue item",
  "applyQueue.greeting.batchProgress": "Generating greetings: {current} ({done}/{total})",
  "applyQueue.greeting.batchStop": "Stop after the current Job",
  "applyQueue.greeting.batchDoneTitle": "Greetings generated: {ok} succeeded, {failed} failed",
  "applyQueue.greeting.batchSkipped": "{count} more were not processed (stopped)",
  "applyQueue.action.batchGreeting": "Generate greetings",
  "applyQueue.action.batchGreetingTooltip":
    "Generates draft greetings for selected Jobs from each Job and Resume. You still confirm every draft before sending.",
  "applyQueue.action.batchGreetingOverwrite": "Regenerate existing",
  "applyQueue.action.batchGreetingOverwriteTooltip":
    "When on, selected jobs that already have a greeting (including confirmed ones) will also be regenerated and reset to unconfirmed",
  "applyQueue.action.batchGreetingRegenerate": "Regenerate greetings",
  "applyQueue.action.batchGreetingRegenerateTooltip":
    "Regenerate greetings for all selected jobs (overwrites existing greetings and resets them to unconfirmed)",
  "applyQueue.action.batchGreetingEmpty": "All selected Jobs already have greetings",
  "applyQueue.action.batchGreetingNone":
    "Selected Jobs have no usable Resume, so nothing could be generated",

  "applyQueue.action.batchGreetingBusy": "A batch is still running — wait for it to finish",
  "applyQueue.action.batchConfirmGreeting": "Confirm greetings in bulk ({count})",
  "applyQueue.action.batchConfirmGreetingEmpty":
    "The selected Jobs have no non-empty greetings awaiting confirmation",
  "applyQueue.confirm.greetingsTitle": "Confirm greetings in bulk",
  "applyQueue.confirm.greetingsBody":
    "Confirm {count} greetings. Entries with blank or already confirmed greetings will be skipped.",
  "applyQueue.confirm.greetingsAction": "Confirm greetings",
  "applyQueue.toast.greetingConfirmDone": "Confirmed {count} greetings",
  "applyQueue.toast.greetingConfirmPartial": "Confirmed {ok} greetings, {failed} failed",
  "applyQueue.toast.greetingConfirmFailed": "Could not confirm {count} greetings",

  "applyQueue.action.preflight": "Check before applying",
  "applyQueue.preflight.title": "Check before applying",
  "applyQueue.preflight.loading": "Checking…",
  "applyQueue.preflight.summary": "{blocking} would be blocked, {warnings} worth fixing first",
  "applyQueue.preflight.blocking": "Would block applying ({count})",
  "applyQueue.preflight.warning": "Fix first if possible ({count})",
  "applyQueue.preflight.empty": "No problems found — safe to apply",
  "applyQueue.preflight.fixLabel": "How to fix: {fix}",
  "applyQueue.preflight.fixRemove": "Remove from queue",
  "applyQueue.preflight.fixEdit": "Fix this item",
  "applyQueue.preflight.fixJobs": "Analyze in Job Square",
  "applyQueue.preflight.confirmTitle": "A note before applying",
  "applyQueue.preflight.confirmBody": "{count} items would be blocked — apply anyway?",
  "applyQueue.preflight.confirmCancel": "Not now",
  "applyQueue.preflight.confirmGo": "Apply anyway",
  "applyQueue.preflight.code.source_unsupported": "Source not supported",
  "applyQueue.preflight.code.resume_missing": "Resume missing",
  "applyQueue.preflight.code.match_missing": "Not analyzed",
  "applyQueue.preflight.code.match_weak": "Weak match",
  "applyQueue.preflight.code.greeting_weak": "Weak greeting",
  "applyQueue.preflight.code.ghost_job": "Possibly a ghost Job",

  "applyQueue.template.pick": "Pick a template",
  "applyQueue.template.pickPlaceholder": "Choose a greeting template",
  "applyQueue.template.preview": "It would read: {text}",
  "applyQueue.template.loadFailed": "Could not load templates; you can still write the greeting",
  "applyQueue.template.batch": "Apply a template in bulk",
  "applyQueue.template.batchTitle": "Apply to the {count} selected",
  "applyQueue.template.batchBody":
    "Variables are rendered from each item's Job and company; you can still edit every one afterwards.",
  "applyQueue.template.batchApply": "Apply template",
  "applyQueue.template.batchDone": "Applied to {count} items",
  "applyQueue.template.batchPartial": "Applied to {ok}, {failed} failed",
  "applyQueue.template.batchEmpty": "Pick a template first",

  "applyQueue.insights.inspect.action": "Inspect",
  "applyQueue.insights.inspect.title": "Job check-up: {job}",
  "applyQueue.insights.inspect.untitledJob": "this Job",
  "applyQueue.insights.inspect.loading": "Running the check-up…",
  "applyQueue.insights.inspect.error":
    "The check-up did not run; the queue and applying are unaffected, so you can continue.",
  "applyQueue.insights.inspect.salary.label": "Pay gap",
  "applyQueue.insights.inspect.salary.ok":
    "Same-city median is {median}K, this Job is {target}K, {delta}",
  "applyQueue.insights.inspect.salary.high": "{percent}% higher",
  "applyQueue.insights.inspect.salary.low": "{percent}% lower",
  "applyQueue.insights.inspect.salary.same": "about the same",
  "applyQueue.insights.inspect.salary.insufficient": "Not enough samples ({sample})",
  "applyQueue.insights.inspect.salary.hint":
    "This compares your own past applications in the same city and Job family — it is not a market pay report.",
  "applyQueue.insights.inspect.sameCompany.label": "Same company",
  "applyQueue.insights.inspect.sameCompany.line":
    "{applied} applied / {in_queue} still queued, {count} in total for this company",
  "applyQueue.insights.inspect.sameCompany.none":
    "You have not applied to this company, and none of its other Jobs are queued.",
  "applyQueue.insights.inspect.history.label": "Past results",
  "applyQueue.insights.inspect.history.none": "You have not applied to this Job yet.",
  "applyQueue.insights.inspect.history.summary": "Applied {applied} times: {parts}",
  "applyQueue.insights.inspect.history.succeeded": "{count} succeeded",
  "applyQueue.insights.inspect.history.failed": "{count} failed",
  "applyQueue.insights.inspect.history.noReply": "{count} no reply",

  "applyQueue.insights.fit.action": "Optimize assignments",
  "applyQueue.insights.fit.title": "Optimize Resume assignment",
  "applyQueue.insights.fit.loading": "Calculating keyword coverage…",
  "applyQueue.insights.fit.error":
    "Keyword coverage could not be calculated; the queue is unaffected, so you can continue.",
  "applyQueue.insights.fit.empty":
    "None of these items has a better-fitting Resume, so keeping them is fine.",
  "applyQueue.insights.fit.column.job": "Job",
  "applyQueue.insights.fit.column.current": "Now",
  "applyQueue.insights.fit.column.coverage": "Coverage",
  "applyQueue.insights.fit.column.recommended": "Suggested",
  "applyQueue.insights.fit.column.after": "After swap",
  "applyQueue.insights.fit.column.gain": "Gain",
  "applyQueue.insights.fit.column.action": "Action",
  "applyQueue.insights.fit.intro":
    "The Resume for each item below was picked automatically. We recalculated keyword coverage per job and suggest a version that fits better. Swapping only changes which Resume this item points to, never the Resume itself.",
  "applyQueue.insights.fit.coverageHelpLabel": "What is keyword coverage?",
  "applyQueue.insights.fit.coverageHelp":
    "How much of the job description's keywords appear in this Resume",
  "applyQueue.insights.fit.now.unspecified": "Not specified (auto-picked by default rules)",
  "applyQueue.insights.fit.coverageLine": "Coverage {percent}%",
  "applyQueue.insights.fit.coverageNone": "Coverage —",
  "applyQueue.insights.fit.chip.new": "New assignment",
  "applyQueue.insights.fit.chip.noChange": "No change needed",
  "applyQueue.insights.fit.bestRow": "Already best",
  "applyQueue.insights.fit.bestSub": "No higher coverage available",
  "applyQueue.insights.fit.untitledResume": "Untitled Resume #{id}",
  "applyQueue.insights.fit.summary": "{total} jobs · {swappable} to swap · {best} already best",
  "applyQueue.insights.fit.cancel": "Cancel",
  "applyQueue.insights.fit.swapAllCount": "Swap all ({count})",
  "applyQueue.insights.fit.coverage": "{percent}%",
  "applyQueue.insights.fit.gain": "+{gain}",
  "applyQueue.insights.fit.recommendInline":
    "Recommended Resume: {title} (keyword coverage {from}% → {to}%)",
  "applyQueue.insights.fit.swap": "Swap",
  "applyQueue.insights.fit.swapAll": "Swap all",
  "applyQueue.insights.fit.applied": "Swapped {count} items",
  "applyQueue.insights.fit.applyPartial": "Swapped {ok}, {failed} failed",
  "applyQueue.insights.fit.applyFailed": "Could not swap",
  "applyQueue.insights.fit.noGain": "Already the best coverage",
  "applyQueue.insights.fit.swapped": "Swapped",
  "applyQueue.insights.fit.hintError":
    "Keyword coverage is unavailable right now; you can still pick a Resume manually.",

  "applyQueue.insights.stopping.insufficient":
    "Not enough samples ({applied} applications): apply to a few more before judging the marginal return.",
  "applyQueue.insights.stopping.past":
    "Diminishing returns: interview rate over the last {weeks} weeks is {recent}%, below the earlier baseline of {baseline}% ({applied} applications so far).",
  "applyQueue.insights.stopping.followup": "Follow up on pending replies",
  "applyQueue.insights.stopping.improve": "Improve the Resume",

  "applyQueue.insights.ghost.badge": "Ghost {score}",
  "applyQueue.insights.ghost.popoverTitle": "May not be hiring",
  "applyQueue.insights.ghost.hint":
    "Scored from your own re-collection history for this Job, not a platform verdict.",
  "applyQueue.insights.ghost.emptyEvidence": "Not enough re-collections yet.",
  "applyQueue.insights.ghost.ignore": "Ignore this Job",
  "applyQueue.insights.ghost.ignoreTitle": "Stop flagging it?",
  "applyQueue.insights.ghost.ignoreBody": "Only this badge is hidden; the Job stays in the queue.",
  "applyQueue.insights.ghost.ignoreOk": "Ignore flag",
  "applyQueue.insights.ghost.ignored": "Ghost flag ignored for this Job",
  "applyQueue.insights.ghost.ignoreFailed": "Could not ignore it; please try again",

  "applyQueue.insights.jdChange.badge": "The Job you applied to changed",
  "applyQueue.insights.jdChange.title": "Job description changed",
  "applyQueue.insights.jdChange.passive": "Passive: updated on the next collection",
  "applyQueue.insights.jdChange.before": "Previous collection",
  "applyQueue.insights.jdChange.after": "This collection",
  "applyQueue.insights.jdChange.seenAt": "Collected at {time}",
  "applyQueue.insights.jdChange.seenAtUnknown": "No second collection recorded yet",
  "applyQueue.insights.jdChange.unchanged": "Nothing changed since the previous collection.",
  "applyQueue.insights.jdChange.empty": "This Job has no second version to compare yet.",
  "applyQueue.insights.jdChange.error":
    "Change details are unavailable; your application records are unaffected.",
  "applyQueue.insights.jdChange.noId":
    "This record has no matching queue item, so there is no before/after to show.",
  "applyQueue.insights.jdChange.added": "Added",
  "applyQueue.insights.jdChange.removed": "Removed",

  // ===== T8 greeting images =====
  // Grouped by feature, not by page: "the image did not arrive" means the same thing in
  // the queue, the records list and the settings tab, and two copies would drift apart.
  "applyQueue.image.rowBadge": "{count} images",
  "applyQueue.image.rowBadgeHint":
    "This job sends these {count} images right after the greeting message.",
  "applyQueue.image.rowAria": "{count} images attached",
  "applyQueue.image.notDelivered": "Image not delivered",
  "applyQueue.image.notDeliveredHint":
    "The text greeting was delivered; the image was not sent. This does not change the application result.",
  "applyQueue.image.editorLabel": "Images for this job",
  "applyQueue.image.editorExtra":
    "Leave empty to follow the default image in Apply settings. Pick images to send exactly these (up to {count}) instead of the default.",
  "applyQueue.image.editorPlaceholder": "Follow the default image",
  "applyQueue.image.editorOption": "{name} ({size})",
  // CR-18: inline upload / delete for greeting images (shared by queue rows and settings).
  "applyQueue.image.upload": "Upload image",
  "applyQueue.image.uploaded": "Image uploaded",
  "applyQueue.image.uploadedBatch": "Uploaded {count} images",
  "applyQueue.image.uploadFailed": "Upload failed, try another image",
  "applyQueue.image.uploadFailedNamed": "Could not upload {name}: {reason}",
  "applyQueue.image.pasteHint": "You can also paste a screenshot (Ctrl+V)",
  // Two gates before upload: format and size. A rejection must say which file and why;
  // silently dropping it is the worst option.
  "applyQueue.image.rejectNotImage":
    "Not an image: {name} (only PNG, JPG, WebP and GIF are supported)",
  "applyQueue.image.rejectTooLarge":
    "Image {name} is {size}, over the {limit} limit. Compress it and try again.",
  "applyQueue.image.rejectEmpty": "{name} is an empty file, try another one",
  "applyQueue.image.unnamedFile": "Unnamed file",
  "applyQueue.image.failedTray": "These did not upload. You can retry:",
  "applyQueue.image.retry": "Retry",
  "applyQueue.image.dismissFailure": "Dismiss",
  "applyQueue.image.dismissFailureAria": "Stop retrying {name}",
  "applyQueue.image.deleteAria": "Delete image {name}",
  "applyQueue.image.deleted": "Image deleted",
  "applyQueue.image.deleteFailed": "Could not delete image, try again",
  "applyQueue.image.inUse": "In use",
  // R21: "what this job sends" (thumbnails) is separated from the image library; x only removes.
  "applyQueue.image.followDefault": "Follow the default image",
  "applyQueue.image.addTile": "Choose images",
  "applyQueue.image.addTileAria":
    "Open the image library to pick images ({count} of {max} selected)",
  "applyQueue.image.previewAria": "Preview {name}",
  "applyQueue.image.removeAria": "Remove {name} from this job",
  "applyQueue.image.removeOnly": "Removed from this job. The image is still in the library",
  "applyQueue.image.removeOnlyHint":
    "The x only drops the image from this job; the file stays in the image library.",
  "applyQueue.image.library": "Image library",
  "applyQueue.image.librarySummary": "{total} images · {count} selected",
  "applyQueue.image.libraryEmpty": "The library is empty. Upload one first.",
  "applyQueue.image.manageInSettings":
    "Delete images in Apply settings, Greeting images. This picker only chooses what this job sends.",
  "applyQueue.image.maxReached": "Limit of {count} images reached. Remove one first.",
  "applyQueue.image.toggleAria": "Select {name} ({size})",
  "applyQueue.image.lightboxHint": "Esc to close",
  "applyQueue.image.lightboxClose": "Close preview",

  "applyQueue.jobDetail.empty":
    "No job description was captured. Use “Fill in details” in the Job board to retry.",
  "applyQueue.jobDetail.deletedJob": "This job was deleted, so its description is unavailable.",
  "applyQueue.jobDetail.loadFailed": "Could not load the job description",
  "applyQueue.jobDetail.action.retry": "Retry",

  "applyQueue.alternatives.title": "Open roles at this company",
  "applyQueue.alternatives.found": "Found {count} open roles at this company",
  "applyQueue.alternatives.openCompany": "Open the company’s job listings",
  "applyQueue.alternatives.probe": "Look for open roles at this company",
  "applyQueue.alternatives.probed": "Company job listings updated",
  "applyQueue.alternatives.probeError":
    "Could not check for open roles. Check the application browser and try again.",
  "applyQueue.alternatives.empty":
    "No similar open roles were found. Check the company’s listings or paste a new job link.",
  "applyQueue.alternatives.openJob": "View original job listing",
  "applyQueue.alternatives.opened":
    "Opened in the dedicated application browser. Switch to that window to view the page.",
  "applyQueue.alternatives.openError":
    "Could not open the page in the dedicated application browser. Try again.",
  "applyQueue.alternatives.switch": "Switch to this job",
  "applyQueue.alternatives.switchBody":
    "This keeps your résumé, images, and greeting. Your greeting will need confirmation again after you review the new job requirements.",
  "applyQueue.alternatives.switched":
    "Job switched. Review the new requirements and confirm your greeting.",
  "applyQueue.alternatives.switchError":
    "Could not switch jobs. Check the new job link and try again.",
  "applyQueue.alternatives.manualUrl": "Paste a new job link from the same company",
} as const;

export default applyQueue;
