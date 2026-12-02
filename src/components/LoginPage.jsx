import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { IconLock, IconShield } from './common/CustomIcons';
import logoImg from '../assets/logo.jpg';

export default function LoginPage({ onSuccess }) {
  const { login, loading, error } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) return;
    try {
      await login(username, password);
      setPassword('');
      onSuccess?.(); // notify parent to hide login page
    } catch {
      setPassword('');
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div style={{ position: 'relative', width: '100%', maxWidth: 420 }}>
        {/* Brand */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <img
            src={logoImg}
            alt="NITEK Logo"
            style={{
              width: 80,
              height: 80,
              borderRadius: '50%',
              margin: '0 auto 14px',
              objectFit: 'cover',
              border: '1px solid var(--border-color)',
              display: 'block',
            }}
          />
          <h1
            style={{
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: '-0.5px',
              color: 'var(--text-primary)',
              marginBottom: 6,
            }}
          >
            NITEK
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            Cổng quản trị &amp; vận hành nội bộ CLB Robotics &amp; IoT
          </p>
        </div>

        {/* Login Card */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-card)',
            borderRadius: 'var(--radius-xl)',
            padding: '28px 24px',
          }}
        >
          {/* Title */}
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: 'rgba(37,99,235,0.1)',
                border: '1px solid rgba(37,99,235,0.2)',
                marginBottom: 14,
              }}
            >
              <IconLock size={26} color="var(--accent-primary)" />
            </div>
            <h2
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: 'var(--text-primary)',
                margin: '0 0 6px 0',
              }}
            >
              ĐĂNG NHẬP HỆ THỐNG
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
              Khu vực hạn chế dành cho Ban quản trị được cấp quyền
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} autoComplete="off">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Username */}
              <div className="form-group">
                <label className="form-label" htmlFor="login-username">
                  Tên đăng nhập
                </label>
                <input
                  id="login-username"
                  type="text"
                  className="form-input"
                  placeholder="Nhập tài khoản nội bộ"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                  autoFocus
                />
              </div>

              {/* Password */}
              <div className="form-group">
                <label className="form-label" htmlFor="login-password">
                  Mật khẩu
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="form-input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>

              {/* Error */}
              {error && (
                <div
                  role="alert"
                  style={{
                    background: 'rgba(239,68,68,0.1)',
                    border: '1px solid rgba(239,68,68,0.3)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '10px 14px',
                    fontSize: 13,
                    color: 'var(--accent-danger)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  {error}
                </div>
              )}

              {/* Submit */}
              <button
                id="btn-login-submit"
                type="submit"
                className="btn btn-primary btn-lg"
                disabled={loading || !username.trim() || !password.trim()}
                style={{
                  width: '100%',
                  marginTop: 4,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                {loading ? (
                  <>
                    <span className="loading-spinner" /> Đang xác thực…
                  </>
                ) : (
                  <>
                    <IconLock size={16} /> Đăng nhập
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Security Notice */}
        <div
          style={{
            marginTop: 18,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontSize: 12,
            color: 'var(--text-muted)',
            textAlign: 'center',
          }}
        >
          <IconShield size={14} color="var(--accent-primary)" />
          <span>Xác thực máy chủ HttpOnly HMAC · Tự động khóa khi nhập sai nhiều lần</span>
        </div>
      </div>
    </div>
  );
}
