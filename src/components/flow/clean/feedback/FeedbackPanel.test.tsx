// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { useFactoryStore } from "@/store/factory-store";
import { FeedbackPanel } from "./FeedbackPanel";

beforeEach(() => {
  setLocale("zh-CN");
  useFactoryStore.setState({ project: { ...useFactoryStore.getState().project, nodes: [] } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); setLocale("zh-CN"); });

const errorLine = () => document.querySelector(".fb-where")?.textContent;

describe("反馈错误展示", () => {
  it("空输入提示支持双向语言切换，不提交反馈", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<FeedbackPanel onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    expect(errorLine()).toBe("请先写下反馈内容");
    act(() => setLocale("en-US"));
    expect(errorLine()).toBe("Write a line about it first");
    act(() => setLocale("zh-CN"));
    expect(errorLine()).toBe("请先写下反馈内容");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [{ error: "Reports can't be sent yet." }, "反馈功能暂不可用。", "Reports can't be sent yet."],
    [{ error: "Unknown backend detail: 原始内容" }, "Unknown backend detail: 原始内容", "Unknown backend detail: 原始内容"],
    [{ error: "__proto__" }, "__proto__", "__proto__"],
    [{ error: "constructor" }, "constructor", "constructor"],
    [{}, "服务器返回状态码 503", "The site answered 503"],
  ])("发送失败保留原始状态及玩家输入，仅翻译已知文案", async (body, chinese, english) => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => body });
    vi.stubGlobal("fetch", fetch);
    render(<FeedbackPanel onClose={() => undefined} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "My 原始反馈\nsecond line" } });
    const before = useFactoryStore.getState();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "发送" })));
    expect(errorLine()).toBe(`发送失败：${chinese}`);
    act(() => setLocale("en-US"));
    expect(errorLine()).toBe(`Couldn't send it: ${english}`);
    act(() => setLocale("zh-CN"));
    expect(errorLine()).toBe(`发送失败：${chinese}`);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("My 原始反馈\nsecond line");
    expect(JSON.parse(fetch.mock.calls[0][1].body).description).toBe("My 原始反馈\nsecond line");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(useFactoryStore.getState()).toBe(before);
  });

  it.each([
    [new Error("Failed to fetch"), "连接失败，请检查网络后重试。", "Failed to fetch"],
    [undefined, "未收到响应", "no answer"],
  ])("网络失败和未知抛出值显示可切换的错误文案", async (failure, chinese, english) => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));
    render(<FeedbackPanel onClose={() => undefined} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "A report" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "发送" })));
    expect(errorLine()).toBe(`发送失败：${chinese}`);
    act(() => setLocale("en-US"));
    expect(errorLine()).toBe(`Couldn't send it: ${english}`);
  });
});
