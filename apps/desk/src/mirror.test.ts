import type { Task } from "@spot/core";
import { describe, expect, it } from "vitest";
import { Mirror } from "./mirror.ts";

const task = (id: string, to: string, updatedAt = "2026-12-03T10:00:00.000Z"): Task => ({
  id,
  from: "cleo",
  to,
  title: `Task ${id}`,
  prompt: "",
  done: { text: "It is done.", proofs: [] },
  files: [],
  status: "waiting",
  needs: null,
  runPrompt: null,
  result: null,
  costUsd: null,
  events: [],
  via: [],
  review: false,
  createdAt: updatedAt,
  updatedAt,
});

describe("the mirror", () => {
  it("lets a task go, once (a task I passed on)", () => {
    const mirror = new Mirror();
    mirror.putTask(task("a", "ash"));
    expect(mirror.inbox("ash").map((t) => t.id)).toEqual(["a"]);
    expect(mirror.dropTask("a")).toBe(true);
    expect(mirror.dropTask("a")).toBe(false);
    expect(mirror.task("a")).toBeNull();
    expect(mirror.inbox("ash")).toEqual([]);
  });

  it("keeps only the tasks the hub lists when the link connects", () => {
    const mirror = new Mirror();
    for (const id of ["a", "b", "c"]) mirror.putTask(task(id, "ash"));
    mirror.keepTasks(["c", "a", "z"]);
    expect(
      mirror
        .tasks()
        .map((t) => t.id)
        .sort(),
    ).toEqual(["a", "c"]);
  });
});
