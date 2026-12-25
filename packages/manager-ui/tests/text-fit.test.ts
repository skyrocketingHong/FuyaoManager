import { test } from "vitest";
import assert from "node:assert/strict";
import { boundedLabel, fitMiddle, previewText } from "../src/components/textFit";

const length = (value: string) => value.length;

test("标识按可用宽度保留尾号、版本和完整校验分组", () => {
  assert.equal(fitMiddle("短名", 2, length), "短名");
  assert.match(fitMiddle("INV-2026-10-0425", 9, length), /0425$/);
  assert.match(fitMiddle("INV-2026-10-0431", 9, length), /0431$/);
  for (const version of ["v2", "v3"]) {
    const file = fitMiddle("Report-" + version + "-final.pdf", 10, length);
    assert.ok(file.includes(version) && file.endsWith(".pdf") && file.length <= 10);
  }
  assert.ok(fitMiddle("/very/long/common/path/end/File.txt", 14, length).endsWith("end/File.txt"));
  assert.ok(fitMiddle("long.account@example.com", 14, length).endsWith("@example.com"));
  assert.equal(fitMiddle("0123456789abcdef", 11, length, true), "0123…cdef");
  assert.equal(fitMiddle("0123456789abcdef", 8, length, true), "");
  assert.equal(fitMiddle("1111-2222-3333-4444", 10, length, true), "1111…4444");
});

test("展示与消息限长都不能切开字素或修改可容纳的原文", () => {
  for (const cluster of ["👩‍🔧", "👨‍👩‍👧‍👦", "é", "🇨🇳", "✍🏽"]) {
    const value = "左" + cluster + "右";
    assert.equal(boundedLabel(value, value.length), value);
    assert.equal(boundedLabel(value, 3), "左…右");
    assert.equal(previewText(value, 3), "左…");
    assert.equal(fitMiddle(value, 3, length), "左…右");
  }
});
