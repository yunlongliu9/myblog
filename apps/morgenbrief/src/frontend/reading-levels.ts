import type { Level } from "../shared/edition.js";

export const levelHelp = {
  A1: "短句速读 · 谁做了什么，结果如何",
  A2: "补充背景 · 时间、对象和简单对比",
  B1: "解释原因 · 方法、过程和具体例子",
  B2: "展开证据 · 数据、因果与实际影响",
  C1: "深入分析 · 假设、局限与其他解释"
} satisfies Record<Level, string>;

export function isReadingLevel(value: unknown): value is Level {
  return typeof value === "string" && Object.hasOwn(levelHelp, value);
}
