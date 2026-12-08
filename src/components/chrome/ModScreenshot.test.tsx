// @vitest-environment jsdom
import { setLocale } from "@/lib/i18n";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FLOW_IMAGE_EXPORT_COMPLETE_EVENT, FLOW_IMAGE_EXPORT_EVENT } from "@/lib/import-export/plan-image";
import { useDesignStore } from "@/store/design-store";
import { getTextureRevision, selectItemTextures, setTextureDataset } from "@/lib/textures/texture-pack";
import { ModScreenshot } from "./ModScreenshot";

vi.mock("@/lib/compact-view", () => ({ isCompactViewport: () => false }));

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => undefined;
  // jsdom has no layout: the well measures as the mod's (1200 x 720 box less its column).
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 900 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
});

const asked: Array<{ cardDetail: string; hideAnnotations: boolean }> = [];
const onExport = (event: Event) => {
  const detail = (event as CustomEvent).detail as { requestId: string; cardDetail: string; hideAnnotations: boolean };
  asked.push({ cardDetail: detail.cardDetail, hideAnnotations: detail.hideAnnotations });
  queueMicrotask(() =>
    window.dispatchEvent(
      new CustomEvent(FLOW_IMAGE_EXPORT_COMPLETE_EVENT, {
        detail: {
          requestId: detail.requestId,
          capture: {
            kind: "png",
            blob: new Blob(["x"], { type: "image/png" }),
            width: 1260,
            height: 628,
            pixelRatio: 2,
            viewport: { x: 0, y: 0, zoom: 1 },
            occlusionRects: [],
          },
        },
      }),
    ),
  );
};

beforeEach(() => {
  asked.length = 0;
  useDesignStore.setState({ designs: [], activeDesignId: undefined });
  window.addEventListener(FLOW_IMAGE_EXPORT_EVENT, onExport);
});
afterEach(() => {
  window.removeEventListener(FLOW_IMAGE_EXPORT_EVENT, onExport);
  cleanup();
});

describe("the screenshot box", () => {
  it("shows the picture as it will come out, its size in pixels, and the mod's choices: Cards, Plan name, Inputs and outputs", async () => {
    render(<ModScreenshot onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Screenshot" })).toBeTruthy();
    await waitFor(() => expect(document.querySelector(".mshot-size")?.textContent).toBe("2,520 x 1,256 pixels"));
    expect(asked[0]).toEqual({ cardDetail: "full", hideAnnotations: false });
    expect([...document.querySelectorAll('[aria-label="Cards"] .ms-choice')].map((element) => element.textContent)).toEqual(["Detailed", "Simple"]);
    expect(screen.getByRole("switch", { name: "Plan name" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("switch", { name: "Inputs and outputs" }).getAttribute("aria-checked")).toBe("false");
    // By default it is the plan and nothing else, with the mark every picture carries.
    expect(document.querySelector(".mshot-mark")?.textContent).toBe("GTNH Planner");
  });

  it("Simple takes the zoomed-out look and the picture is taken again", async () => {
    render(<ModScreenshot onClose={vi.fn()} />);
    await waitFor(() => expect(asked).toHaveLength(1));
    await act(async () => {
      fireEvent.click(screen.getByText("Simple"));
    });
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(asked[1].cardDetail).toBe("glance");
  });

  it("设置切换后重新生成已打开的截图预览", async () => {
    const baselineId = "local-2.9.2";
    const baselineChecksum = "a".repeat(64);
    const revision = "b".repeat(64);
    const manifest = {
      schemaVersion: 1,
      baselineId,
      baselineChecksum,
      legacyId: "local-2.9.2-personal-v1",
      revision,
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      Response.json(url.endsWith("manifest.json") ? manifest : {}),
    ));
    const revisions: string[] = [];
    const onCapture = () => revisions.push(getTextureRevision());
    window.addEventListener(FLOW_IMAGE_EXPORT_EVENT, onCapture);
    try {
      act(() => setTextureDataset({ id: baselineId, checksumSha256: baselineChecksum }));
      render(<ModScreenshot onClose={vi.fn()} />);
      await waitFor(() => expect(revisions).toContain(getTextureRevision()));
      const originalPreview = getTextureRevision();
      await act(async () => selectItemTextures("modernity"));
      await waitFor(() => {
        expect(getTextureRevision()).not.toBe(originalPreview);
        expect(revisions).toContain(getTextureRevision());
      });
      await waitFor(() => expect(document.querySelector(".mshot-key[data-save]")?.hasAttribute("data-off")).toBe(false));
    } finally {
      cleanup();
      selectItemTextures("original");
      setTextureDataset(undefined);
      window.removeEventListener(FLOW_IMAGE_EXPORT_EVENT, onCapture);
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["The board could not be captured.", "无法截取画布。"],
    ["Renderer failed: canvas 42", "Renderer failed: canvas 42"],
  ])("截图错误显示时翻译，未知错误保留原文：%s", async (error, chinese) => {
    window.removeEventListener(FLOW_IMAGE_EXPORT_EVENT, onExport);
    const failExport = vi.fn((event: Event) => {
      const { requestId } = (event as CustomEvent<{ requestId: string }>).detail;
      queueMicrotask(() => window.dispatchEvent(new CustomEvent(FLOW_IMAGE_EXPORT_COMPLETE_EVENT, {
        detail: { requestId, error },
      })));
    });
    window.addEventListener(FLOW_IMAGE_EXPORT_EVENT, failExport);
    try {
      render(<ModScreenshot onClose={vi.fn()} />);
      await waitFor(() => expect(screen.getByText(error)).toBeTruthy(), { timeout: 3000 });
      const attempts = failExport.mock.calls.length;
      act(() => setLocale("zh-CN"));
      expect(screen.getByText(chinese)).toBeTruthy();
      act(() => setLocale("en-US"));
      expect(screen.getByText(error)).toBeTruthy();
      expect(failExport).toHaveBeenCalledTimes(attempts);
    } finally {
      window.removeEventListener(FLOW_IMAGE_EXPORT_EVENT, failExport);
    }
  });

  it("Copy and Save wait for the picture, and Escape closes the box", async () => {
    const onClose = vi.fn();
    render(<ModScreenshot onClose={onClose} />);
    await waitFor(() => expect(document.querySelector('.mshot-key[data-save]')?.hasAttribute("data-off")).toBe(false));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

// 既有交互测试固定英文；默认简中与切换行为由 i18n 测试单独覆盖。
beforeEach(() => setLocale("en-US"));
afterEach(() => setLocale("zh-CN"));
