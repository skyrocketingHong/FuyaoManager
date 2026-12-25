import { test } from "vitest";
import assert from "node:assert/strict";
import { feedbackPresentation } from "../src/components/feedbackPolicy";

test("transient success and information use messages; persistent or risky feedback remains a notification", () => {
  assert.equal(feedbackPresentation({ level: "success" }), "message");
  assert.equal(feedbackPresentation({ level: "info" }), "message");
  assert.equal(feedbackPresentation({ level: "info", persistent: true }), "notification");
  assert.equal(feedbackPresentation({ level: "warning" }), "notification");
  assert.equal(feedbackPresentation({ level: "error" }), "notification");
});
