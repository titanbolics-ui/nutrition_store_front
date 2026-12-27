"use client"

import { HttpTypes } from "@medusajs/types"
import { getBtcpayInvoice, openBtcpayInvoice } from "@lib/data/orders"
import {
  amountToSend,
  BtcpayInvoice as Invoice,
  BtcpayInvoiceResponse,
  cashAppBuyAmount,
  formatCountdown,
  isLive,
  isPartial,
} from "@lib/util/btcpay"
import { convertToLocale } from "@lib/util/money"
import { CopyButton } from "@modules/order/components/payment-instructions/copy-button"
import {
  AlertCircle,
  Bitcoin,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Wallet,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { QRCodeSVG } from "qrcode.react"
import { ReactNode, useCallback, useEffect, useState } from "react"

type Props = {
  order: HttpTypes.StoreOrder
  variant: "crypto" | "cash-app"
  // static instructions — shown when BTCPay is off, the order isn't eligible
  // (order-edit top-up) or the invoice can't be opened
  fallback: ReactNode
}

const POLL_MS = 10_000

type Phase = "loading" | "fallback" | "ready" | "paid"

function phaseFor(res: BtcpayInvoiceResponse | null): { phase: Phase; invoice: Invoice | null } {
  if (!res || !res.enabled) return { phase: "fallback", invoice: null }
  if (res.invoice) return { phase: "ready", invoice: res.invoice }
  // captured manually by the admin before any invoice existed
  if (res.state === "paid") return { phase: "paid", invoice: null }
  return { phase: "fallback", invoice: null }
}

export default function BtcpayInvoice({ order, variant, fallback }: Props) {
  const router = useRouter()
  const [phase, setPhase] = useState<Phase>("loading")
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [renewing, setRenewing] = useState(false)

  const apply = useCallback(
    (res: BtcpayInvoiceResponse | null, { keepOnError }: { keepOnError: boolean }) => {
      // a failed poll keeps the invoice on screen; only the first load falls back
      if (!res && keepOnError) return
      const next = phaseFor(res)
      setPhase(next.phase)
      setInvoice(next.invoice)
      if (next.invoice?.status === "paid") router.refresh()
    },
    [router]
  )

  useEffect(() => {
    let alive = true
    openBtcpayInvoice(order.id).then((res) => {
      if (alive) apply(res, { keepOnError: false })
    })
    return () => {
      alive = false
    }
  }, [order.id, apply])

  const status = invoice?.status

  // poll while the customer can still pay or the payment is confirming
  useEffect(() => {
    if (!isLive(status)) return
    const id = setInterval(() => {
      if (document.hidden) return
      getBtcpayInvoice(order.id).then((res) => apply(res, { keepOnError: true }))
    }, POLL_MS)
    return () => clearInterval(id)
  }, [status, order.id, apply])

  // countdown tick
  useEffect(() => {
    if (status !== "new") return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [status])

  const renew = async () => {
    setRenewing(true)
    apply(await openBtcpayInvoice(order.id), { keepOnError: true })
    setRenewing(false)
  }

  if (phase === "loading") return <Skeleton />
  if (phase === "fallback") return <>{fallback}</>
  if (phase === "paid" || !invoice) return <StatusLine status="paid" />

  const usd = convertToLocale({
    amount: invoice.usd_amount,
    currency_code: invoice.currency || order.currency_code,
  })
  const countdown = formatCountdown(invoice.expires_at, now)
  const canPay = invoice.status === "new" && !!invoice.address
  const sendAmount = amountToSend(invoice)

  return (
    <section
      className="rounded-2xl border border-[#252A31] bg-[#14171C] overflow-hidden"
      aria-label="Bitcoin payment"
      data-testid="btcpay-invoice"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#252A31]">
        <div className="flex items-center gap-2 min-w-0">
          <Bitcoin className="w-5 h-5 text-[#b8ff2b] shrink-0" aria-hidden />
          <h3 className="text-base font-bold text-white truncate">
            {variant === "cash-app" ? "Pay with Cash App" : "Pay in Bitcoin"}
          </h3>
        </div>
        <span className="text-lg font-bold text-[#b8ff2b] shrink-0">{usd}</span>
      </div>

      <div className="p-4 flex flex-col gap-4">
        {canPay && countdown && (
          <p className="flex items-center gap-2 text-sm text-[#8A9199]">
            <Clock className="w-4 h-4" aria-hidden />
            Price locked for{" "}
            <span className="font-mono font-semibold text-white tabular-nums">{countdown}</span>
          </p>
        )}

        {canPay && (
          <div className="flex flex-col small:flex-row gap-4">
            <div className="flex-1 min-w-0 flex flex-col gap-3">
              <Field
                step={1}
                label={isPartial(invoice) ? "Remaining amount (exact)" : "Amount (exact)"}
                copy={sendAmount}
              >
                <span className="font-mono text-xl font-bold text-[#b8ff2b] break-all">
                  {sendAmount} BTC
                </span>
                <span className="block text-xs text-[#8A9199] mt-0.5">≈ {usd}</span>
              </Field>

              <Field step={2} label="Bitcoin address" copy={invoice.address!}>
                <code className="font-mono text-sm text-white break-all leading-relaxed">
                  {invoice.address}
                </code>
              </Field>

              {variant === "crypto" && invoice.payment_link && (
                <a
                  href={invoice.payment_link}
                  className="small:hidden flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#b8ff2b] text-black font-bold text-sm"
                >
                  <Wallet className="w-4 h-4" aria-hidden />
                  Open in wallet app
                </a>
              )}
            </div>

            {invoice.payment_link && (
              <div className="hidden small:flex flex-col items-center gap-2 shrink-0">
                <div className="rounded-xl bg-white p-3">
                  <QRCodeSVG value={invoice.payment_link} size={168} />
                </div>
                <span className="text-xs text-[#8A9199]">Scan with your wallet</span>
              </div>
            )}
          </div>
        )}

        {canPay && variant === "cash-app" && (
          <CashAppSteps buyUsd={cashAppBuyAmount(invoice.usd_amount)} />
        )}

        {canPay && variant === "crypto" && (
          <p className="text-xs text-[#8A9199]">
            Send only BTC on the Bitcoin network, exactly the amount above. If your
            wallet adds the network fee on top, that&apos;s fine.
          </p>
        )}

        <StatusLine status={invoice.status} />

        {invoice.status === "expired" && (
          <button
            type="button"
            onClick={renew}
            disabled={renewing}
            className="flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#b8ff2b] text-black font-bold text-sm disabled:opacity-60"
          >
            {renewing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            Get new payment details
          </button>
        )}

        {canPay && invoice.checkout_link && (
          <a
            href={invoice.checkout_link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 self-center text-xs text-[#8A9199] hover:text-white underline-offset-2 hover:underline"
          >
            Having trouble? Open payment page
            <ExternalLink className="w-3 h-3" aria-hidden />
          </a>
        )}

        <p className="text-xs text-[#8A9199]">
          Order reference: <strong className="text-white">#ONX-{order.display_id}</strong>
        </p>
      </div>
    </section>
  )
}

function Field({
  step,
  label,
  copy,
  children,
}: {
  step: number
  label: string
  copy: string
  children: ReactNode
}) {
  return (
    <div className="rounded-xl border border-[#252A31] bg-[#0D0F12] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#8A9199]">
          {step}. {label}
        </span>
        <CopyButton text={copy} />
      </div>
      {children}
    </div>
  )
}

function CashAppSteps({ buyUsd }: { buyUsd: number }) {
  const steps: ReactNode[] = [
    <>Open Cash App → <strong className="text-white">Bitcoin</strong> tab. If needed, tap <strong className="text-white">Buy</strong> at least <strong className="text-white">${buyUsd}</strong></>,
    <>Tap <strong className="text-white">Send</strong></>,
    <>Tap <strong className="text-white">USD</strong> to switch to <strong className="text-[#b8ff2b]">BTC</strong>, then paste the amount from step 1</>,
    <>Paste the address from step 2 and confirm</>,
    <>If Cash App asks for a speed, pick the faster one so the payment arrives before the timer ends</>,
  ]
  return (
    <div className="rounded-xl border border-[#252A31] px-3 py-3">
      <p className="text-xs font-bold uppercase tracking-widest text-[#8A9199] mb-2">
        How to pay with Cash App
      </p>
      <ol className="flex flex-col gap-2">
        {steps.map((text, i) => (
          <li key={i} className="flex gap-2.5 text-sm text-gray-300 leading-snug">
            <span className="shrink-0 w-5 h-5 rounded-full border border-[#b8ff2b]/30 bg-[#b8ff2b]/10 flex items-center justify-center text-[11px] font-bold text-[#b8ff2b]">
              {i + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-[#8A9199] mt-3">
        Important: enter the amount in BTC, not dollars — Cash App&apos;s dollar
        rate differs from ours.
      </p>
    </div>
  )
}

function StatusLine({ status }: { status: Invoice["status"] }) {
  const base = "flex items-start gap-2 text-sm rounded-xl px-3 py-2.5"
  switch (status) {
    case "new":
      return (
        <p className={`${base} bg-white/[0.03] text-gray-300`} role="status">
          <span className="relative flex w-2.5 h-2.5 mt-1.5 shrink-0">
            <span className="absolute inset-0 rounded-full bg-[#b8ff2b]/60 motion-safe:animate-ping" />
            <span className="relative w-2.5 h-2.5 rounded-full bg-[#b8ff2b]" />
          </span>
          Waiting for payment… This page updates automatically.
        </p>
      )
    case "detected":
      return (
        <p className={`${base} bg-[#b8ff2b]/10 text-white`} role="status">
          <Loader2 className="w-4 h-4 mt-0.5 shrink-0 text-[#b8ff2b] motion-safe:animate-spin" aria-hidden />
          Payment detected — confirming on the Bitcoin network (usually 10–30 min).
          You can close this page; we&apos;ll email you once it&apos;s confirmed.
        </p>
      )
    case "paid":
      return (
        <p className={`${base} bg-[#b8ff2b]/10 text-white font-semibold`} role="status">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#b8ff2b]" aria-hidden />
          Payment confirmed. Thank you!
        </p>
      )
    case "expired":
      return (
        <p className={`${base} bg-white/[0.03] text-gray-300`} role="status">
          <Clock className="w-4 h-4 mt-0.5 shrink-0 text-[#8A9199]" aria-hidden />
          The price lock expired and no payment was received. Get new payment
          details to continue.
        </p>
      )
    case "paid_late":
      return (
        <p className={`${base} bg-white/[0.03] text-gray-300`} role="status">
          <Clock className="w-4 h-4 mt-0.5 shrink-0 text-[#b8ff2b]" aria-hidden />
          Payment received after the price lock expired. We&apos;re checking it and
          will confirm by email — no need to pay again.
        </p>
      )
    case "invalid":
      return (
        <p className={`${base} bg-red-500/10 text-red-300`} role="alert">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          We couldn&apos;t verify this payment. Please contact support with your
          order number.
        </p>
      )
  }
}

function Skeleton() {
  return (
    <div
      className="rounded-2xl border border-[#252A31] bg-[#14171C] p-4 flex flex-col gap-3"
      aria-busy="true"
      aria-label="Loading payment details"
    >
      <div className="h-5 w-40 rounded bg-white/[0.06] motion-safe:animate-pulse" />
      <div className="h-16 rounded-xl bg-white/[0.04] motion-safe:animate-pulse" />
      <div className="h-16 rounded-xl bg-white/[0.04] motion-safe:animate-pulse" />
    </div>
  )
}
