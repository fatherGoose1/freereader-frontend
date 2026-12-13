import assert from "node:assert/strict";
import test from "node:test";
import { christmasOfferLive, offerCountdown } from "./christmasOffer";

test("Christmas trials can be claimed through the last second of December 31 Pacific", () => {
  const end = Date.parse("2027-01-01T08:00:00Z");
  assert.equal(christmasOfferLive(end - 1), true);
  assert.equal(christmasOfferLive(end), false);
  assert.equal(offerCountdown(end - 90_061_000), "1d 01h 01m 01s");
  assert.equal(offerCountdown(end), "0d 00h 00m 00s");
  assert.equal(offerCountdown(end + 1_000), "0d 00h 00m 00s");
});
