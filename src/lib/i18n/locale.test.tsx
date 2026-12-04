// @vitest-environment jsdom
import { memo, useMemo } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { displayResourceLabel, getLocale, LOCALE_STORAGE_KEY, machineName, resourceName, restoreLocale, setResourceNames, setLocale, subscribeLocale, tr, trf } from "./index";
import { useLocale, useLocaleRevision } from "./use-locale";
import { useFactoryStore } from "@/store/factory-store";

beforeEach(() => {
  localStorage.clear();
  setResourceNames([]);
  setLocale("zh-CN");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLocale("zh-CN"); });

describe("设备语言", () => {
  it("资源名去除游戏格式代码，原始名称和未知控制文本不被改写", () => {
    const resource = { id: "gregtech:controller", displayName: "§l§8触手", localizedNames: { "en-US": "§l§8Indistinct Tentacle" } };
    expect(resourceName(resource)).toBe("触手");
    setLocale("en-US");
    expect(resourceName(resource)).toBe("Indistinct Tentacle");
    expect(resource.displayName).toBe("§l§8触手");
    expect(resourceName({ id: "test:unknown", displayName: "名字§z" })).toBe("名字§z");
  });
  it("默认简中，且翻译只替换固定文案", () => {
    expect(getLocale()).toBe("zh-CN");
    expect(tr("Settings")).toBe("设置");
    expect(trf`Close ${"My {0} 工厂"}`).toBe("关闭My {0} 工厂");
    expect(tr("unknown diagnostic detail")).toBe("unknown diagnostic detail");
  });

  it("切换语言立即重绘，但不编辑工程或求解状态", () => {
    function Label() { useLocale(); return <p>{tr("Settings")}</p>; }
    const before = useFactoryStore.getState();
    const changed = vi.fn();
    const unsubscribe = useFactoryStore.subscribe(changed);
    const view = render(<Label />);
    expect(view.container.textContent).toBe("设置");
    act(() => setLocale("en-US"));
    expect(view.container.textContent).toBe("Settings");
    expect(document.documentElement.lang).toBe("en-US");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en-US");
    expect(useFactoryStore.getState()).toBe(before);
    expect(changed).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("同一语言下的新资源元数据会重绘已挂载的 memo 消费者", () => {
    const resource = { id: "oxygen", kind: "fluid", displayName: "Oxygen" };
    const Label = memo(function Label() { const revision = useLocaleRevision(); const name = useMemo(() => resourceName(resource), [revision]); return <p>{name}</p>; });
    const view = render(<Label />);
    expect(view.container.textContent).toBe("Oxygen");
    act(() => setResourceNames([{ ...resource, displayName: "氧气" }]));
    expect(view.container.textContent).toBe("氧气");
    expect(getLocale()).toBe("zh-CN");
  });

  it("仅恢复已知的设备偏好，未知值保持默认", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "unknown");
    restoreLocale();
    expect(getLocale()).toBe("zh-CN");
    localStorage.setItem(LOCALE_STORAGE_KEY, "en-US");
    restoreLocale();
    expect(getLocale()).toBe("en-US");
  });

  it("存储被禁用时仍可切换并取消订阅", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocale(listener);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    setLocale("en-US");
    expect(tr("Settings")).toBe("Settings");
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    setLocale("zh-CN");
    expect(listener).toHaveBeenCalledOnce();
  });
});

describe("资源与机器的显示边界", () => {
  it("使用实际双语名，缺英文时保留原始导出名", () => {
    const bilingual = { id: "minecraft:iron_ingot", kind: "item" as const, displayName: "铁锭", localizedNames: { "zh-CN": "铁锭", "en-US": "Iron Ingot" } };
    expect(displayResourceLabel(bilingual)).toBe("铁锭");
    setLocale("en-US");
    expect(resourceName(bilingual)).toBe("Iron Ingot");
    expect(displayResourceLabel(bilingual)).toBe("Iron Ingot");
    expect(resourceName({ id: "oxygen", displayName: "氧气" })).toBe("氧气");
  });

  it("抽屉节点 ID 不会覆盖其资源 ID 或资源元数据", () => {
    const storage = { id: "drawer-node", resourceId: "oxygen", kind: "fluid" };
    expect(resourceName(storage)).toBe("oxygen");
    setResourceNames([{ id: "oxygen", kind: "fluid", displayName: "氧气" }]);
    expect(resourceName(storage)).toBe("氧气");
  });

  it("隐藏不适合展示的 canonical key，保留可读的英文机器名", () => {
    const machine = { machineType: "machine:gregtech:gt.blockmachines@1", machineDisplayName: "卷板机" };
    setLocale("en-US");
    expect(machineName(machine)).toBe("卷板机");
    expect(machineName({ machineType: "Bending Machine", machineDisplayName: "卷板机" })).toBe("Bending Machine");
    setLocale("zh-CN");
    expect(machineName({ machineType: "Bending Machine", machineDisplayName: "卷板机" })).toBe("卷板机");
  });
});
