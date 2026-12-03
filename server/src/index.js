import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { connectDatabase } from './config/db.js';
import { MSG } from './utils/userMessages.js';
import productRoutes from './routes/products.js';
import cartRoutes from './routes/cart.js';
import orderRoutes from './routes/orders.js';
import authRoutes from './routes/auth.js';
import adminProductRoutes from './routes/admin.products.js';
import { optionalAuth } from './middleware/auth.js';
import analyticsRoutes from './routes/analytics.js';
import adminOrderRoutes from './routes/admin.orders.js';
import adminInventoryRoutes from './routes/admin.inventory.js';
import adminPriceRoutes from './routes/admin.prices.js';
import couponRoutes from './routes/coupons.js';
import installmentWebhookRoutes from './routes/installment.webhook.js';
import adminFlashSaleRoutes from './routes/admin.flashsales.js';
import adminUserRoutes from './routes/admin.users.js';
import adminReviewRoutes from './routes/admin.reviews.js';
import adminCategoryRoutes from './routes/admin.categories.js';
import adminCouponRoutes from './routes/admin.coupons.js';
import adminSearchRoutes from './routes/admin.search.js';
import adminMarketingRoutes from './routes/admin.marketing.js';
import categoryRoutes from './routes/categories.js';
import vnpayPaymentRoutes from './routes/payments.vnpay.js';
import ghnShippingRoutes from './routes/shipping.ghn.js';
import supportChatRoutes from './routes/support.chat.js';
import adminSupportRoutes from './routes/admin.support.js';
import aiChatRoutes from './routes/ai.chat.js';
import { initSocket } from './socket.js';
import { startFulfillmentDemoJob } from './services/orderFulfillment.js';
import { startGhnSyncJob } from './services/ghnSync.js';
import { startGhnRetryJob } from './services/ghnRetry.js';
import { startGhnDemoProgressJob } from './services/ghnDemoProgress.js';
import { startVnpayExpiryJob } from './services/vnpayExpiry.js';
import { isGhnConfigured, isGhnDevApi, isGhnProductionApi } from './services/ghn.js';
import { ensureDefaultCategories } from './services/ensureCategories.js';
import { ensureDefaultCoupons } from './services/ensureCoupons.js';
import { buildSitemapXml } from './services/sitemap.js';
import { getMailProvider, isMailConfigured } from './services/mail.js';
import { csrfGuard } from './middleware/csrfGuard.js';
import {
  createCorsOriginCallback,
  getPrimaryClientOrigin,
} from './utils/allowedOrigins.js';
import {
  aiChatHttpLimiter,
  authRouteLimiter,
  globalApiLimiter,
  orderCreateLimiter,
} from './middleware/rateLimit.js';

const app = express();
app.set('trust proxy', 1);
const port = Number(process.env.PORT || 4000);
const clientOrigin = getPrimaryClientOrigin();

app.use(
  cors({
    origin: createCorsOriginCallback(),
    credentials: false,
  }),
);
app.use(
  express.json({
    limit: '512kb',
    // Webhook ký HMAC trên raw body → giữ bản gốc cho riêng các route webhook.
    verify(req, _res, buf) {
      if (req.originalUrl.startsWith('/api/webhooks/')) {
        req.rawBody = buf;
      }
    },
  }),
);
app.use('/api', globalApiLimiter);
app.use(csrfGuard);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'techphone-api',
    shipping: isGhnConfigured() ? 'ghn-dev' : 'none',
    mail: isMailConfigured() ? getMailProvider() : 'none',
  });
});

app.get('/sitemap.xml', async (_req, res, next) => {
  try {
    const siteUrl = clientOrigin;
    const xml = await buildSitemapXml(siteUrl);
    res.type('application/xml').send(xml);
  } catch (error) {
    next(error);
  }
});

app.use('/api/auth/login', authRouteLimiter);
app.use('/api/auth/register', authRouteLimiter);
app.use('/api/auth/forgot-password', authRouteLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use(optionalAuth);
app.use('/api/cart', cartRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/orders', orderCreateLimiter, orderRoutes);
app.use('/api/admin/products', adminProductRoutes);
app.use('/api/admin/orders', adminOrderRoutes);
app.use('/api/admin/inventory', adminInventoryRoutes);
app.use('/api/admin/prices', adminPriceRoutes);
app.use('/api/admin/flash-sales', adminFlashSaleRoutes);
app.use('/api/admin/categories', adminCategoryRoutes);
app.use('/api/admin/coupons', adminCouponRoutes);
app.use('/api/admin/reviews', adminReviewRoutes);
app.use('/api/admin/users', adminUserRoutes);
app.use('/api/admin/search', adminSearchRoutes);
app.use('/api/admin/marketing', adminMarketingRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/webhooks/installment', installmentWebhookRoutes);
app.use('/api/payments/vnpay', vnpayPaymentRoutes);
app.use('/api/shipping/ghn', ghnShippingRoutes);
app.use('/api/support', supportChatRoutes);
app.use('/api/admin/support', adminSupportRoutes);
app.use('/api/ai-chat', aiChatHttpLimiter, aiChatRoutes);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.join(__dirname, '../../dist');

function shouldServeStatic() {
  return process.env.SERVE_STATIC === 'true' || process.env.NODE_ENV === 'production';
}

if (shouldServeStatic()) {
  app.use(express.static(distPath, {
    index: false,
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  }));
  app.get(/^(?!\/api).*/, (req, res, next) => {
    if (req.path === '/sitemap.xml') {
      return next();
    }
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(distPath, 'index.html'), (err) => {
      if (err) next(err);
    });
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: MSG.INTERNAL_ERROR });
});

async function start() {
  await connectDatabase();
  await ensureDefaultCategories();
  await ensureDefaultCoupons();
  startVnpayExpiryJob();
  if (process.env.GHN_ENABLED === 'true') {
    if (isGhnDevApi()) {
      console.log('[ghn] DEV mode — API test GHN, khong co shipper that.');
    } else if (isGhnProductionApi()) {
      console.warn('[ghn] CANH BAO: Dang dung API PRODUCTION — co shipper THAT!');
    }
    startGhnSyncJob();
    startGhnRetryJob();
    startGhnDemoProgressJob();
  } else {
    startFulfillmentDemoJob();
  }
  const httpServer = http.createServer(app);
  initSocket(httpServer);
  httpServer.listen(port, () => {
    console.log(`TechPhone API listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
