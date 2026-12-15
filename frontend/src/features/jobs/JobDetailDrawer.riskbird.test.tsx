// SPDX-License-Identifier: Apache-2.0
import { App, ConfigProvider } from "antd";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../i18n";
import type { Job } from "../../types";
import { riskbirdUrl } from "../../utils/companyLookup";
import JobDetailDrawer from "./JobDetailDrawer";
import { closeRiskbirdCompanion } from "./riskbirdCompanion";

vi.mock("../../api/tracker", () => ({
  listTracksPage: vi.fn().mockResolvedValue({ items: [], total: 0 }),
}));
vi.mock("./RelatedKnowledgeBlock", () => ({ default: () => null }));
vi.mock("./JobResearchHistory", () => ({ default: () => null }));
vi.mock("../tracker/TrackFormModal", () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <button onClick={onClose}>Back to detail</button>
  ),
}));

const WINDOW_NAME = "jobforge_riskbird_companion";
const TIP_KEY = "jobforge.riskbirdCompanion.splitTipDismissed";
const REGISTERED_COMPANY = "Example\u6709\u9650\u516c\u53f8";
const ANONYMOUS_COMPANY = "\u67d0\u5927\u578b\u8ba1\u7b97\u673a\u670d\u52a1\u516c\u53f8";
const NOOP = () => undefined;

function job(id: number, company = "Example Studio"): Job {
  return {
    id,
    company,
    title: `Example role ${id}`,
    location: "",
    salary: "",
    job_type: "",
    description: "",
    requirements: "",
    additional_info: "",
    keywords: [],
    source: "",
    source_url: "",
    posted_at: "",
    status: "",
    note: "",
    note_images: [],
    recognition_source: "",
    origin_source: "",
    favorite: false,
    created_at: "",
    updated_at: "",
  };
}

function mountPopup() {
  const navigate = vi.fn<(url: string) => void>();
  const popup = {
    closed: false,
    location: {
      set href(url: string) {
        navigate(url);
      },
    },
    focus: vi.fn(),
    close: vi.fn(() => {
      popup.closed = true;
    }),
  };
  const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  return { popup, navigate, open };
}

function setScreen(
  x: number,
  workArea: Partial<Screen> & { availLeft?: number; availTop?: number },
) {
  vi.stubGlobal("screenX", x);
  vi.spyOn(window, "screen", "get").mockReturnValue(workArea as Screen);
}

function drawer(selected: Job | null, onClose: () => void = NOOP) {
  return (
    <MemoryRouter>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <JobDetailDrawer
            job={selected}
            onClose={onClose}
            onGenerate={NOOP}
            onWrite={NOOP}
            onViewResumes={NOOP}
            onAnalyze={NOOP}
            onMatch={NOOP}
            onAddToQueue={NOOP}
            onAskAssistant={NOOP}
            onFavorite={NOOP}
            onOpenWebForm={NOOP}
          />
        </App>
      </ConfigProvider>
    </MemoryRouter>
  );
}

async function renderDrawer(first: Job) {
  const view = render(drawer(first, close));
  function close(): void {
    view.rerender(drawer(null));
  }
  await act(async () => undefined);
  return {
    ...view,
    async select(selected: Job) {
      await act(async () => view.rerender(drawer(selected, close)));
    },
  };
}

function openButton() {
  return screen.getByRole("button", { name: t("jobDetail.riskbird.open") });
}

function tick(milliseconds: number) {
  act(() => vi.advanceTimersByTime(milliseconds));
}

beforeEach(() => {
  window.localStorage.removeItem(TIP_KEY);
});

afterEach(() => {
  cleanup();
  closeRiskbirdCompanion();
  window.localStorage.removeItem(TIP_KEY);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("opens only on click and fills the available space left of a snapped window", async () => {
  const { open, navigate } = mountPopup();
  setScreen(-960, { availLeft: -1920, availTop: 24, availWidth: 1920, availHeight: 1056 });
  await renderDrawer(job(1, REGISTERED_COMPANY));
  expect(open).not.toHaveBeenCalled();

  fireEvent.click(openButton());

  expect(open).toHaveBeenCalledExactlyOnceWith(
    riskbirdUrl(REGISTERED_COMPANY),
    WINDOW_NAME,
    "popup,left=-1920,top=24,width=960,height=1056",
  );
  expect(screen.getByRole("status")).toHaveTextContent(t("jobDetail.riskbird.active"));
  expect(navigate).not.toHaveBeenCalled();
});

it("uses screen dimensions as a fallback and reserves space for the right drawer", async () => {
  const { open } = mountPopup();
  setScreen(0, { width: 1440, height: 900 });
  await renderDrawer(job(1));

  fireEvent.click(openButton());

  expect(open).toHaveBeenCalledExactlyOnceWith(
    riskbirdUrl("Example Studio"),
    WINDOW_NAME,
    "popup,left=0,top=0,width=784,height=900",
  );
});

it("explains how to unblock the popup and allows another click", async () => {
  const { open } = mountPopup();
  open.mockReturnValueOnce(null);
  await renderDrawer(job(1));

  fireEvent.click(openButton());
  expect(screen.getByRole("alert")).toHaveTextContent(t("jobDetail.riskbird.blocked"));
  fireEvent.click(openButton());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(t("jobDetail.riskbird.active"));
});

it("disables opening and explains why when the company is unsearchable", async () => {
  const { open } = mountPopup();
  await renderDrawer(job(1, ""));
  const button = openButton();

  expect(button).toBeDisabled();
  fireEvent.click(button);
  fireEvent.focus(button.parentElement!);

  expect(await screen.findByRole("tooltip")).toHaveTextContent(t("jobDetail.riskbird.unavailable"));
  expect(open).not.toHaveBeenCalled();
});

it("explains that the companion needs a browser when rendered in the desktop shell", async () => {
  const { open } = mountPopup();
  vi.stubGlobal("splash", { isDesktop: true });
  await renderDrawer(job(1));
  const button = openButton();

  expect(button).toBeDisabled();
  fireEvent.click(button);
  fireEvent.focus(button.parentElement!);

  expect(await screen.findByRole("tooltip")).toHaveTextContent(t("jobDetail.riskbird.browserOnly"));
  expect(open).not.toHaveBeenCalled();
});

it("follows the last company after 300 ms and deduplicates matching URLs without focusing", async () => {
  vi.useFakeTimers();
  const { navigate, open, popup } = mountPopup();
  const view = await renderDrawer(job(1));
  fireEvent.click(openButton());

  await view.select(job(2, "Transient Studio"));
  tick(250);
  await view.select(job(3, REGISTERED_COMPANY));
  tick(299);
  expect(navigate).not.toHaveBeenCalled();
  tick(1);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(riskbirdUrl(REGISTERED_COMPANY));

  await view.select(job(4, ` ${REGISTERED_COMPANY} `));
  tick(300);
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledTimes(1);
  expect(popup.focus).not.toHaveBeenCalled();
});

it.each(["", "Truncated...", ANONYMOUS_COMPANY])(
  "cancels pending navigation and shows the skip message for an invalid company (%s)",
  async (company) => {
    vi.useFakeTimers();
    const { navigate, open } = mountPopup();
    const view = await renderDrawer(job(1));
    fireEvent.click(openButton());

    await view.select(job(2, "Transient Studio"));
    await view.select(job(3, company));
    tick(300);

    expect(screen.getByText(t("jobDetail.riskbird.skipped"))).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  },
);

it.each(["focus", "visibilitychange", "switch"])(
  "detects an externally closed popup on %s",
  async (signal) => {
    const { popup, open } = mountPopup();
    const view = await renderDrawer(job(1));
    fireEvent.click(openButton());
    popup.closed = true;

    if (signal === "switch") await view.select(job(2));
    else fireEvent(signal === "focus" ? window : document, new Event(signal));

    expect(openButton()).toBeEnabled();
    expect(open).toHaveBeenCalledTimes(1);
  },
);

it("brings the popup forward on demand and cancels pending navigation when closing", async () => {
  vi.useFakeTimers();
  const { popup, navigate } = mountPopup();
  const view = await renderDrawer(job(1));
  fireEvent.click(openButton());
  await view.select(job(2, "Transient Studio"));

  fireEvent.click(screen.getByRole("button", { name: t("jobDetail.riskbird.focus") }));
  expect(popup.focus).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: t("jobDetail.riskbird.close") }));
  tick(300);
  expect(popup.close).toHaveBeenCalledTimes(1);
  expect(openButton()).toBeEnabled();
  expect(navigate).not.toHaveBeenCalled();
});

it("leaves the popup open on drawer close or unmount and resumes on reopening", async () => {
  vi.useFakeTimers();
  const { open, navigate, popup } = mountPopup();
  const view = await renderDrawer(job(1));
  fireEvent.click(openButton());
  await view.select(job(2, "Transient Studio"));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  tick(300);
  expect(navigate).not.toHaveBeenCalled();

  await view.select(job(3, "Second Studio"));
  view.unmount();
  tick(300);
  expect(navigate).not.toHaveBeenCalled();
  expect(popup.close).not.toHaveBeenCalled();

  await renderDrawer(job(4, "Final Studio"));
  tick(300);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(riskbirdUrl("Final Studio"));
  expect(open).toHaveBeenCalledTimes(1);
});

it("pauses while the job tracker form replaces the drawer and resumes upon return", async () => {
  vi.useFakeTimers();
  const { open, navigate, popup } = mountPopup();
  const view = await renderDrawer(job(1));
  fireEvent.click(openButton());
  await view.select(job(2, "Tracked Studio"));
  fireEvent.click(screen.getByText(t("jobDetail.action.addTrack")));
  tick(300);
  expect(navigate).not.toHaveBeenCalled();
  expect(popup.close).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Back to detail" }));
  tick(300);
  expect(navigate).toHaveBeenCalledExactlyOnceWith(riskbirdUrl("Tracked Studio"));
  expect(open).toHaveBeenCalledTimes(1);
});

it("uses the same window name if a live popup refuses a location write", async () => {
  vi.useFakeTimers();
  const { open, navigate, popup } = mountPopup();
  navigate.mockImplementationOnce(() => {
    throw new DOMException("Location write denied", "SecurityError");
  });
  const view = await renderDrawer(job(1));
  fireEvent.click(openButton());
  await view.select(job(2, "Another Studio"));
  tick(300);

  expect(open).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenNthCalledWith(2, riskbirdUrl("Another Studio"), WINDOW_NAME);
  expect(popup.focus).not.toHaveBeenCalled();
});

it.each([REGISTERED_COMPANY, "Another Studio"])(
  "routes an ordinary company link click through the companion only while it is open (%s)",
  async (company) => {
    vi.useFakeTimers();
    const { open, popup, navigate } = mountPopup();
    const view = await renderDrawer(job(1));
    const defaultLink = screen.getByRole("link", { name: "Example Studio" });
    expect(defaultLink).toHaveAttribute("target", "_blank");
    expect(defaultLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(fireEvent.click(defaultLink)).toBe(true);

    fireEvent.click(openButton());
    await view.select(job(2, company));
    const link = screen.getByRole("link", { name: company });
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(popup.focus).not.toHaveBeenCalled();
    expect(fireEvent.click(link)).toBe(false);
    expect(popup.focus).toHaveBeenCalledTimes(1);
    tick(300);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(riskbirdUrl(company));
    expect(open).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: t("jobDetail.riskbird.close") }));
    expect(link).toHaveAttribute("target", "_blank");
    expect(fireEvent.click(link)).toBe(true);
  },
);

it("keeps the split-screen tip dismissed after the drawer remounts", async () => {
  mountPopup();
  const view = await renderDrawer(job(1));
  fireEvent.click(openButton());
  const dismiss = () => screen.queryByRole("button", { name: t("jobDetail.riskbird.dismissTip") });
  expect(dismiss()).toBeInTheDocument();
  fireEvent.click(dismiss()!);
  view.unmount();

  await renderDrawer(job(2));
  expect(dismiss()).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(t("jobDetail.riskbird.active"));
});
