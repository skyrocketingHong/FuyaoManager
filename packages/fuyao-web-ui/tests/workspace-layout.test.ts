import { test } from "vitest";
import assert from 'node:assert/strict';
import { cardRows } from '../src/layout/workspaceLayout';

test('卡片向上占用完整格子，边界内容不会被截断', () => {
  assert.equal(cardRows(180), 2);
  assert.equal(cardRows(181), 3);
  assert.equal(cardRows(276), 3);
  assert.equal(cardRows(277), 4);
  for (const height of [42, 180, 270, 391, 1000, 6000]) {
    const rows = cardRows(height);
    assert.ok(rows * 84 + (rows - 1) * 12 >= height);
  }
});
test('卡片高度缩回后释放多余格子，不继承旧内容高度', () => {
  assert.equal(cardRows(800), 9);
  assert.equal(cardRows(180), 2);
  assert.equal(cardRows(Number.NaN), 2);
});
