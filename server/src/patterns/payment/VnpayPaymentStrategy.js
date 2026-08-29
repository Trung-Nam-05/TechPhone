import { buildVnpayPaymentUrl, isVnpayConfigured } from '../../services/vnpay.js';
import {
  applyVnpayPaymentFailure,
  applyVnpayPaymentSuccess,
} from '../state/orderTransitionService.js';
import { PaymentStrategy } from './PaymentStrategy.js';

/**
 * Strategy Pattern — xử lý thanh toán VNPAY.
 * Được gọi từ server/src/routes/orders.js khi khách chọn "Thẻ ATM / Ví (VNPAY)".
 */
export class VnpayPaymentStrategy extends PaymentStrategy {
  get key() {
    return 'vnpay';
  }

  /** Kiểm tra đã cấu hình VNPAY_TMN_CODE + VNPAY_HASH_SECRET trong .env chưa */
  validateCheckout() {
    if (!isVnpayConfigured()) {
      return {
        ok: false,
        status: 503,
        message:
          'VNPAY is not configured. Set VNPAY_TMN_CODE and VNPAY_HASH_SECRET (and API_PUBLIC_URL for callbacks).',
      };
    }
    return { ok: true };
  }

  getOrderCreatedNote() {
    return 'Order created; awaiting VNPAY payment.';
  }

  get paymentProvider() {
    return 'vnpay';
  }

  /** Gọi buildVnpayPaymentUrl() để sinh link sang cổng VNPAY */
  async buildPaymentUrl(order, clientIp) {
    return buildVnpayPaymentUrl({
      amountVnd: order.total,
      orderId: String(order._id),
      orderInfo: `TechPhone ${String(order._id).slice(-8)}`,
      ipAddr: clientIp,
    });
  }

  /** Sau khi tạo đơn — trả paymentUrl cho frontend redirect */
  async buildPostCreatePayload(order, { clientIp }) {
    try {
      const paymentUrl = await this.buildPaymentUrl(order, clientIp);
      return { paymentUrl, paymentProvider: this.paymentProvider };
    } catch (error) {
      console.error(error);
      return { paymentUrlError: true };
    }
  }

  /** Trường hợp gửi lại request tạo đơn (idempotent) — vẫn trả paymentUrl nếu chưa thanh toán */
  async buildIdempotentResponse(order, { clientIp }) {
    if (order.paymentStatus !== 'pending') return {};
    try {
      const paymentUrl = await this.buildPaymentUrl(order, clientIp);
      return { paymentUrl, paymentProvider: this.paymentProvider };
    } catch (error) {
      console.error(error);
      return {};
    }
  }

  /** IPN/Return báo thành công → chuyển đơn pending → confirmed, paymentStatus = paid */
  async applyPaymentSuccess(order) {
    return applyVnpayPaymentSuccess(order);
  }

  /** IPN/Return báo thất bại → paymentStatus = failed, giữ nguyên order.status */
  async applyPaymentFailure(order, responseCode) {
    return applyVnpayPaymentFailure(order, responseCode);
  }
}
