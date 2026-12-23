import React, { useState } from 'react';
import { authorize, getAccessToken, getPhoneNumber } from 'zmp-sdk/apis';
import { loginWithPassword, zaloLink, zaloLogin } from '@/api/authApi';
import logo from '@/assets/logo-roxy-v2.svg';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
  PhoneOutlineIcon,
  ShieldCheckOutlineIcon,
  UserOutlineIcon,
} from '@/components/icons';
import { Card, PrimaryButton, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';
import {
  isMiniAppAllowedRole,
  MINIAPP_ROLE_FORBIDDEN_MESSAGE,
  type UserInfo,
} from '@/types/auth';
import { clearAuthSession } from '@/utils/storage';

interface LoginPageProps {
  onLoginSuccess: (user: UserInfo) => void;
  onBackToGuest: () => void;
  loginReason?: string;
}

type AuthStep = 'login' | 'link';

function extractAccessToken(tokenRes: unknown): string {
  if (typeof tokenRes === 'string') {
    return tokenRes.trim();
  }
  if (
    tokenRes &&
    typeof tokenRes === 'object' &&
    'accessToken' in tokenRes &&
    typeof (tokenRes as { accessToken?: unknown }).accessToken === 'string'
  ) {
    return ((tokenRes as { accessToken: string }).accessToken || '').trim();
  }
  return '';
}

function isZaloPermissionRejected(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = e.code;
  const msg = String(e.message || '').toLowerCase();
  return (
    code === -201 ||
    code === -202 ||
    code === -1401 ||
    msg.includes('deny') ||
    msg.includes('denied') ||
    msg.includes('reject') ||
    msg.includes('cancel') ||
    msg.includes('permission') ||
    msg.includes('từ chối')
  );
}

function extractApiErrorMessage(err: any, fallbackMessage: string): string {
  if (err?.message === MINIAPP_ROLE_FORBIDDEN_MESSAGE) {
    return MINIAPP_ROLE_FORBIDDEN_MESSAGE;
  }
  const resData = err?.response?.data;
  const apiMsg = resData?.message;
  const validationErrors =
    resData?.errors && typeof resData.errors === 'object'
      ? ([] as unknown[])
          .concat(...Object.values(resData.errors))
          .filter(Boolean)
          .join(' ')
      : '';

  if (typeof apiMsg === 'string' && apiMsg.trim()) {
    return apiMsg.trim();
  }
  if (validationErrors) {
    return validationErrors;
  }
  if (typeof resData?.title === 'string' && resData.title.trim()) {
    return resData.title.trim();
  }
  if (typeof resData === 'string' && resData.trim()) {
    return resData.trim();
  }
  if (err?.response) {
    return `${fallbackMessage} (Mã lỗi ${err.response.status}).`;
  }
  return 'Không thể kết nối đến máy chủ Roxy Academy. Vui lòng kiểm tra kết nối mạng và thử lại.';
}

export default function LoginPage({
  onLoginSuccess,
  onBackToGuest,
  loginReason,
}: LoginPageProps) {
  const { completeLogin } = useAuth();
  const [step, setStep] = useState<AuthStep>('login');
  const [pendingAccessToken, setPendingAccessToken] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<string>('');

  const [devPhone, setDevPhone] = useState<string>('');
  const [devPassword, setDevPassword] = useState<string>('');
  const [showDevPassword, setShowDevPassword] = useState<boolean>(false);
  const [devLoading, setDevLoading] = useState<boolean>(false);

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');
  const canShowDevLogin = import.meta.env.DEV && isLocalhost;

  const finalizeAuthenticatedSession = async (payload: {
    accessToken: string;
    expiresAt: string;
    user: UserInfo;
  }) => {
    if (!isMiniAppAllowedRole(payload.user?.role)) {
      await clearAuthSession();
      setServerError(MINIAPP_ROLE_FORBIDDEN_MESSAGE);
      return;
    }

    const verifiedUser = await completeLogin(payload);
    onLoginSuccess(verifiedUser);
  };

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!import.meta.env.DEV || !canShowDevLogin) return;

    setServerError('');

    const cleanPhone = devPhone.trim();
    if (!cleanPhone || !devPassword) {
      setServerError('Vui lòng nhập đầy đủ số điện thoại và mật khẩu.');
      return;
    }

    setDevLoading(true);
    try {
      const data = await loginWithPassword(cleanPhone, devPassword);
      await finalizeAuthenticatedSession({
        accessToken: data.accessToken,
        expiresAt: data.expiresAt,
        user: data.user,
      });
    } catch (err: any) {
      if (err?.response?.status === 401 && !err?.response?.data?.message) {
        setServerError('Số điện thoại hoặc mật khẩu không chính xác.');
      } else {
        setServerError(
          extractApiErrorMessage(err, 'Yêu cầu đăng nhập không hợp lệ')
        );
      }
    } finally {
      setDevLoading(false);
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    setServerError('');

    let resolvedAccessToken = '';
    try {
      const tokenRes: unknown = await getAccessToken({});
      resolvedAccessToken = extractAccessToken(tokenRes);
    } catch (err: unknown) {
      if (isZaloPermissionRejected(err)) {
        setLoading(false);
        onBackToGuest();
        return;
      }
      setLoading(false);
      setServerError(
        'Không thể lấy mã xác thực từ Zalo. Vui lòng mở ứng dụng trong Zalo và thử lại.'
      );
      return;
    }

    if (!resolvedAccessToken) {
      setLoading(false);
      setServerError(
        'Không lấy được mã xác thực từ Zalo (hoặc bạn đang mở trên trình duyệt ngoài ứng dụng Zalo).'
      );
      return;
    }

    try {
      const res = await zaloLogin({ accessToken: resolvedAccessToken });
      if (res.needsLink) {
        setPendingAccessToken(resolvedAccessToken);
        setServerError('');
        setStep('link');
        return;
      }

      if (!res.accessToken || !res.user) {
        setServerError('Phản hồi đăng nhập từ máy chủ chưa hợp lệ.');
        return;
      }

      await finalizeAuthenticatedSession({
        accessToken: res.accessToken,
        expiresAt: res.expiresAt || '',
        user: res.user,
      });
    } catch (err: any) {
      setServerError(
        extractApiErrorMessage(err, 'Yêu cầu đăng nhập không hợp lệ')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLinkAccount = async () => {
    setLoading(true);
    setServerError('');

    try {
      const authData = await authorize({
        scopes: ['scope.userPhonenumber'],
      });
      if (!authData || authData['scope.userPhonenumber'] !== true) {
        setLoading(false);
        onBackToGuest();
        return;
      }
    } catch {
      setLoading(false);
      onBackToGuest();
      return;
    }

    let resolvedAccessToken = pendingAccessToken;
    try {
      const tokenRes: unknown = await getAccessToken({});
      const freshToken = extractAccessToken(tokenRes);
      if (freshToken) {
        resolvedAccessToken = freshToken;
      }
    } catch (err: unknown) {
      if (isZaloPermissionRejected(err)) {
        setLoading(false);
        onBackToGuest();
        return;
      }
    }

    let resolvedPhoneToken = '';
    try {
      const phoneRes = await getPhoneNumber({});
      if (phoneRes && typeof phoneRes === 'object') {
        if (typeof phoneRes.token === 'string' && phoneRes.token.trim()) {
          resolvedPhoneToken = phoneRes.token.trim();
        } else if (
          typeof phoneRes.number === 'string' &&
          phoneRes.number.trim()
        ) {
          resolvedPhoneToken = phoneRes.number.trim();
        }
      }
    } catch (err: unknown) {
      if (isZaloPermissionRejected(err)) {
        setLoading(false);
        onBackToGuest();
        return;
      }
    }

    if (!resolvedAccessToken || !resolvedPhoneToken) {
      setLoading(false);
      setServerError(
        'Không lấy được mã xác nhận số điện thoại từ Zalo. Vui lòng thử lại trong ứng dụng Zalo.'
      );
      return;
    }

    try {
      const res = await zaloLink({
        accessToken: resolvedAccessToken,
        phoneToken: resolvedPhoneToken,
      });

      await finalizeAuthenticatedSession({
        accessToken: res.accessToken,
        expiresAt: res.expiresAt,
        user: res.user,
      });
    } catch (err: any) {
      setServerError(
        extractApiErrorMessage(err, 'Không thể liên kết tài khoản')
      );
    } finally {
      setLoading(false);
    }
  };

  const isLinkStep = step === 'link';

  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center bg-mint-canvas px-4 pb-6"
      style={{ paddingTop: 'var(--roxy-screen-safe-top)' }}
    >
      <div className="mb-3 w-full max-w-md">
        <button
          type="button"
          onClick={onBackToGuest}
          disabled={loading || devLoading}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại trang khách</span>
        </button>
      </div>

      <Card large className="w-full max-w-md p-6 sm:p-8">
        {/* Header Thương hiệu Roxy Academy */}
        <div className="text-center">
          <img
            src={logo}
            alt="Roxy Academy"
            className="mx-auto mb-3.5 h-16 w-auto"
          />
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            {isLinkStep
              ? 'XÁC NHẬN ĐỊNH DANH TÀI KHOẢN'
              : 'TÀI KHOẢN PHỤ HUYNH & GIÁO VIÊN'}
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
            {isLinkStep ? 'Liên kết tài khoản' : 'Đăng nhập Roxy Academy'}
          </h1>
        </div>

        {/* Lý do chuyển tới đăng nhập (nếu bấm từ tính năng riêng tư / đăng ký khóa học) */}
        {!isLinkStep && loginReason && (
          <div className="mt-4 rounded-card border border-teal/20 bg-mint-canvas/70 px-3.5 py-2.5 text-xs text-teal font-medium">
            {loginReason}
          </div>
        )}

        {/* Giải thích theo từng bước */}
        {isLinkStep ? (
          <div className="mt-4 rounded-card border border-line bg-surface-subtle p-4 text-xs leading-relaxed text-ink-secondary space-y-2">
            <div className="flex items-start gap-2.5">
              <ShieldCheckOutlineIcon className="h-5 w-5 shrink-0 text-teal mt-0.5" />
              <div>
                <p className="font-bold text-ink">
                  Vì sao cần xác nhận số điện thoại?
                </p>
                <p className="mt-1">
                  Tài khoản của bạn chưa được gắn định danh tại Roxy Academy.
                  Vui lòng xác nhận <strong>số điện thoại</strong> để đối chiếu
                  với tài khoản Phụ huynh / Giáo viên đã được trung tâm tạo sẵn
                  và gắn định danh cho các lần đăng nhập sau.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-card border border-line bg-surface-subtle p-4 text-xs leading-relaxed text-ink-secondary space-y-2">
            <div className="flex items-start gap-2.5">
              <ShieldCheckOutlineIcon className="h-5 w-5 shrink-0 text-teal mt-0.5" />
              <div>
                <p className="font-bold text-ink">
                  Truy cập thông tin học tập tại Roxy Academy
                </p>
                <p className="mt-1">
                  Đăng nhập để xem lịch học, điểm danh, bài tập, sao thưởng và
                  học phí. Nếu đây là lần đầu sử dụng, ứng dụng sẽ mời bạn liên
                  kết số điện thoại với hồ sơ trung tâm ở bước tiếp theo.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Khung thông báo lỗi trả về từ Server */}
        {serverError && (
          <div
            role="alert"
            className="mt-4 rounded-card border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangleOutlineIcon className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-rose-900">
                  {isLinkStep
                    ? 'Liên kết tài khoản chưa thành công'
                    : 'Đăng nhập chưa thành công'}
                </p>
                <p className="mt-0.5 leading-relaxed">{serverError}</p>
              </div>
            </div>
          </div>
        )}

        {/* Các nút hành động chính */}
        <div className="mt-5 space-y-2.5">
          {isLinkStep ? (
            <PrimaryButton
              onClick={handleLinkAccount}
              disabled={loading || devLoading}
              className="w-full py-3 text-sm"
            >
              {loading ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin text-teal"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v8H4z"
                    />
                  </svg>
                  <span>Đang liên kết tài khoản...</span>
                </>
              ) : (
                <>
                  <PhoneOutlineIcon className="h-4 w-4 text-teal" />
                  <span>Liên kết tài khoản</span>
                </>
              )}
            </PrimaryButton>
          ) : (
            <PrimaryButton
              onClick={handleLogin}
              disabled={loading || devLoading}
              className="w-full py-3 text-sm"
            >
              {loading ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin text-teal"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v8H4z"
                    />
                  </svg>
                  <span>Đang đăng nhập...</span>
                </>
              ) : (
                <>
                  <UserOutlineIcon className="h-4 w-4 text-teal" />
                  <span>Đăng nhập</span>
                </>
              )}
            </PrimaryButton>
          )}

          <SecondaryButton
            onClick={onBackToGuest}
            disabled={loading || devLoading}
            className="w-full py-2.5 text-sm"
          >
            <span>Để sau</span>
          </SecondaryButton>
        </div>

        {!isLinkStep && import.meta.env.DEV && canShowDevLogin && (
          <form
            onSubmit={handleDevLogin}
            className="mt-6 rounded-card border border-dashed border-line-strong bg-surface-subtle p-4 space-y-3"
          >
            <p className="text-xs font-bold text-teal">
              Đăng nhập thử — chỉ dùng để test trên máy tính
            </p>

            <div>
              <label
                htmlFor="dev-login-phone"
                className="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1"
              >
                Số điện thoại
              </label>
              <input
                id="dev-login-phone"
                type="tel"
                autoComplete="username"
                disabled={loading || devLoading}
                placeholder="Nhập số điện thoại"
                value={devPhone}
                onChange={(e) => setDevPhone(e.target.value)}
                className="w-full rounded-pill border border-line bg-surface px-4 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="dev-login-password"
                className="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <input
                  id="dev-login-password"
                  type={showDevPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={loading || devLoading}
                  placeholder="Nhập mật khẩu"
                  value={devPassword}
                  onChange={(e) => setDevPassword(e.target.value)}
                  className="w-full rounded-pill border border-line bg-surface pl-4 pr-10 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowDevPassword((prev) => !prev)}
                  aria-label={showDevPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-ink-muted hover:text-ink-secondary cursor-pointer"
                >
                  {showDevPassword ? (
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                    </svg>
                  ) : (
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <SecondaryButton
              type="submit"
              disabled={loading || devLoading}
              className="w-full min-h-[40px] py-2 text-xs font-semibold"
            >
              {devLoading ? 'Đang đăng nhập...' : 'Đăng nhập thử'}
            </SecondaryButton>
          </form>
        )}

        {/* Chân thẻ thông tin hỗ trợ */}
        <div className="mt-6 border-t border-line/70 pt-4 text-center text-[11px] text-ink-muted space-y-1">
          <p>Roxy Academy • P. Bình Trưng, TP.HCM</p>
          <p>Hotline hỗ trợ phụ huynh: 0326 538 824</p>
        </div>
      </Card>
    </div>
  );
}
