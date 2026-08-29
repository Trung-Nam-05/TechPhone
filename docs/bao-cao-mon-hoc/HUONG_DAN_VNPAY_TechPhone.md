# Hướng dẫn tích hợp thanh toán VNPAY — Dự án TechPhone

> Tài liệu này giải thích **cách dự án TechPhone (React + Node.js/Express + MongoDB)** tích hợp VNPAY,  
> dựa trên cùng quy trình như file mẫu `VNPAY_TUTORIAL STEP_BY_STEP.pdf` (ASP.NET Core) nhưng ánh xạ sang code thực tế trong repo.

---

## 1. Tổng quan quy trình

| Bước (Tutorial ASP.NET) | TechPhone tương ứng |
|---|---|
| Đăng ký Sandbox, lấy TMN Code + Hash Secret | Bước 1 bên dưới |
| Cấu hình `appsettings.json` | Cấu hình file `.env` |
| `VnPayLibrary.cs` — ký HMAC-SHA512, tạo URL | `server/src/services/vnpay.js` |
| `VnpayTransaction.cs` — lưu giao dịch | TechPhone lưu trạng thái trong `Order` + `OrderEvent` (MongoDB) |
| `VnpayController.cs` — CreatePayment / Return / IPN | `server/src/routes/payments.vnpay.js` |
| Nút thanh toán trên UI | `src/pages/Checkout.jsx` → redirect sang VNPAY |
| Trang hiển thị kết quả | `src/pages/VnpayResult.jsx` |

### Luồng thanh toán (tóm tắt)

```
Khách chọn VNPAY tại Checkout
    → POST /api/orders (paymentMethod: "vnpay")
    → VnpayPaymentStrategy.buildPostCreatePayload() sinh paymentUrl
    → Frontend: window.location.assign(paymentUrl)
    → Khách thanh toán trên cổng sandbox.vnpayment.vn
    → VNPAY gọi Return URL: GET /api/payments/vnpay/return
    → Backend xác thực chữ ký → cập nhật Order
    → Redirect về /checkout/vnpay-result?success=1&orderId=...
    → (Tuỳ chọn) VNPAY gọi IPN: GET /api/payments/vnpay/ipn
```

---

## 2. Bước 1 — Đăng ký Sandbox VNPAY

1. Truy cập: https://sandbox.vnpayment.vn/
2. Đăng ký tài khoản Developer, kích hoạt qua email.
3. Lấy 3 thông tin quan trọng:

| Tham số VNPAY | Biến `.env` trong TechPhone | Mô tả |
|---|---|---|
| `vnp_TmnCode` | `VNPAY_TMN_CODE` | Mã website |
| `vnp_HashSecret` | `VNPAY_HASH_SECRET` | Chuỗi bí mật ký checksum — **không chia sẻ** |
| Cổng thanh toán Sandbox | `VNPAY_PAYMENT_URL` | `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html` |

---

## 3. Bước 2 — Cấu hình `.env`

**File:** `TechPhone-main/.env.example` (dòng 9, 47–50)

```env
API_PUBLIC_URL=http://localhost:4000
CLIENT_ORIGIN=http://localhost:5173

VNPAY_TMN_CODE=your_tmn_code
VNPAY_HASH_SECRET=your_hash_secret
VNPAY_PAYMENT_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
```

| Biến | Vai trò |
|---|---|
| `VNPAY_TMN_CODE` | Mã TMN (tương đương `TmnCode` trong tutorial) |
| `VNPAY_HASH_SECRET` | Hash secret (tương đương `HashSecret`) |
| `VNPAY_PAYMENT_URL` | URL cổng VNPAY (tương đương `BaseUrl`) |
| `API_PUBLIC_URL` | URL API công khai — dùng làm Return URL: `{API_PUBLIC_URL}/api/payments/vnpay/return` |
| `CLIENT_ORIGIN` | URL frontend — redirect kết quả về `/checkout/vnpay-result` |

**Lưu ý khi dev local:**
- Return URL hoạt động ngay với `http://localhost:4000`.
- **IPN** (`vnp_IpnUrl`) chỉ được gửi khi `API_PUBLIC_URL` là **HTTPS công khai** (ngrok, deploy Render…).
- Xem thêm: `docs/deploy/HUONG_DAN_DEPLOY_RENDER.md`

---

## 4. Bước 3 — Thư viện VNPAY (`vnpay.js`)

**Tương đương:** `VnPayLibrary.cs` trong tutorial ASP.NET.

**File:** `server/src/services/vnpay.js`

| Hàm | Dòng | Chức năng |
|---|---:|---|
| `getConfig()` | 12 | Đọc TMN Code, Hash Secret, Payment URL từ `.env` |
| `isVnpayConfigured()` | 26 | Kiểm tra đã cấu hình đủ chưa |
| `buildVnpaySignData(params)` | 48 | Ghép query string đã sort alphabet (chuẩn VNPAY) |
| `signVnpay(signData, hashSecret)` | 53 | Ký **HMAC-SHA512** — giống `HmacSha512()` trong C# |
| `verifyVnpayCallback(query)` | 61 | Xác thực chữ ký callback — giống `ValidateSignature()` |
| `buildVnpayPaymentUrl({...})` | 116 | **Tạo URL thanh toán** — giống `CreateRequestUrl()` |

### Chi tiết `buildVnpayPaymentUrl()` (dòng 116–157)

```javascript
// Các tham số gửi lên VNPAY (dòng 133–146):
vnp_Version: '2.1.0'
vnp_Command: 'pay'
vnp_TmnCode: tmnCode          // từ .env
vnp_Amount: amount * 100      // nhân 100 theo quy định VNPAY
vnp_TxnRef: orderId           // MongoDB _id của đơn hàng
vnp_ReturnUrl: .../api/payments/vnpay/return
vnp_IpnUrl: .../api/payments/vnpay/ipn   // chỉ khi HTTPS public
// → ký signData → nối vnp_SecureHash → trả URL đầy đủ
```

---

## 5. Bước 4 — Strategy Pattern thanh toán

TechPhone dùng **Strategy Pattern** thay vì if/else rải rác.

### 5.1. Registry chọn phương thức thanh toán

**File:** `server/src/patterns/payment/paymentStrategyRegistry.js`

| Hàm | Dòng | Chức năng |
|---|---:|---|
| `resolvePaymentStrategy(rawValue)` | 19 | Map `"vnpay"` / `"cod"` → strategy tương ứng |
| `getPaymentStrategy('vnpay')` | 28 | Lấy instance `VnpayPaymentStrategy` |

### 5.2. Class VNPAY Strategy

**File:** `server/src/patterns/payment/VnpayPaymentStrategy.js`

| Method | Dòng | Chức năng |
|---|---:|---|
| `validateCheckout()` | 18 | Kiểm tra `.env` VNPAY trước khi checkout |
| `buildPaymentUrl(order, clientIp)` | 39 | Gọi `buildVnpayPaymentUrl()` |
| `buildPostCreatePayload(order, { clientIp })` | 49 | Sau tạo đơn → trả `{ paymentUrl }` cho API |
| `applyPaymentSuccess(order)` | 72 | Xử lý thanh toán thành công |
| `applyPaymentFailure(order, code)` | 77 | Xử lý thanh toán thất bại |

### 5.3. Cập nhật trạng thái đơn hàng

**File:** `server/src/patterns/state/orderTransitionService.js`

| Hàm | Dòng | Chức năng |
|---|---:|---|
| `applyVnpayPaymentSuccess(order)` | 157 | `paymentStatus = paid`, `status: pending → confirmed` |
| `applyVnpayPaymentFailure(order, code)` | 187 | `paymentStatus = failed`, giữ `status = pending` |

TechPhone **không** có bảng `VnpayTransactions` riêng như tutorial C# — thông tin giao dịch được ghi vào:
- **`Order`** (`server/src/models/Order.js`) — `paymentMethod`, `paymentStatus`, `status`, `total`
- **`OrderEvent`** — log lịch sử chuyển trạng thái

---

## 6. Bước 5 — API Routes (Controller)

**Tương đương:** `VnpayController.cs`

**File:** `server/src/routes/payments.vnpay.js`  
**Đăng ký route:** `server/src/index.js` dòng 111

```javascript
app.use('/api/payments/vnpay', vnpayPaymentRoutes);
```

| Route | Dòng | Tương đương tutorial | Mô tả |
|---|---:|---|---|
| `GET /api/payments/vnpay/return` | 65 | `PaymentCallback()` | VNPAY redirect trình duyệt khách về đây |
| `GET /api/payments/vnpay/ipn` | 97 | `VnpayIpn()` | VNPAY gọi server-to-server |
| `processVnpayQuery(query)` | 25 | Logic xử lý chung | Kiểm tra amount, cập nhật Order |
| `redirectWithStatus()` | 11 | — | Redirect về frontend `/checkout/vnpay-result` |

### Luồng xử lý Return URL (dòng 65–94)

1. `verifyVnpayCallback(req.query)` — kiểm tra chữ ký (dòng 70)
2. `processVnpayQuery(req.query)` — xử lý kết quả (dòng 75)
3. `vnp_ResponseCode === '00'` → gọi `applyPaymentSuccess` (dòng 47–53 trong `processVnpayQuery`)
4. Redirect về frontend với `success=1` hoặc `success=0`

### Luồng xử lý IPN (dòng 97–122)

1. Xác thực chữ ký
2. Cập nhật Order (cùng logic Return)
3. Trả JSON `{ RspCode: '00', Message: 'Confirm Success' }` cho VNPAY

---

## 7. Bước 6 — Tạo đơn hàng & sinh link VNPAY

**File:** `server/src/routes/orders.js`

| Đoạn code | Dòng | Mô tả |
|---|---:|---|
| `resolvePaymentStrategy(rawPaymentMethod)` | 48 | Chọn strategy theo `paymentMethod` từ body |
| `paymentStrategy.validateCheckout()` | 54 | VNPAY: kiểm tra `.env` |
| `Order.create(...)` | 211 | Lưu đơn với `paymentMethod: 'vnpay'`, `status: 'pending'` |
| `paymentStrategy.buildPostCreatePayload(...)` | 264 | Sinh `paymentUrl` trả về client |
| `POST /:id/vnpay/retry-payment` | 477 | Tạo lại link VNPAY khi thanh toán thất bại |

**Request tạo đơn (frontend gửi):**

```json
POST /api/orders
{
  "shippingInfo": { "fullName": "...", "phone": "...", "address": "..." },
  "paymentMethod": "vnpay"
}
```

**Response khi chọn VNPAY:**

```json
{
  "message": "Order created successfully.",
  "order": { "_id": "...", "total": 15000000, "paymentStatus": "pending" },
  "paymentUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_Amount=...&vnp_SecureHash=...",
  "paymentProvider": "vnpay"
}
```

---

## 8. Bước 7 — Frontend (React)

### 8.1. Chọn phương thức VNPAY trên Checkout

**File:** `src/patterns/paymentUiStrategies.js` — dòng 9

```javascript
{ key: 'vnpay', label: 'Thẻ ATM / Ví (VNPAY)', orderPaymentMethod: 'vnpay' }
```

### 8.2. Submit checkout → redirect VNPAY

**File:** `src/pages/Checkout.jsx`

| Đoạn | Dòng | Mô tả |
|---|---:|---|
| `handleSubmit()` | 128 | Gửi POST `/api/orders` với `paymentMethod: 'vnpay'` |
| Kiểm tra `payload.paymentUrl` | 185 | Nếu có URL → chuyển sang VNPAY |
| `window.location.assign(paymentUrl)` | 190 | Redirect trình duyệt sang cổng VNPAY |

### 8.3. Trang kết quả sau thanh toán

**File:** `src/pages/VnpayResult.jsx`  
**Route:** `src/App.jsx` dòng 92 → `/checkout/vnpay-result`

| Đoạn | Dòng | Mô tả |
|---|---:|---|
| Đọc query `success`, `orderId` | 15–17 | Từ URL redirect của backend |
| `fetchOrder()` | 23 | Gọi GET `/api/orders/:id` lấy trạng thái mới |
| `retryVnpay()` | 66 | POST `/api/orders/:id/vnpay/retry-payment` → redirect lại VNPAY |
| `cancelAndRestore()` | 79 | Hủy đơn, trả sản phẩm về giỏ |

### 8.4. Tiện ích kiểm tra đơn VNPAY đang chờ

**File:** `src/utils/vnpayOrder.js`

| Hàm | Dòng | Mô tả |
|---|---:|---|
| `isPendingVnpayOrder(order)` | 1 | Đơn VNPAY chưa thanh toán xong |
| `canRetryVnpayPayment(order)` | 9 | Có thể thanh toán lại |

---

## 9. Bước 8 — Chạy thử Sandbox

### 9.1. Khởi động dự án

```bash
# Terminal 1 — API (port 4000)
cd TechPhone-main
npm run dev:server

# Terminal 2 — Frontend (port 5173)
npm run dev
```

### 9.2. (Tuỳ chọn) Dùng ngrok cho IPN

```bash
ngrok http 4000
# Cập nhật .env:
# API_PUBLIC_URL=https://xxxx.ngrok-free.app
```

### 9.3. Thanh toán thử

1. Thêm sản phẩm vào giỏ → `/checkout`
2. Chọn **"Thẻ ATM / Ví (VNPAY)"**
3. Điền thông tin giao hàng → **Đặt hàng**
4. Trình duyệt chuyển sang `sandbox.vnpayment.vn`
5. Dùng thẻ test (theo tài liệu VNPAY):

| Trường | Giá trị |
|---|---|
| Ngân hàng | NCB |
| Số thẻ | 9704198526191432198 |
| Tên chủ thẻ | NGUYEN VAN A |
| Ngày phát hành | 07/15 |
| OTP | 123456 |

6. Sau thanh toán → redirect về `/checkout/vnpay-result?success=1&orderId=...`
7. Kiểm tra MongoDB: đơn hàng `paymentStatus: "paid"`, `status: "confirmed"`

---

## 10. Bảng đối chiếu mã lỗi VNPAY

| `vnp_ResponseCode` | Ý nghĩa | TechPhone xử lý |
|---|---|---|
| `00` | Thành công | `applyVnpayPaymentSuccess()` |
| Khác | Thất bại / huỷ | `applyVnpayPaymentFailure()` |
| Chữ ký sai | Giả mạo | `verifyVnpayCallback` → `bad_signature` |

| IPN `RspCode` | Ý nghĩa |
|---|---|
| `00` | Xác nhận thành công |
| `97` | Checksum failed |
| `01` | Order not found |
| `04` | Invalid amount |

---

## 11. Sơ đồ kiến trúc file VNPAY trong TechPhone

```
TechPhone-main/
├── .env                          ← VNPAY_TMN_CODE, VNPAY_HASH_SECRET, API_PUBLIC_URL
├── server/src/
│   ├── index.js                  ← dòng 111: mount /api/payments/vnpay
│   ├── services/
│   │   └── vnpay.js              ← Thư viện ký + tạo URL (VnPayLibrary)
│   ├── routes/
│   │   ├── payments.vnpay.js     ← Return URL + IPN (VnpayController)
│   │   └── orders.js             ← Tạo đơn + retry-payment
│   ├── patterns/payment/
│   │   ├── VnpayPaymentStrategy.js
│   │   └── paymentStrategyRegistry.js
│   └── patterns/state/
│       └── orderTransitionService.js  ← applyVnpayPaymentSuccess/Failure
└── src/
    ├── patterns/paymentUiStrategies.js  ← Option VNPAY trên UI
    ├── pages/
    │   ├── Checkout.jsx          ← Redirect sang VNPAY
    │   └── VnpayResult.jsx       ← Trang kết quả
    └── utils/vnpayOrder.js       ← Helper đơn pending
```

---

## 12. Checklist trước khi demo / nộp báo cáo

- [ ] Đã điền `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` trong `.env`
- [ ] `API_PUBLIC_URL` trỏ đúng URL API (local hoặc ngrok/deploy)
- [ ] `CLIENT_ORIGIN` trỏ đúng frontend (`http://localhost:5173`)
- [ ] Server chạy port 4000, frontend port 5173
- [ ] Test checkout VNPAY → thấy trang sandbox → quay về `/checkout/vnpay-result`
- [ ] Đơn hàng trong MongoDB: `paymentStatus: paid`

---

*Tài liệu áp dụng cho repo TechPhone — Nhóm 13, môn Thương mại điện tử.*
