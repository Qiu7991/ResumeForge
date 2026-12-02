// SPDX-License-Identifier: Apache-2.0
/**
 * Greeting generation wiring for the queue item editor.
 *
 * Three things are pinned here:
 *
 * 1. the chosen angle (product / dev_auto / aigc / delivery) travels with the request;
 * 2. an existing draft is sent as `previous_greeting`, so the model rewrites what the user
 *    already has instead of starting over;
 * 3. the next generation uses the freshly generated draft as its `previous_greeting`, and an
 *    empty draft sends nothing at all.
 *
 * Everything else in the editor (resume remote search, recommended resume, template picker,
 * image library) is unrelated to this wiring and is stubbed out. Assertions use `t(...)` only,
 * so this file carries no product copy of its own.
 */
import { App as AntdApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../../../i18n";
import type { ApplyGreetingImage, ApplyQueueItem } from "../../../types";
import { QueueItemEditor } from "./QueueItemEditor";

const apiMocks = vi.hoisted(() => ({
  updateQueueItem: vi.fn(),
  previewGreeting: vi.fn(),
  getApplyGreetingImage: vi.fn(),
  getResume: vi.fn(),
}));

vi.mock("../../../api/apply", () => ({
  updateQueueItem: apiMocks.updateQueueItem,
  previewGreeting: apiMocks.previewGreeting,
}));

vi.mock("../../../api/applyExtras", () => ({
  getApplyGreetingImage: apiMocks.getApplyGreetingImage,
  uploadGreetingImage: vi.fn(),
  deleteGreetingImage: vi.fn(),
  getGreetingTemplates: vi.fn().mockResolvedValue({ templates: [] }),
  markGreetingTemplateUsed: vi.fn(),
}));

vi.mock("../../../api/resumes", () => ({ getResume: apiMocks.getResume }));

vi.mock("../../../hooks/useResumeRefSelect", () => ({
  useResumeRefSelect: () => ({
    selectProps: { options: [], loading: false, notFoundContent: null },
    groups: [],
    ensure: vi.fn().mockResolvedValue(null),
    reload: vi.fn(),
    refOf: vi.fn(),
    textOfRef: vi.fn(),
  }),
}));

// The recommendation hint and the template picker each own another endpoint; neither has
// anything to do with how the generation request is assembled.
vi.mock("../insights/ResumeFitHint", () => ({ default: () => null }));
vi.mock("./GreetingTemplatePicker", () => ({ GreetingTemplatePicker: () => null }));

const IMAGES: ApplyGreetingImage = {
  enabled: true,
  image_id: null,
  max_count: 4,
  max_image_bytes: 2 * 1024 * 1024,
  max_total_bytes: 8 * 1024 * 1024,
  options: [],
};

const GENERATED = "generated greeting draft";

function item(overrides: Partial<ApplyQueueItem> = {}): ApplyQueueItem {
  return {
    id: 1,
    job_id: 11,
    job_title: "Backend engineer",
    company: "Acme",
    resume_id: null,
    resume_title: "",
    greeting: "hello from a candidate",
    image_ids: [],
    sort_order: 0,
    status: "pending",
    admission: null,
    hard_gate: null,
    requires_confirm: false,
    created_at: "2026-09-17T08:00:00",
    updated_at: "2026-09-17T08:00:00",
    ...overrides,
  };
}

function renderEditor(overrides: Partial<ApplyQueueItem> = {}) {
  render(
    <AntdApp>
      <QueueItemEditor item={item(overrides)} onSaved={vi.fn()} onClose={vi.fn()} />
    </AntdApp>,
  );
}

/**
 * antd inserts a space between two CJK characters, so the accessible button name is not
 * byte-identical to the label. Compare with whitespace stripped instead of hard-coding
 * either spelling.
 */
function clickGenerate() {
  const wanted = t("applyQueue.editor.generate").replace(/\s+/g, "");
  fireEvent.click(
    screen.getByRole("button", {
      name: (accessibleName: string) => accessibleName.replace(/\s+/g, "").endsWith(wanted),
    }),
  );
}

/** The payload of the n-th generation request. */
function payloadOf(call: number): Record<string, unknown> {
  return apiMocks.previewGreeting.mock.calls[call][0] as Record<string, unknown>;
}

/** A select located by its own aria-label, which is what a screen reader announces. */
function comboboxNamed(label: string): HTMLElement {
  return screen.getByRole("combobox", { name: label });
}

describe("QueueItemEditor greeting request", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getApplyGreetingImage.mockResolvedValue(IMAGES);
    apiMocks.getResume.mockResolvedValue(null);
    apiMocks.updateQueueItem.mockResolvedValue(item());
    apiMocks.previewGreeting.mockResolvedValue({ greeting: GENERATED, source: "generated" });
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("sends the selected angle with the generation request", async () => {
    renderEditor();

    fireEvent.mouseDown(comboboxNamed(t("applyQueue.editor.angle.label")));
    fireEvent.click(await screen.findByTitle(t("applyQueue.editor.angle.product")));

    clickGenerate();

    await waitFor(() => expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1));
    expect(payloadOf(0)).toMatchObject({ angle: "product" });
  });

  it("sends the existing draft as previous_greeting", async () => {
    renderEditor({ greeting: "draft already in the form" });

    clickGenerate();

    await waitFor(() => expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1));
    expect(payloadOf(0)).toMatchObject({ previous_greeting: "draft already in the form" });
  });

  it("feeds the generated draft into the next request as previous_greeting", async () => {
    renderEditor({ greeting: "draft already in the form" });

    clickGenerate();
    await waitFor(() => expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1));
    // The result replaces the textarea and unmounts the AbortButton once loading finishes.
    await screen.findByDisplayValue(GENERATED);
    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: t("common.action.stop") }),
      ).not.toBeInTheDocument();
    });

    clickGenerate();

    await waitFor(() => expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(2));
    expect(payloadOf(1)).toMatchObject({ previous_greeting: GENERATED });
  });

  it("does not send previous_greeting when the draft is empty", async () => {
    renderEditor({ greeting: "" });

    clickGenerate();

    await waitFor(() => expect(apiMocks.previewGreeting).toHaveBeenCalledTimes(1));
    expect(payloadOf(0).previous_greeting).toBeUndefined();
  });
});
