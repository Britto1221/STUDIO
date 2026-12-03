import { describe, expect, it } from "vitest";
import {
  buildStarterTasks, computeProgress, daysLeftLabel, groupByDate, groupByStage, monthGrid,
  parseSpecValue, slugifyKey, STARTER_TEMPLATES, hexColours,
} from "@/features/projects/helpers";

describe("computeProgress", () => {
  it("is zero with no tasks", () => expect(computeProgress([])).toEqual({ done: 0, total: 0, pct: 0 }));
  it("counts done tasks", () => expect(computeProgress([{ status: "done" }, { status: "todo" }, { status: "doing" }])).toEqual({ done: 1, total: 3, pct: 33 }));
});

describe("slugifyKey", () => {
  it("slugifies labels", () => expect(slugifyKey("Floor-to-floor height")).toBe("floor_to_floor_height"));
  it("matches the DB key rule", () => expect(slugifyKey("  Café  Façade!! ")).toMatch(/^[a-z0-9_.-]{1,80}$/));
  it("falls back", () => expect(slugifyKey("???")).toBe("spec"));
  it("caps length", () => expect(slugifyKey("a".repeat(200)).length).toBe(80));
});

describe("parseSpecValue / hexColours", () => {
  it("parses numbers", () => expect(parseSpecValue(" 3.5 ")).toBe(3.5));
  it("keeps text", () => expect(parseSpecValue("40 x 25")).toBe("40 x 25"));
  it("finds hex", () => expect(hexColours("#4f5d43, #FFF and red")).toEqual(["#4f5d43", "#FFF"]));
});

describe("buildStarterTasks", () => {
  it("returns only selected stages in template order with positions", () => {
    const t = buildStarterTasks(["Zoning", "Design brief"], 10);
    expect(t[0].stage).toBe("Design brief");
    expect(t.map((x) => x.position)).toEqual(t.map((_, i) => 10 + i));
    expect(new Set(t.map((x) => x.stage))).toEqual(new Set(["Design brief", "Zoning"]));
  });
  it("covers every template", () => expect(buildStarterTasks(STARTER_TEMPLATES.map((s) => s.stage)).length).toBe(STARTER_TEMPLATES.reduce((n, s) => n + s.tasks.length, 0)));
  it("ignores unknown stages", () => expect(buildStarterTasks(["nope"])).toEqual([]));
});

describe("groupByStage", () => {
  it("orders by template, drops subtasks, puts unstaged last", () => {
    const g = groupByStage([
      { id: "1", parent_id: null, stage: null, position: 0 },
      { id: "2", parent_id: null, stage: "Zoning", position: 1 },
      { id: "3", parent_id: null, stage: "Site analysis", position: 2 },
      { id: "4", parent_id: "3", stage: "Site analysis", position: 3 },
    ]);
    expect(g.map((x) => x.stage)).toEqual(["Site analysis", "Zoning", ""]);
    expect(g[0].items).toHaveLength(1);
  });
});

describe("groupByDate", () => {
  it("buckets by distance", () => {
    const g = groupByDate(
      ["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-20"].map((due_date) => ({ due_date })),
      "2026-12-03",
    );
    expect(g.overdue).toHaveLength(1);
    expect(g.today).toHaveLength(1);
    expect(g.week).toHaveLength(1);
    expect(g.later).toHaveLength(1);
  });
});

describe("monthGrid / daysLeftLabel", () => {
  it("starts on Monday and covers the month", () => {
    const g = monthGrid(2026, 11); // December 2026 starts on Tuesday
    expect(g[0][0]).toBe("2026-11-30");
    expect(g.flat()).toContain("2026-12-31");
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it("labels", () => {
    expect(daysLeftLabel(0)).toBe("Due today");
    expect(daysLeftLabel(5)).toBe("5 days left");
    expect(daysLeftLabel(-2)).toBe("2 days overdue");
  });
});
