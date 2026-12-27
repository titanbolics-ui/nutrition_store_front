"use server"

import { sdk } from "@lib/config"
import medusaError from "@lib/util/medusa-error"
import { getAuthHeaders, getCacheOptions, getCacheTag } from "./cookies"
import { HttpTypes } from "@medusajs/types"
import { revalidateTag } from "next/cache"
import type { BtcpayInvoiceResponse } from "@lib/util/btcpay"

export const retrieveOrder = async (id: string) => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = {
    ...(await getCacheOptions("orders")),
  }

  return sdk.client
    .fetch<HttpTypes.StoreOrderResponse>(`/store/orders/${id}`, {
      method: "GET",
      query: {
        fields:
          "+metadata,+payment_status,+status,+summary,*payment_collections.payments,*payment_collections.payments.refunds,*credit_lines,*shipping_methods,*items,*items.metadata,*items.variant,*items.product,*fulfillments,*fulfillments.labels,*fulfillments.items,+fulfillments.metadata",
      },
      headers,
      next,
      cache: "force-cache",
    })
    .then(({ order }) => order)
    .catch((err) => medusaError(err))
}

export const listOrders = async (
  limit: number = 10,
  offset: number = 0,
  filters?: Record<string, any>
) => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = {
    ...(await getCacheOptions("orders")),
  }

  return sdk.client
    .fetch<HttpTypes.StoreOrderListResponse>(`/store/orders`, {
      method: "GET",
      query: {
        limit,
        offset,
        order: "-created_at",
        fields: "+metadata,*items,+items.metadata,*items.variant,*items.product",
        ...filters,
      },
      headers,
      next,
      cache: "force-cache",
    })
    .then(({ orders }) => orders)
    .catch((err) => medusaError(err))
}

export const createTransferRequest = async (
  state: {
    success: boolean
    error: string | null
    order: HttpTypes.StoreOrder | null
  },
  formData: FormData
): Promise<{
  success: boolean
  error: string | null
  order: HttpTypes.StoreOrder | null
}> => {
  const id = formData.get("order_id") as string

  if (!id) {
    return { success: false, error: "Order ID is required", order: null }
  }

  const headers = await getAuthHeaders()

  return await sdk.store.order
    .requestTransfer(
      id,
      {},
      {
        fields: "id, email",
      },
      headers
    )
    .then(({ order }) => ({ success: true, error: null, order }))
    .catch((err) => ({ success: false, error: err.message, order: null }))
}

export const acceptTransferRequest = async (id: string, token: string) => {
  const headers = await getAuthHeaders()

  return await sdk.store.order
    .acceptTransfer(id, { token }, {}, headers)
    .then(({ order }) => ({ success: true, error: null, order }))
    .catch((err) => ({ success: false, error: err.message, order: null }))
}

export const declineTransferRequest = async (id: string, token: string) => {
  const headers = await getAuthHeaders()

  return await sdk.store.order
    .declineTransfer(id, { token }, {}, headers)
    .then(({ order }) => ({ success: true, error: null, order }))
    .catch((err) => ({ success: false, error: err.message, order: null }))
}

// BTCPay invoice for a crypto / Cash App order (backend
// /store/orders/:id/btcpay-invoice). null on any failure — the order page then
// falls back to the static payment instructions.
async function btcpayInvoice(
  orderId: string,
  method: "GET" | "POST"
): Promise<BtcpayInvoiceResponse | null> {
  const res = await sdk.client
    .fetch<BtcpayInvoiceResponse>(`/store/orders/${orderId}/btcpay-invoice`, {
      method,
      cache: "no-store",
    })
    .catch(() => null)

  // a settled invoice was just captured — drop the cached order so the page
  // refresh shows it as paid
  if (res && res.enabled && res.invoice?.status === "paid") {
    revalidateTag(await getCacheTag("orders"))
  }
  return res
}

/** Open (or reuse) the order's invoice for the amount due. */
export const openBtcpayInvoice = async (orderId: string) =>
  btcpayInvoice(orderId, "POST")

/** Poll the invoice status; the backend also captures a settled invoice here. */
export const getBtcpayInvoice = async (orderId: string) =>
  btcpayInvoice(orderId, "GET")
