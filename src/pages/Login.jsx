import { useState } from 'react';
import { Eye, EyeOff, Lock, LogIn, UserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, loading, error } = useAuth();
  const { t } = useI18n();

  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const redirectPath = location.state?.from || '/';

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      await login({ login: loginId, password });
      navigate(redirectPath, { replace: true });
    } catch {
      // Error state is exposed by auth context.
    }
  };

  return (
    <AuthLayout
      variant="login"
      title={t('login.title')}
      subtitle="Nhập thông tin tài khoản để tiếp tục mua sắm tại TechPhone."
      footer={(
        <>
          {t('login.noAccount')}{' '}
          <Link to="/register">{t('login.register')}</Link>
        </>
      )}
    >
      <form className="tp-auth-form" onSubmit={handleSubmit}>
        <div className="tp-auth-field">
          <label htmlFor="login-id">Tên đăng nhập hoặc email</label>
          <div className="tp-auth-input-wrap">
            <UserRound size={18} className="tp-auth-input-icon" />
            <input
              id="login-id"
              type="text"
              className="tp-auth-input"
              data-testid="login-email"
              value={loginId}
              onChange={(event) => setLoginId(event.target.value)}
              autoComplete="username"
              required
            />
          </div>
        </div>

        <div className="tp-auth-field">
          <label htmlFor="login-password">{t('login.password')}</label>
          <div className="tp-auth-input-wrap">
            <Lock size={18} className="tp-auth-input-icon" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              className="tp-auth-input"
              data-testid="login-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="tp-auth-input-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <div className="tp-auth-row">
          <span />
          <Link to="/forgot-password" className="tp-auth-link">
            Quên mật khẩu?
          </Link>
        </div>

        {error && (
          <div className="tp-auth-alert is-error" data-testid="login-error">
            {error}
          </div>
        )}

        <button
          type="submit"
          className="tp-auth-submit"
          disabled={loading}
          data-testid="login-submit"
        >
          <LogIn size={18} />
          {loading ? t('login.submitting') : t('login.submit')}
        </button>
      </form>
    </AuthLayout>
  );
}
