import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import OrderEvent from '../models/OrderEvent.js';
import { verifyWebhookSignature } from '../services/installment/providerAdapter.js';
import { INSTALLMENT_STATUS } from '../utils/installment.js';

const router = express.Router();

router.post('/provider/callback', async (req, res, next) => {
  try {
    const signature = req.header('x-installment-signature');
    const secret = process.env.INSTALLMENT_WEBHOOK_SECRET || '';
    const payload = req.body;

    // Chữ ký tính trên RAW body (index.js lưu vào req.rawBody), không phải JSON đã parse lại.
    const isValid = verifyWebhookSignature({
      payload: req.rawBody,
      signature,
      secret,
    });
    if (!isValid) {
      return res.status(401).json({ message: 'Invalid webhook signature.' });
    }

    const orderId = String(payload?.orderId || '').trim();
    const providerStatus = String(payload?.status || '').trim();
    if (!orderId || !providerStatus) {
      return res.status(400).json({ message: 'orderId and status are required.' });
    }
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Invalid orderId.' });
    }
    if (!INSTALLMENT_STATUS.includes(providerStatus)) {
      return res.status(400).json({ message: 'Invalid installment status.' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    if (order.paymentMethod !== 'installment') {
      return res.status(400).json({ message: 'Order is not installment type.' });
    }

    const previous = order.installment?.status || 'draft';
    order.installment.status = providerStatus;
    order.installment.reviewedAt = new Date();
    await order.save();

    await OrderEvent.create({
      order: order._id,
      fromStatus: previous,
      toStatus: `installment_${providerStatus}`,
      note: 'Webhook callback from installment provider.',
      actor: null,
    });

    return res.json({ ok: true });
  } catch (error) {
    return next(error);
  }
});

export default router;
