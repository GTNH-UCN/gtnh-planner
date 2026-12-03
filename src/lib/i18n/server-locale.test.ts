import { expect, it } from "vitest";
import { getLocale, setLocale, tr } from "./index";

it("服务端始终输出确定的简体中文快照，不共享客户端偏好", () => {
  expect(getLocale()).toBe("zh-CN");
  setLocale("en-US");
  expect(getLocale()).toBe("zh-CN");
  expect(tr("Settings")).toBe("设置");
});
