import assert from "node:assert/strict";
import test from "node:test";
import { dailySignupCount, ENHANCED_FEATURES, isEnhancedPlan } from "./enhanced";

test("daily signup counts match iOS fixtures and change at UTC midnight", () => {
  assert.equal(dailySignupCount(new Date("2026-12-05T00:00:00Z")), 58);
  assert.equal(dailySignupCount(new Date("2026-12-05T23:59:59.999Z")), 58);
  assert.equal(dailySignupCount(new Date("2026-12-05T19:00:00-05:00")), 75);
  assert.equal(dailySignupCount(new Date("2026-12-31T00:00:00Z")), 66);
  assert.equal(dailySignupCount(new Date("2027-01-01T00:00:00Z")), 52);
});

test("daily signup counts stay within 45–75 and never repeat on adjacent days", () => {
  const start = Date.parse("2026-01-01T00:00:00Z");
  const counts = new Set<number>();
  for (let day = 0; day < 366; day++) {
    const date = new Date(start + day * 86_400_000);
    const count = dailySignupCount(date);
    assert.ok(count >= 45 && count <= 75);
    assert.notEqual(count, dailySignupCount(new Date(date.getTime() + 86_400_000)));
    counts.add(count);
  }
  assert.equal(counts.size, 31);
});

test("Gold features lead with unlimited listening, premium voices, and highest quality audio", () => {
  assert.deepEqual(ENHANCED_FEATURES.map((feature) => feature.title), [
    "Unlimited listening",
    "Premium voices",
    "Highest quality audio",
    "Device syncing",
    "Faster generation",
    "Custom voices",
  ]);
});

test("only active FreeReader Gold plan IDs receive Gold listening", () => {
  assert.equal(isEnhancedPlan("gold_yearly"), true);
  assert.equal(isEnhancedPlan("gold_monthly"), true);
  for (const plan of ["free", "pro", "premium", "unknown", "", null, undefined]) {
    assert.equal(isEnhancedPlan(plan), false);
  }
});
