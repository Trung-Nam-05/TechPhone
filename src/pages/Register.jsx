import { useState } from 'react';
import { Eye, EyeOff, Lock, UserPlus, UserRound } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';

export default function Register() {
  const navigate = useNavigate();
  const { register, loading, error } = useAuth();
  const { t } = useI18n();

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      await register({ name, username, password });
      navigate('/', { replace: true });
    } catch {
      // Error state is exposed by auth context.
    }
  };

  return (
    <AuthLayout
      variant="register"
      title={t('register.title')}
      subtitle="Chỉ mất vài giây để tạo tài khoản và bắt đầu mua sắm công nghệ chính hãng."
      footer={(
        <>
          {t('register.hasAccount')}{' '}
          <Link to="/login">{t('register.login')}</Link>
        </>
      )}
    >
      <form className="tp-auth-form" onSubmit={handleSubmit}>
        <div className="tp-auth-field">
          <label htmlFor="register-name">{t('register.name')}</label>
          <div className="tp-auth-input-wrap">
            <UserRound size={18} className="tp-auth-input-icon" />
            <input
              id="register-name"
              type="text"
              className="tp-auth-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('register.namePlaceholder')}
              autoComplete="name"
              required
            />
          </div>
        </div>

        <div className="tp-auth-field">
          <label htmlFor="register-username">Tên đăng nhập</label>
          <div className="tp-auth-input-wrap">
            <UserPlus size={18} className="tp-auth-input-icon" />
            <input
              id="register-username"
              type="text"
              className="tp-auth-input"
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase())}
              placeholder="vd: nam_phone"
              minLength={6}
              maxLength={20}
              pattern="[a-z][a-z0-9_]{5,19}"
              autoComplete="username"
              required
            />
          </div>
          <p className="tp-auth-hint">
            6–20 ký tự, chữ thường, số và dấu gạch dưới. Bắt đầu bằng chữ cái.
          </p>
        </div>

        <div className="tp-auth-field">
          <label htmlFor="register-password">{t('register.password')}</label>
          <div className="tp-auth-input-wrap">
            <Lock size={18} className="tp-auth-input-icon" />
            <input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              className="tp-auth-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t('register.passwordHint')}
              minLength={6}
              autoComplete="new-password"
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

        {error && <div className="tp-auth-alert is-error">{error}</div>}

        <button type="submit" className="tp-auth-submit" disabled={loading}>
          <UserPlus size={18} />
          {loading ? t('register.submitting') : t('register.submit')}
        </button>
      </form>
    </AuthLayout>
  );
}
