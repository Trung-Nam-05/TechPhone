import express from 'express';
import Order from '../models/Order.js';
import { verifyVnpayCallback, isVnpayConfigured } from '../services/vnpay.js';
import { getPaymentStrategy } from '../patterns/payment/paymentStrategyRegistry.js';

const router = express.Router();

const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

/** Chuyển hướng trình duyệt khách về trang kết quả trên frontend React */
function redirectWithStatus(res, { success, orderId, message }) {
  const u = new URL(`${clientOrigin}/checkout/vnpay-result`);
  u.searchParams.set('success', success ? '1' : '0');
  if (orderId) u.searchParams.set('orderId', String(orderId));
  if (message) u.searchParams.set('message', String(message).slice(0, 200));
  return res.redirect(302, u.toString());
}

/**
 * Xử lý kết quả thanh toán từ VNPAY (dùng chung cho Return URL và IPN).
 * - Kiểm tra chữ ký đã làm ở route handler
 * - So khớp số tiền vnp_Amount với order.total
 * - Cập nhật trạng thái đơn qua VnpayPaymentStrategy
 */
async function processVnpayQuery(query) {
  const orderId = String(query.vnp_TxnRef || '').trim();
  const responseCode = String(query.vnp_ResponseCode || '').trim();
  const amount = Number(query.vnp_Amount);

  if (!orderId) return { ok: false, reason: 'missing_txn' };

  const order = await Order.findById(orderId);
  if (!order) return { ok: false, reason: 'order_not_found' };

  if (order.paymentMethod !== 'vnpay') {
    return { ok: false, reason: 'wrong_payment_method' };
  }

  const expectedAmount = Math.floor(Number(order.total) || 0) * 100;
  if (amount !== expectedAmount) {
    return { ok: false, reason: 'amount_mismatch' };
  }

  const vnpayStrategy = getPaymentStrategy('vnpay');

  // responseCode "00" = thanh toán thành công
  if (responseCode === '00') {
    const result = await vnpayStrategy.applyPaymentSuccess(order);
    if (!result.ok && result.reason === 'INVALID_SYSTEM_TRANSITION') {
      return { ok: false, reason: 'invalid_transition' };
    }
    const fresh = (await Order.findById(orderId)) || order;
    if (fresh.status === 'cancelled') {
      // Đã thu tiền nhưng đơn huỷ: IPN vẫn phải trả 00 (đã ghi nhận), còn khách thấy thông báo hoàn tiền.
      return { ok: true, order: fresh, paid: true, refundRequired: true };
    }
    return { ok: true, order: fresh, paid: true };
  }

  await vnpayStrategy.applyPaymentFailure(order, responseCode);
  return { ok: true, order, paid: false, code: responseCode };
}

/**
 * Return URL — VNPAY redirect trình duyệt khách về đây.
 * Tương đương PaymentCallback() trong VnpayController.cs (tutorial ASP.NET).
 * Route đăng ký: GET /api/payments/vnpay/return
 */
router.get('/return', async (req, res) => {
  try {
    if (!isVnpayConfigured()) {
      return redirectWithStatus(res, { success: false, message: 'VNPAY not configured' });
    }
    const verified = verifyVnpayCallback(req.query);
    if (!verified.ok) {
      return redirectWithStatus(res, { success: false, message: verified.reason || 'invalid' });
    }

    const result = await processVnpayQuery(req.query);
    const orderId = req.query.vnp_TxnRef;

    if (!result.ok) {
      return redirectWithStatus(res, { success: false, orderId, message: result.reason });
    }
    if (result.refundRequired) {
      return redirectWithStatus(res, {
        success: false,
        orderId,
        message: 'Đơn hàng đã bị huỷ trước khi thanh toán xong. Vui lòng liên hệ TechPhone để được hoàn tiền.',
      });
    }
    if (result.paid) {
      return redirectWithStatus(res, { success: true, orderId });
    }
    return redirectWithStatus(res, { success: false, orderId, message: result.code || 'declined' });
  } catch (err) {
    console.error(err);
    return redirectWithStatus(res, { success: false, message: 'server_error' });
  }
});

/**
 * IPN (Instant Payment Notification) — VNPAY gọi server-to-server.
 * Tương đương VnpayIpn() trong VnpayController.cs.
 * Route đăng ký: GET /api/payments/vnpay/ipn
 * Trả JSON { RspCode, Message } theo chuẩn VNPAY.
 */
router.get('/ipn', async (req, res) => {
  try {
    if (!isVnpayConfigured()) {
      return res.status(200).json({ RspCode: '99', Message: 'Not configured' });
    }
    const verified = verifyVnpayCallback(req.query);
    if (!verified.ok) {
      return res.status(200).json({ RspCode: '97', Message: 'Checksum failed' });
    }

    const result = await processVnpayQuery(req.query);
    if (!result.ok) {
      if (result.reason === 'order_not_found') {
        return res.status(200).json({ RspCode: '01', Message: 'Order not found' });
      }
      if (result.reason === 'amount_mismatch') {
        return res.status(200).json({ RspCode: '04', Message: 'Invalid amount' });
      }
      return res.status(200).json({ RspCode: '01', Message: result.reason || 'Rejected' });
    }

    return res.status(200).json({ RspCode: '00', Message: 'Confirm Success' });
  } catch (err) {
    console.error(err);
    return res.status(200).json({ RspCode: '99', Message: 'Exception' });
  }
});

export default router;
