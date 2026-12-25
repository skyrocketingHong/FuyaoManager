import { test } from "vitest";
import assert from "node:assert/strict";
import { statusCapsuleStage, type CapsuleProgress } from "../src/operationbar/statusCapsuleStage";

test("胶囊仅在收到成功且达到全进度后显示确认态", () => {
  const activity: CapsuleProgress = { title: "巡检", status: "巡检中", tone: "info", progress: 40 };
  assert.equal(statusCapsuleStage(undefined), "compact");
  assert.equal(statusCapsuleStage(activity), "active");
  assert.equal(statusCapsuleStage({ ...activity, progress: 100 }), "active");
  assert.equal(statusCapsuleStage({ ...activity, tone: "success", progress: 99 }), "status");
  assert.equal(statusCapsuleStage({ ...activity, tone: "success", progress: 100 }), "confirmed");
  assert.equal(statusCapsuleStage({ ...activity, tone: "warning", progress: 100 }), "status");
  assert.equal(statusCapsuleStage({ ...activity, tone: "danger", progress: 100 }), "status");
});
