// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createNewProject } from "@/examples/empty-project";
import { createDesign } from "@/lib/designs/design-library";
import { setLocale } from "@/lib/i18n";
import { useDesignStore } from "@/store/design-store";
import { useFactoryStore } from "@/store/factory-store";
import { WelcomePage } from "./WelcomePage";

vi.mock("./WelcomeBackdrop", () => ({ WelcomeBackdrop: () => null }));
vi.mock("@/lib/community/client", () => ({ listCommunityPlans: async () => ({ plans: [] }) }));

afterEach(() => {
  cleanup();
  useDesignStore.setState(useDesignStore.getInitialState(), true);
  useFactoryStore.setState(useFactoryStore.getInitialState(), true);
});

it.each([
  ["未命名设计", "zh-CN", 0],
  ["未命名设计", "en-US", 0],
  ["Untitled design", "zh-CN", 0],
  ["炼油厂", "zh-CN", 1],
] as const)("欢迎页新建计划时按实际内容和已保存的默认名复用空白页（%s，%s）", async (name, locale, created) => {
  setLocale(locale);
  const project = createNewProject();
  const current = createDesign(project, name);
  const addDesign = vi.fn();
  useFactoryStore.setState({ project });
  useDesignStore.setState({ designs: [current], activeDesignId: current.id, isHydrated: true, addDesign });
  render(<WelcomePage />);
  fireEvent.click(await screen.findByRole("button", { name: locale === "zh-CN" ? "新建计划" : "New design" }));
  expect(addDesign).toHaveBeenCalledTimes(created);
});
