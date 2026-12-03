import { createHmac, timingSafeEqual } from 'node:crypto';

export class InstallmentProviderAdapter {
  /** Adapter Pattern — chuẩn hóa API trả góp bên thứ ba (Kredivo, Home Paylater, ...). */
  get providerKey() {
    throw new Error('InstallmentProviderAdapter.providerKey must be implemented');
  }

  async createApplication(_payload) {
    throw new Error('Provider adapter not implemented.');
  }

  async getApplicationStatus(_externalId) {
    throw new Error('Provider adapter not implemented.');
  }
}

/**
 * Xác minh chữ ký webhook: HMAC-SHA256 (hex) của RAW body với secret dùng chung.
 * Header chấp nhận dạng "<hex>" hoặc "sha256=<hex>". So sánh hằng thời gian.
 * @param {{ payload: Buffer|string, signature?: string, secret?: string }} args
 */
export function verifyWebhookSignature({ payload, signature, secret }) {
  if (!payload || !signature || !secret) return false;

  const provided = String(signature).trim().replace(/^sha256=/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;

  const expected = createHmac('sha256', secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(provided, 'hex'));
}
