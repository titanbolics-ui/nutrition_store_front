import { test } from "node:test"
import assert from "node:assert/strict"
import {
  amountToSend,
  cashAppBuyAmount,
  formatCountdown,
  isLive,
  isPartial,
} from "./btcpay.ts"

test("isLive: polling only while waiting or confirming", () => {
  assert.equal(isLive("new"), true)
  assert.equal(isLive("detected"), true)
  for (const s of ["paid", "expired", "paid_late", "invalid", undefined] as const) {
    assert.equal(isLive(s), false)
  }
})

test("isPartial / amountToSend: remaining amount after a partial payment", () => {
  const full = { btc_amount: "0.0054312", btc_due: "0.0054312" }
  const partial = { btc_amount: "0.0054312", btc_due: "0.0012" }
  assert.equal(isPartial(full), false)
  assert.equal(amountToSend(full), "0.0054312")
  assert.equal(isPartial(partial), true)
  assert.equal(amountToSend(partial), "0.0012")
  assert.equal(isPartial({ btc_amount: "0.0054312", btc_due: "0" }), false)
  assert.equal(isPartial({ btc_amount: null, btc_due: null }), false)
})

test("formatCountdown: mm:ss, clamps at zero, null without a deadline", () => {
  const now = Date.parse("2026-12-27T18:00:00Z")
  assert.equal(formatCountdown("2026-12-27T18:42:10Z", now), "42:10")
  assert.equal(formatCountdown("2026-12-27T19:00:00Z", now), "60:00")
  assert.equal(formatCountdown("2026-12-27T17:59:00Z", now), "00:00")
  assert.equal(formatCountdown(null, now), null)
  assert.equal(formatCountdown("not a date", now), null)
})

test("cashAppBuyAmount: +2% rounded up to whole dollars", () => {
  assert.equal(cashAppBuyAmount(512.4), 523)
  assert.equal(cashAppBuyAmount(100), 102)
  assert.equal(cashAppBuyAmount(5), 6)
})
