import { BrandLogo } from './BrandLogo';
import googleLogo from '../assets/google-g.png';
import { useSafeTimers } from '../hooks/useSafeTimers';
import React, { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { FieldError } from './common/FieldError';
import { isValidEmail, validatePasswordComplexity } from '../utils/formValidation';
import {
  X,
  Sparkles,
  Shield,
  Crown,
  User,
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  CheckCircle2,
  ArrowLeft,
  RefreshCw,
  Check,
  AlertCircle,
  Gift,
  Tag,
  Loader2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { SocialShareLinks } from './SocialShareLinks';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'login' | 'register';
  onSuccess?: (mode?: 'login' | 'register') => void;
  recovery?: { email?: string; token?: string };
  onForgotPassword?: () => void;
  onOtpVerified?: (email: string, token: string) => void;
}

type ModalView = 'auth' | 'forgot_email' | 'forgot_otp' | 'forgot_reset' | 'forgot_success';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'login',
  onSuccess,
  recovery,
  onForgotPassword,
  onOtpVerified,
}) => {
  const { login, register, loginDemo, loginWithGoogle, resetPasswordAuth } = useAuth();
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const { setSafeTimeout } = useSafeTimers();
  const recoveryMode = recovery ? (recovery.token && recovery.email ? 'forgot_reset' : 'forgot_email') : 'auth';
  const [view, setView] = useState<ModalView>(recoveryMode);
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const referralRequestId = useRef(0);
  const [referralStatus, setReferralStatus] = useState<{
    checking: boolean;
    valid?: boolean;
    message?: string;
    referrer_name?: string;
  }>({ checking: false });

  // Forgot password flow states
  const [forgotEmail, setForgotEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);

  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const [authValidated, setAuthValidated] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoadFailed, setGoogleLoadFailed] = useState(false);
  const googleButton = useRef<HTMLDivElement>(null);
  const finishGoogleSignIn = useEffectEvent(async ({ credential }: { credential?: string }) => {
    if (!credential || submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    setError('');
    try {
      await loginWithGoogle(credential, referralCode.trim() || undefined);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Xác thực Google không thành công.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  });

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setView(recoveryMode);
    if (recoveryMode !== 'auth') {
      setForgotEmail(recovery?.email ?? '');
      setResetToken(recovery?.token ?? null);
    }
    setAuthValidated(false);
    setError('');
    setInfoMessage('');
  }, [isOpen, initialTab, recoveryMode, recovery?.email, recovery?.token]);

  // Countdown timer for resend OTP
  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setInterval(() => {
      setResendCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCountdown]);

  // Google GIS initialization
  useEffect(() => {
    if (!googleClientId || !isOpen || view !== 'auth') return;
    const scriptId = 'google-identity-services';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    const ready = () => {
      const available = Boolean((window as any).google?.accounts?.id);
      setGoogleReady(available);
      if (available) setGoogleLoadFailed(false);
    };
    if (script) {
      script.addEventListener('load', ready);
      ready();
      return () => script?.removeEventListener('load', ready);
    }
    script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', ready);
    script.addEventListener('error', () => {
      script?.remove();
      setGoogleReady(false);
      setGoogleLoadFailed(true);
    }, { once: true });
    document.head.appendChild(script);
    return () => script?.removeEventListener('load', ready);
  }, [googleClientId, isOpen, view]);

  useEffect(() => {
    const host = googleButton.current;
    const google = (window as any).google?.accounts?.id;
    if (!googleReady || !googleClientId || !isOpen || view !== 'auth' || !host || !google) return;

    google.initialize({ client_id: googleClientId, callback: (response: { credential?: string }) => void finishGoogleSignIn(response) });
    google.renderButton(host, { theme: 'outline', size: 'large', text: tab === 'login' ? 'signin_with' : 'signup_with', locale: 'vi' });
    return () => host.replaceChildren();
  }, [googleClientId, googleReady, isOpen, tab, view]);

  const checkReferralCode = useCallback(async (rawCode: string) => {
    const requestId = ++referralRequestId.current;
    const clean = rawCode.trim().toUpperCase();
    if (!clean) {
      setReferralStatus({ checking: false });
      return;
    }
    setReferralStatus({ checking: true });
    try {
      const res = await api.validateReferralCode(clean);
      if (requestId !== referralRequestId.current) return;
      setReferralStatus({
        checking: false,
        valid: res.valid,
        message: res.message,
        referrer_name: res.referrer_name,
      });
    } catch (error) {
      if (requestId !== referralRequestId.current) return;
      setReferralStatus({
        checking: false,
        message: error instanceof Error ? error.message : 'Chưa kiểm tra được mã. Vui lòng thử lại.',
      });
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      const storedRef = localStorage.getItem('referral_code') || sessionStorage.getItem('referral_code') || '';
      if (storedRef && !referralCode) {
        setReferralCode(storedRef);
        void checkReferralCode(storedRef);
      }
    }
  }, [isOpen, referralCode, checkReferralCode]);

  if (!isOpen) return null;

  const nameError = tab === 'register' && (fullName.trim().length < 2 || fullName.trim().length > 100)
    ? 'Nhập họ và tên từ 2 đến 100 ký tự.' : null;
  const emailError = !isValidEmail(email) ? 'Nhập địa chỉ email hợp lệ.' : null;
  const passwordError = tab === 'register' ? validatePasswordComplexity(password) : !password ? 'Nhập mật khẩu.' : null;
  const confirmError = tab === 'register' && confirmPassword !== password ? 'Mật khẩu nhập lại chưa khớp.' : null;

  // Password strength calculator
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { label: '', score: 0, color: 'bg-slate-200', text: '' };
    if (pass.length < 8) return { label: 'Yếu (Tối thiểu 8 ký tự)', score: 1, color: 'bg-rose-500', text: 'text-rose-600' };
    
    let score = 1;
    const hasLetters = /[a-zA-Z]/.test(pass);
    const hasNumbers = /[0-9]/.test(pass);
    const hasSpecialOrUpper = /[^a-z0-9]/.test(pass);

    if (hasLetters && hasNumbers) score = 2;
    if (pass.length >= 8 && hasLetters && hasNumbers && hasSpecialOrUpper) score = 3;

    if (score === 1) return { label: 'Yếu', score: 1, color: 'bg-rose-500', text: 'text-rose-600' };
    if (score === 2) return { label: 'Trung bình', score: 2, color: 'bg-amber-500', text: 'text-amber-600' };
    return { label: 'Mạnh', score: 3, color: 'bg-emerald-500', text: 'text-emerald-600' };
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || isSubmitting) return;
    setAuthValidated(true);
    setError('');
    if (nameError || emailError || passwordError || confirmError) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      if (tab === 'login') {
        await login(email.trim(), password);
        if (onSuccess) onSuccess('login');
      } else {
        if (referralCode.trim() && referralStatus.valid === false) {
          throw new Error('Mã giới thiệu không tồn tại. Vui lòng kiểm tra lại hoặc xóa trống.');
        }
        if (referralCode.trim()) {
          await register(fullName.trim(), email.trim(), password, referralCode.trim());
        } else {
          await register(fullName.trim(), email.trim(), password);
        }
        if (onSuccess) onSuccess('register');
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Thao tác không thành công, vui lòng kiểm tra lại');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleQuickDemo = async (role: 'student' | 'vip' | 'admin') => {
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      await loginDemo(role);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Lỗi khi đăng nhập demo');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  // --- FORGOT PASSWORD HANDLERS ---
  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    const targetEmail = forgotEmail.trim();
    if (!targetEmail) {
      setError('Vui lòng nhập địa chỉ email đã đăng ký.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await api.forgotPassword(targetEmail);
      if (res.dev_otp) setDevOtp(res.dev_otp);
      setResendCountdown(60);
      setInfoMessage(res.message || 'Mã OTP đã được gửi đến email của bạn.');
      setView('forgot_otp');
    } catch (err: any) {
      setError(err.message || 'Không thể gửi mã xác nhận. Vui lòng kiểm tra lại email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCountdown > 0 || isSubmitting) return;
    setError('');
    setInfoMessage('');
    setIsSubmitting(true);
    try {
      const res = await api.forgotPassword(forgotEmail.trim());
      if (res.dev_otp) setDevOtp(res.dev_otp);
      setResendCountdown(60);
      setInfoMessage('Đã gửi lại mã OTP mới vào email của bạn.');
    } catch (err: any) {
      setError(err.message || 'Gửi lại mã OTP thất bại. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    const cleanOtp = otpCode.trim();
    if (!cleanOtp || cleanOtp.length < 6) {
      setError('Vui lòng nhập đủ 6 chữ số mã OTP.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await api.verifyOTP(forgotEmail.trim(), cleanOtp);
      if (onOtpVerified) {
        onOtpVerified(forgotEmail.trim(), res.reset_token);
        return;
      }
      setResetToken(res.reset_token);
      setInfoMessage('Xác thực OTP thành công! Hãy tạo mật khẩu mới.');
      setView('forgot_reset');
    } catch (err: any) {
      setError(err.message || 'Mã OTP không chính xác hoặc đã hết hạn.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const newPasswordError = validatePasswordComplexity(newPassword, 'Mật khẩu mới');
    if (newPasswordError) {
      setError(newPasswordError);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Mật khẩu nhập lại không trùng khớp. Vui lòng kiểm tra lại.');
      return;
    }

    setIsSubmitting(true);
    try {
      await resetPasswordAuth({
        email: forgotEmail.trim(),
        reset_token: resetToken || undefined,
        otp: otpCode.trim() || undefined,
        new_password: newPassword,
        confirm_password: confirmNewPassword,
      });
      setView('forgot_success');
      setInfoMessage('Mật khẩu đã được cập nhật thành công!');
      setSafeTimeout(() => {
        onSuccess?.('login');
        onClose();
      }, 1600);
    } catch (err: any) {
      setError(err.message || 'Không thể đổi mật khẩu. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetAllViews = () => {
    setView('auth');
    setError('');
    setInfoMessage('');
    setOtpCode('');
    setDevOtp(null);
    setResetToken(null);
    setNewPassword('');
    setConfirmNewPassword('');
    const storedRef = localStorage.getItem('referral_code') || sessionStorage.getItem('referral_code') || '';
    if (storedRef) {
      setReferralCode(storedRef);
      void checkReferralCode(storedRef);
    } else {
      setReferralCode('');
      setReferralStatus({ checking: false });
    }
  };

  const regStrength = getPasswordStrength(password);
  const resetStrength = getPasswordStrength(newPassword);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="p-6 pb-4 bg-gradient-to-b from-blue-50/80 to-transparent relative shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="mb-3">
            <BrandLogo size="md" showSubtitle={true} subtitle="Nền tảng luyện thi thích ứng & Gia sư AI cá nhân hóa" />
          </div>

          {/* Local development demo accounts */}
          {import.meta.env.DEV && view === 'auth' && (
            <div className="mt-4 p-3.5 bg-gradient-to-r from-blue-50 via-indigo-50 to-amber-50 border border-blue-200/80 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  Đăng nhập 1-Click tài khoản có sẵn (Demo):
                </span>
                <span className="text-[10px] text-slate-400">Không cần mật khẩu</span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                {/* Free Student */}
                <button
                  type="button"
                  onClick={() => handleQuickDemo('student')}
                  disabled={isSubmitting}
                  className="p-2 sm:p-2.5 border border-blue-200 bg-white hover:bg-blue-100/70 rounded-xl text-left transition-all flex flex-col justify-between group cursor-pointer shadow-2xs hover:shadow-xs disabled:opacity-50"
                  title="Học viên Gói Thường: Part 1-7, 30 từ vựng, 15 lượt AI mỗi 24 giờ"
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <div className="p-1 bg-[#1E3A8A] text-white rounded-md shrink-0">
                      <User className="w-3 h-3" />
                    </div>
                    <span className="text-[11px] font-bold text-blue-900 group-hover:text-blue-700">Gói Thường</span>
                  </div>
                  <div className="text-[10px] text-blue-700/80 font-mono truncate">student@toeicai.vn</div>
                  <div className="text-[9px] text-slate-500 mt-0.5 truncate">Luyện Part 1-7</div>
                </button>

                {/* VIP Member */}
                <button
                  type="button"
                  onClick={() => handleQuickDemo('vip')}
                  disabled={isSubmitting}
                  className="p-2 sm:p-2.5 border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-amber-100/80 hover:from-amber-100 hover:to-amber-200 rounded-xl text-left transition-all flex flex-col justify-between group cursor-pointer shadow-2xs hover:shadow-xs ring-1 ring-amber-300 disabled:opacity-50"
                  title="Học viên Gói VIP: Mở toàn bộ đề ETS, 150 lượt AI mỗi 24 giờ, Song ngữ"
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <div className="p-1 bg-amber-500 text-white rounded-md shrink-0">
                      <Crown className="w-3 h-3 fill-white" />
                    </div>
                    <span className="text-[11px] font-black text-amber-950 group-hover:text-amber-800">VIP Pro 👑</span>
                  </div>
                  <div className="text-[10px] text-amber-800 font-mono truncate">vip@toeicai.vn</div>
                  <div className="text-[9px] text-amber-700/90 mt-0.5 truncate">Toàn bộ đề ETS</div>
                </button>

                {/* Admin */}
                <button
                  type="button"
                  onClick={() => handleQuickDemo('admin')}
                  disabled={isSubmitting}
                  className="p-2 sm:p-2.5 border border-slate-300 bg-white hover:bg-slate-100 rounded-xl text-left transition-all flex flex-col justify-between group cursor-pointer shadow-2xs hover:shadow-xs disabled:opacity-50"
                  title="Quản trị viên: Toàn quyền hệ thống, Gemini API keys, duyệt báo lỗi"
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <div className="p-1 bg-slate-800 text-white rounded-md shrink-0">
                      <Shield className="w-3 h-3" />
                    </div>
                    <span className="text-[11px] font-bold text-slate-900 group-hover:text-slate-700">Admin</span>
                  </div>
                  <div className="text-[10px] text-slate-600 font-mono truncate">admin@toeicai.vn</div>
                  <div className="text-[9px] text-slate-500 mt-0.5 truncate">Toàn quyền HT</div>
                </button>
              </div>
            </div>
          )}

          {/* Form Tabs (When in auth view) */}
          {view === 'auth' ? (
            <div className="flex bg-slate-200/80 p-1 rounded-xl mt-4">
              <button
                type="button"
                onClick={() => {
                    setTab('login');
                    setAuthValidated(false);
                  setError('');
                  setInfoMessage('');
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  tab === 'login' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng nhập tài khoản
              </button>
              <button
                type="button"
                onClick={() => {
                    setTab('register');
                    setAuthValidated(false);
                  setError('');
                  setInfoMessage('');
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  tab === 'register' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng ký mới
              </button>
            </div>
          ) : (
            /* Forgot Password Breadcrumb navigation */
            <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-200/80">
              <button
                type="button"
                onClick={resetAllViews}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Quay lại Đăng nhập
              </button>
              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
                {view === 'forgot_email' && 'Bước 1: Nhập Email'}
                {view === 'forgot_otp' && 'Bước 2: Xác thực OTP'}
                {view === 'forgot_reset' && 'Bước 3: Mật khẩu mới'}
                {view === 'forgot_success' && 'Thành công!'}
              </span>
            </div>
          )}
        </div>

        {/* ========================================================
            VIEW 1: STANDARD LOGIN / REGISTER FORM
        ======================================================== */}
        {view === 'auth' && (
          <form noValidate onSubmit={handleAuthSubmit} className="p-6 pt-2 overflow-y-auto space-y-3.5">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}
            {infoMessage && (
              <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 text-xs rounded-xl font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600" />
                <span>{infoMessage}</span>
              </div>
            )}

            {tab === 'register' && (
              <div>
                <label htmlFor="auth-full-name" className="block text-xs font-semibold text-slate-700 mb-1">Họ và tên</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    id="auth-full-name"
                    aria-invalid={authValidated && Boolean(nameError)}
                    aria-describedby={authValidated && nameError ? 'auth-name-error' : undefined}
                    required
                    placeholder="Nguyễn Văn A"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                  />
                </div>
                <FieldError id="auth-name-error" message={authValidated ? nameError : null} />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  id="auth-email"
                  aria-invalid={authValidated && Boolean(emailError)}
                  aria-describedby={authValidated && emailError ? 'auth-email-error' : undefined}
                  required
                  placeholder="ban@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                />
              </div>
              <FieldError id="auth-email-error" message={authValidated ? emailError : null} />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-password" className="text-xs font-semibold text-slate-700">Mật khẩu</label>
                {tab === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onForgotPassword) { onForgotPassword(); return; }
                      setView('forgot_email');
                      setForgotEmail(email);
                      setError('');
                      setInfoMessage('');
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer transition-colors"
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="auth-password"
                  aria-invalid={authValidated && Boolean(passwordError)}
                  aria-describedby={authValidated && passwordError ? 'auth-password-error' : undefined}
                  required
                  minLength={tab === 'register' ? 8 : undefined}
                  maxLength={tab === 'register' ? 128 : undefined}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Password strength indicator on register */}
              <FieldError id="auth-password-error" message={authValidated ? passwordError : null} />
              {tab === 'register' && password && (
                <div className="mt-1.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-500">Độ mạnh mật khẩu:</span>
                    <span className={`font-bold ${regStrength.text}`}>{regStrength.label}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 h-1 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${regStrength.score >= 1 ? regStrength.color : 'bg-transparent'}`} />
                    <div className={`h-full ${regStrength.score >= 2 ? regStrength.color : 'bg-transparent'}`} />
                    <div className={`h-full ${regStrength.score >= 3 ? regStrength.color : 'bg-transparent'}`} />
                  </div>
                  <p className="text-[10px] text-slate-500">Yêu cầu: tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số.</p>
                </div>
              )}
            </div>

            {/* Confirm Password field on Register */}
            {tab === 'register' && (
              <div>
                <label htmlFor="auth-confirm-password" className="block text-xs font-semibold text-slate-700 mb-1">
                  Nhập lại mật khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    id="auth-confirm-password"
                    aria-invalid={authValidated && Boolean(confirmError)}
                    aria-describedby={authValidated && confirmError ? 'auth-confirm-error' : undefined}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`w-full pl-9 pr-10 py-2.5 bg-slate-50 border rounded-lg text-xs focus:outline-hidden focus:ring-2 transition-colors ${
                      confirmPassword && confirmPassword !== password
                        ? 'border-rose-300 focus:ring-rose-500 bg-rose-50/30'
                        : confirmPassword && confirmPassword === password
                        ? 'border-emerald-300 focus:ring-emerald-500 bg-emerald-50/20'
                        : 'border-slate-200 focus:ring-blue-500 focus:bg-white'
                    }`}
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={showConfirmPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <FieldError id="auth-confirm-error" message={authValidated ? confirmError : null} />
                {confirmPassword && (!authValidated || !confirmError) && (
                  <div className="mt-1 flex items-center gap-1 text-[11px]">
                    {confirmPassword === password ? (
                      <span className="text-emerald-600 font-medium flex items-center gap-1">
                        <Check className="w-3 h-3 text-emerald-500" /> Mật khẩu khớp
                      </span>
                    ) : (
                      <span className="text-rose-600 font-medium flex items-center gap-1">
                        <X className="w-3 h-3 text-rose-500" /> Mật khẩu chưa trùng khớp
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Referral Code field on Register */}
            {tab === 'register' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-referral-code" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 text-blue-600" />
                    <span>Mã giới thiệu</span>
                    <span className="text-[11px] font-normal text-slate-400">(nếu có)</span>
                  </label>
                  {referralStatus.checking ? (
                    <span className="text-[10px] text-blue-600 flex items-center gap-1">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" /> Đang kiểm tra...
                    </span>
                  ) : referralStatus.valid === true ? (
                    <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                      <Check className="w-3 h-3 text-emerald-600" /> Hợp lệ
                    </span>
                  ) : referralStatus.valid === false && referralCode.trim() ? (
                    <span className="text-[10px] text-rose-500 font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 text-rose-500" /> Không tồn tại
                    </span>
                  ) : null}
                </div>

                <div className="relative">
                  <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    id="auth-referral-code"
                    placeholder="VD: RT100001 (để người giới thiệu nhận hoa hồng)"
                    value={referralCode}
                    onChange={(e) => {
                      referralRequestId.current += 1;
                      const val = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                      setReferralCode(val);
                      setReferralStatus({ checking: false });
                      if (!val) {
                        localStorage.removeItem('referral_code');
                        sessionStorage.removeItem('referral_code');
                      }
                    }}
                    onBlur={() => {
                      if (referralCode.trim()) {
                        void checkReferralCode(referralCode);
                      } else {
                        setReferralStatus({ checking: false });
                      }
                    }}
                    className={`w-full pl-9 pr-20 py-2.5 bg-slate-50 border rounded-xl text-xs font-mono font-bold tracking-wider uppercase focus:outline-hidden focus:ring-2 transition-colors ${
                      referralStatus.valid === true
                        ? 'border-emerald-300 focus:ring-emerald-500 bg-emerald-50/20 text-emerald-800'
                        : referralStatus.valid === false && referralCode.trim()
                        ? 'border-rose-300 focus:ring-rose-500 bg-rose-50/20 text-rose-800'
                        : 'border-slate-200 focus:ring-blue-500 focus:bg-white text-slate-800'
                    }`}
                  />
                  {referralCode.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        void checkReferralCode(referralCode);
                      }}
                      disabled={referralStatus.checking}
                      className="absolute right-2 top-2 px-2 py-1 text-[10px] font-semibold bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg cursor-pointer transition-colors shadow-2xs"
                    >
                      Kiểm tra
                    </button>
                  )}
                </div>

                {referralStatus.valid === true && (
                  <p className="mt-1 text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                    <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span>
                      {referralStatus.message || `Mã hợp lệ từ ${referralStatus.referrer_name || 'người giới thiệu'}`} (Hoa hồng tự động ghi nhận khi bạn nâng cấp VIP)
                    </span>
                  </p>
                )}

                {referralStatus.valid === false && referralCode.trim() && (
                  <p className="mt-1 text-[11px] text-rose-500 font-medium flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 text-rose-500 shrink-0" />
                    <span>Mã giới thiệu không tồn tại. Vui lòng kiểm tra lại hoặc xóa trống nếu không có.</span>
                  </p>
                )}

                {!referralCode.trim() && (
                  <p className="mt-1 text-[10px] text-slate-400">
                    Nhập mã của bạn bè để người giới thiệu nhận hoa hồng và bạn nhận ưu đãi học tập.
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg transition-colors shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              {isSubmitting ? (
                'Đang xử lý...'
              ) : tab === 'login' ? (
                <>
                  <span>Đăng nhập</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <span>Tạo tài khoản & Bắt đầu</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {tab === 'register' && (
              <p className="text-[11px] text-slate-400 text-center mt-1">
                sau khi đăng ký, bạn có thể bỏ qua khảo sát và kiểm tra đầu vào.
              </p>
            )}

            {!googleReady && (
              <div className="space-y-1 text-center text-[11px] text-slate-500">
                <p>{googleLoadFailed ? 'Không tải được dịch vụ Google. Vui lòng mở lại cửa sổ đăng nhập để thử lại.' : googleClientId ? 'Đang tải Google…' : 'Google chưa được cấu hình.'}</p>
                <button
                  type="button"
                  onClick={() =>
                    setError(
                      `Tạo OAuth Client ID dạng Web application trong Google Cloud Console. Thêm ${window.location.origin} vào Authorized JavaScript origins, rồi đặt cùng Client ID vào VITE_GOOGLE_CLIENT_ID và GOOGLE_OAUTH_CLIENT_ID.`
                    )
                  }
                  className="underline underline-offset-2"
                >
                  Cách cấu hình Google
                </button>
              </div>
            )}
            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2.5 text-slate-400 font-semibold tracking-wider text-[10px]">
                  Hoặc
                </span>
              </div>
            </div>

            <div ref={googleButton} id="google-auth-button" className="flex min-w-0 justify-center overflow-hidden" />
            {!googleReady && <button
              type="button"
              disabled
              className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-300 hover:border-slate-400 text-slate-700 font-semibold text-xs rounded-lg transition-all shadow-xs flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
            >
              <img src={googleLogo} alt="" width={18} height={18} className="shrink-0" />
              {tab === 'login' ? 'Đăng nhập với Google' : 'Đăng ký bằng Google'}
            </button>}

            <SocialShareLinks className="justify-center pt-1" />
          </form>
        )}

        {/* ========================================================
            VIEW 2: FORGOT PASSWORD - STEP 1 (ENTER EMAIL)
        ======================================================== */}
        {view === 'forgot_email' && (
          <form onSubmit={handleRequestOtp} className="p-6 pt-4 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Quên mật khẩu?</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Nhập địa chỉ email đăng ký tài khoản của bạn. Hệ thống sẽ gửi mã xác thực OTP 6 số để bạn đặt lại mật khẩu.
              </p>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Địa chỉ Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  id="forgot-email"
                  required
                  placeholder="ban@example.com"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !forgotEmail.trim()}
              className="w-full py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg transition-colors shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                'Đang gửi mã...'
              ) : (
                <>
                  <span>Gửi mã OTP về Email</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={resetAllViews}
              className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition-colors cursor-pointer text-center block"
            >
              ← Quay lại đăng nhập
            </button>
          </form>
        )}

        {/* ========================================================
            VIEW 3: FORGOT PASSWORD - STEP 2 (ENTER OTP)
        ======================================================== */}
        {view === 'forgot_otp' && (
          <form onSubmit={handleVerifyOtp} className="p-6 pt-4 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Xác thực mã OTP</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Mã xác thực gồm 6 chữ số đã được gửi tới email <strong className="text-slate-700">{forgotEmail}</strong>.
              </p>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            {infoMessage && (
              <div className="p-3 bg-blue-50 border border-blue-200 text-blue-800 text-xs rounded-xl font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600" />
                <span>{infoMessage}</span>
              </div>
            )}

            {/* Helpful Dev / Demo badge for local evaluation */}
            {devOtp && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center justify-between">
                <span className="font-mono text-[11px]">
                  Mã OTP Demo: <strong className="font-bold text-amber-950 text-sm tracking-wider">{devOtp}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setOtpCode(devOtp)}
                  className="px-2 py-1 bg-amber-200/80 hover:bg-amber-300 text-amber-900 font-bold rounded-lg text-[10px] cursor-pointer"
                >
                  Tự động điền
                </button>
              </div>
            )}

            <div>
              <label htmlFor="otp-input" className="block text-xs font-semibold text-slate-700 mb-1 text-center">
                Nhập mã OTP 6 số
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                <input
                  type="text"
                  id="otp-input"
                  required
                  maxLength={6}
                  autoFocus
                  placeholder="123456"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full pl-9 pr-3 py-3 bg-slate-50 border-2 border-blue-300 rounded-lg text-center font-mono text-xl font-black tracking-[0.5em] focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                />
              </div>
              <p className="text-[11px] text-slate-400 text-center mt-1">
                Mã xác thực và liên kết đặt lại mật khẩu có hiệu lực trong vòng 15 phút.
              </p>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || otpCode.length < 6}
              className="w-full py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg transition-colors shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                'Đang kiểm tra...'
              ) : (
                <>
                  <span>Xác nhận mã OTP</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setView('forgot_email')}
                className="text-xs text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              >
                ← Đổi email khác
              </button>
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resendCountdown > 0 || isSubmitting}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${isSubmitting ? 'animate-spin' : ''}`} />
                {resendCountdown > 0 ? `Gửi lại sau (${resendCountdown}s)` : 'Gửi lại mã OTP'}
              </button>
            </div>
          </form>
        )}

        {/* ========================================================
            VIEW 4: FORGOT PASSWORD - STEP 3 (NEW PASSWORD)
        ======================================================== */}
        {view === 'forgot_reset' && (
          <form onSubmit={handleResetPassword} className="p-6 pt-4 space-y-3.5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Đặt lại mật khẩu mới</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Tạo mật khẩu mới cho tài khoản <strong className="text-slate-700">{forgotEmail}</strong>.
              </p>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            {/* New Password */}
            <div>
              <label htmlFor="reset-new-password" className="block text-xs font-semibold text-slate-700 mb-1">
                Mật khẩu mới
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  id="reset-new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  placeholder="Tối thiểu 8 ký tự"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Password strength indicator */}
              {newPassword && (
                <div className="mt-1.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-500">Độ mạnh mật khẩu:</span>
                    <span className={`font-bold ${resetStrength.text}`}>{resetStrength.label}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 h-1 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${resetStrength.score >= 1 ? resetStrength.color : 'bg-transparent'}`} />
                    <div className={`h-full ${resetStrength.score >= 2 ? resetStrength.color : 'bg-transparent'}`} />
                    <div className={`h-full ${resetStrength.score >= 3 ? resetStrength.color : 'bg-transparent'}`} />
                  </div>
                </div>
              )}
            </div>

            {/* Confirm New Password */}
            <div>
              <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-slate-700 mb-1">
                Nhập lại mật khẩu mới
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showConfirmNewPassword ? 'text' : 'password'}
                  id="reset-confirm-password"
                  required
                  minLength={8}
                  maxLength={128}
                  placeholder="Nhập lại mật khẩu mới"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className={`w-full pl-9 pr-10 py-2.5 bg-slate-50 border rounded-lg text-xs focus:outline-hidden focus:ring-2 transition-colors ${
                    confirmNewPassword && confirmNewPassword !== newPassword
                      ? 'border-rose-300 focus:ring-rose-500 bg-rose-50/30'
                      : confirmNewPassword && confirmNewPassword === newPassword
                      ? 'border-emerald-300 focus:ring-emerald-500 bg-emerald-50/20'
                      : 'border-slate-200 focus:ring-blue-500 focus:bg-white'
                  }`}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showConfirmNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showConfirmNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {confirmNewPassword && (
                <div className="mt-1 flex items-center gap-1 text-[11px]">
                  {confirmNewPassword === newPassword ? (
                    <span className="text-emerald-600 font-medium flex items-center gap-1">
                      <Check className="w-3 h-3 text-emerald-500" /> Mật khẩu khớp
                    </span>
                  ) : (
                    <span className="text-rose-600 font-medium flex items-center gap-1">
                      <X className="w-3 h-3 text-rose-500" /> Mật khẩu chưa trùng khớp
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <div className="font-semibold text-slate-700">Yêu cầu bảo mật:</div>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-500">
                <li>Mật khẩu mới không được trùng với mật khẩu cũ.</li>
                <li>Độ dài tối thiểu 8 ký tự, gồm ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số.</li>
                <li>Nhập lại 2 lần phải chính xác và trùng nhau.</li>
              </ul>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || newPassword.length < 8 || newPassword !== confirmNewPassword}
              className="w-full py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg transition-colors shadow-xs disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-1"
            >
              {isSubmitting ? (
                'Đang cập nhật mật khẩu...'
              ) : (
                <>
                  <span>Cập nhật mật khẩu & Đăng nhập</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* ========================================================
            VIEW 5: FORGOT PASSWORD - SUCCESS NOTIFICATION
        ======================================================== */}
        {view === 'forgot_success' && (
          <div className="p-8 text-center space-y-4">
            <div className="w-16 h-16 mx-auto bg-emerald-100 text-emerald-600 rounded-md flex items-center justify-center shadow-lg shadow-emerald-500/10 animate-bounce">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">Đổi mật khẩu thành công!</h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Mật khẩu mới của bạn đã được cập nhật an toàn. Đang đăng nhập vào tài khoản...
              </p>
            </div>
            <div className="pt-2">
              <div className="inline-block h-1.5 w-24 bg-emerald-200 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-600 animate-pulse w-full" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
