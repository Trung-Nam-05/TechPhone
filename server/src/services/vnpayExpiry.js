import mongoose from 'mongoose';
import Order from '../models/Order.js';
import { restoreInventoryForCancelledOrder } from './orderCancel.js';
import { applyOrderCancellation } from '../patterns/state/orderTransitionService.js';

const DEFAULT_TTL_MINUTES = 60;
const DEFAULT_TICK_MS = 5 * 60 * 1000;
const BATCH_SIZE = 50;
const UNPAID_PAYMENT_STATUSES = ['pending', 'failed'];

function readPositiveNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Thời gian tối đa một đơn VNPAY được giữ kho khi chưa thanh toán. */
export function getVnpayOrderTtlMs() {
  return readPositiveNumber('VNPAY_ORDER_TTL_MINUTES', DEFAULT_TTL_MINUTES) * 60 * 1000;
}

/**
 * Tự huỷ đơn VNPAY chưa thanh toán quá hạn: hoàn kho (và đếm flash sale) để hàng không bị giữ mãi.
 * Mỗi đơn xử lý trong một transaction và kiểm tra lại điều kiện để không huỷ nhầm đơn vừa được thanh toán.
 */
export async function runVnpayExpiryTick(now = new Date()) {
  const cutoff = new Date(now.getTime() - getVnpayOrderTtlMs());
  const candidates = await Order.find({
    paymentMethod: 'vnpay',
    status: 'pending',
    paymentStatus: { $in: UNPAID_PAYMENT_STATUSES },
    createdAt: { $lt: cutoff },
  })
    .select('_id')
    .limit(BATCH_SIZE)
    .lean();

  let expired = 0;
  for (const { _id } of candidates) {
    const session = await mongoose.startSession();
    try {
      let cancelled = false;
      await session.withTransaction(async () => {
        cancelled = false;
        const order = await Order.findOne({
          _id,
          paymentMethod: 'vnpay',
          status: 'pending',
          paymentStatus: { $in: UNPAID_PAYMENT_STATUSES },
        }).session(session);
        if (!order) return;

        await restoreInventoryForCancelledOrder(order, {
          session,
          note: 'Hoan kho do don VNPAY qua han thanh toan.',
        });
        const transition = await applyOrderCancellation(order, {
          note: 'Tu dong huy: don VNPAY qua han thanh toan.',
          session,
        });
        if (!transition.ok) {
          throw new Error(transition.reason || 'INVALID_TRANSITION');
        }
        cancelled = true;
      });
      if (cancelled) expired += 1;
    } catch (error) {
      console.error(`[vnpay-expiry] failed for order ${_id}:`, error.message);
    } finally {
      await session.endSession();
    }
  }

  if (expired > 0) {
    console.log(`[vnpay-expiry] Cancelled ${expired} unpaid VNPAY order(s).`);
  }
  return { expired };
}

export function startVnpayExpiryJob() {
  const tickMs = readPositiveNumber('VNPAY_EXPIRY_TICK_MS', DEFAULT_TICK_MS);
  console.log(`[vnpay-expiry] Enabled (ttl=${getVnpayOrderTtlMs() / 60000}min, tick=${tickMs}ms)`);

  const tick = () => {
    runVnpayExpiryTick().catch((error) => console.error('[vnpay-expiry] Tick failed:', error));
  };
  tick();
  setInterval(tick, tickMs).unref();
}
