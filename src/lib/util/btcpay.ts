// BTCPay invoice shapes returned by the backend
// GET|POST /store/orders/:id/btcpay-invoice (see backend src/utils/btcpay-invoice.ts).

export type BtcpayStatus =
  | "new"
  | "detected"
  | "paid"
  | "expired"
  | "paid_late"
  | "invalid"

export type BtcpayInvoice = {
  status: BtcpayStatus
  usd_amount: number
  currency: string
  btc_amount: string | null
  btc_due: string | null
  address: string | null
  payment_link: string | null
  expires_at: string | null
  checkout_link: string | null
}

export type BtcpayInvoiceResponse =
  | { enabled: false }
  | {
      enabled: true
      state: "ok" | "paid" | "unsupported" | "canceled"
      invoice: BtcpayInvoice | null
    }

/** Statuses the order page keeps polling for. */
export function isLive(status: BtcpayStatus | undefined): boolean {
  return status === "new" || status === "detected"
}

/** Customer already sent part of it — show the remaining amount, not the total. */
export function isPartial(invoice: Pick<BtcpayInvoice, "btc_amount" | "btc_due">): boolean {
  const total = Number(invoice.btc_amount)
  const due = Number(invoice.btc_due)
  return Number.isFinite(total) && Number.isFinite(due) && due > 0 && due < total
}

/** The BTC amount to copy: what is still due. */
export function amountToSend(invoice: Pick<BtcpayInvoice, "btc_amount" | "btc_due">): string {
  return (isPartial(invoice) ? invoice.btc_due : invoice.btc_amount) ?? ""
}

/** "mm:ss" until expiry, "00:00" once passed, null without a deadline. */
export function formatCountdown(expiresAt: string | null, now: number): string | null {
  if (!expiresAt) return null
  const ms = Date.parse(expiresAt) - now
  if (Number.isNaN(ms)) return null
  const total = Math.max(0, Math.floor(ms / 1000))
  const mm = String(Math.floor(total / 60)).padStart(2, "0")
  const ss = String(total % 60).padStart(2, "0")
  return `${mm}:${ss}`
}

/**
 * How much BTC to buy in Cash App: the order amount + 2% for Cash App's spread,
 * rounded up to whole dollars, so the purchase covers the exact BTC amount.
 */
export function cashAppBuyAmount(usd: number): number {
  return Math.ceil(usd * 1.02)
}
