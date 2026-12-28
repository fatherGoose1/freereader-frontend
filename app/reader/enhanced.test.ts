import assert from "node:assert/strict";
import test from "node:test";
import { PLAN_SHARE, enhancedPerMonthLabel, enhancedTotalLabel, ENHANCED_FEATURES, isEnhancedPlan } from "./enhanced";

test("plan badges match iOS and the equivalent price reflects the configured annual amount", () => {
  assert.deepEqual(PLAN_SHARE, { yearly: 63, monthly: 37 });
  assert.equal(enhancedPerMonthLabel(4000, "yearly"), "$3.33");
  assert.equal(enhancedTotalLabel(4000), "$40");
  assert.equal(enhancedTotalLabel(500), "$5");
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
