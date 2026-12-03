import { Link } from 'react-router-dom';
import {
  Gift,
  Headphones,
  ShieldCheck,
  Smartphone,
  Truck,
  Zap,
} from 'lucide-react';
import './Auth.css';

const BENEFITS = [
  { icon: Zap, text: 'Flash Sale & mã giảm giá độc quyền' },
  { icon: Truck, text: 'Giao hàng nhanh toàn quốc' },
  { icon: ShieldCheck, text: 'Bảo hành chính hãng, đổi trả dễ dàng' },
  { icon: Headphones, text: 'Hỗ trợ tư vấn 24/7' },
];

export default function AuthLayout({ variant = 'login', title, subtitle, children, footer }) {
  const isRegister = variant === 'register';

  return (
    <div className="tp-auth-page">
      <div className="tp-auth-shell">
        <aside className="tp-auth-brand" aria-hidden="true">
          <div className="tp-auth-brand-inner">
            <Link to="/" className="tp-auth-logo">
              <span className="tp-auth-logo-mark">TP</span>
              <span className="tp-auth-logo-text">TechPhone</span>
            </Link>

            <div className="tp-auth-brand-copy">
              <h2>{isRegister ? 'Gia nhập cộng đồng TechPhone' : 'Chào mừng trở lại!'}</h2>
              <p>
                {isRegister
                  ? 'Tạo tài khoản để nhận ưu đãi thành viên, theo dõi đơn hàng và mua sắm thuận tiện hơn.'
                  : 'Đăng nhập để theo dõi đơn hàng, lưu sản phẩm yêu thích và không bỏ lỡ deal hot.'}
              </p>
            </div>

            <ul className="tp-auth-benefits">
              {BENEFITS.map(({ icon, text }) => {
                const Icon = icon;
                return (
                <li key={text}>
                  <span className="tp-auth-benefit-icon">
                    <Icon size={18} />
                  </span>
                  <span>{text}</span>
                </li>
                );
              })}
            </ul>

            {isRegister && (
              <div className="tp-auth-promo">
                <Gift size={20} />
                <div>
                  <strong>Ưu đãi thành viên mới</strong>
                  <p>Giảm thêm khi mua điện thoại, laptop và phụ kiện chính hãng.</p>
                </div>
              </div>
            )}

            <div className="tp-auth-brand-visual">
              <Smartphone size={120} strokeWidth={1.2} />
            </div>
          </div>
        </aside>

        <div className="tp-auth-panel">
          <div className="tp-auth-card">
            <div className="tp-auth-card-head">
              <h1>{title}</h1>
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
            {children}
            {footer ? <div className="tp-auth-footer">{footer}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
