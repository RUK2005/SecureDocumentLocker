import React, { useEffect, useRef, useState } from 'react';
import {
  RecaptchaVerifier,
  type ConfirmationResult,
  signInWithPhoneNumber,
} from 'firebase/auth';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Smartphone,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { OtpInput } from './OtpInput';

export type AuthMethod = 'google' | 'email' | 'mobile';

interface AuthLandingProps {
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (params: {
    mode: 'login' | 'register';
    fullName?: string;
    email: string;
    password: string;
  }) => Promise<void>;
  onPhoneVerified: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  onClearError: () => void;
}

function mapPhoneError(err: unknown): string {
  const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Mobile sign-in is not enabled yet. Please use Google or Email.';
    case 'auth/billing-not-enabled':
      return 'SMS sign-in requires SMS billing. Please use Google or Email.';
    case 'auth/invalid-phone-number':
      return 'Enter a valid number with country code (e.g. +919876543210).';
    case 'auth/invalid-verification-code':
      return 'Invalid 6-digit code. Please try again.';
    case 'auth/code-expired':
      return 'This code expired. Please request a new one.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return 'Could not send or verify the SMS code. Please try again.';
  }
}

export function AuthLanding({
  onGoogleSignIn,
  onEmailSignIn,
  onPhoneVerified,
  isLoading,
  error,
  onClearError,
}: AuthLandingProps) {
  const [method, setMethod] = useState<AuthMethod>('google');
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [phone, setPhone] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        recaptchaRef.current.clear();
        recaptchaRef.current = null;
      }
    };
  }, []);

  const activeError = localError || error;
  const busy = isLoading || phoneBusy;

  const switchMethod = (next: AuthMethod) => {
    setMethod(next);
    setLocalError(null);
    onClearError();
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (emailMode === 'register' && fullName.trim().length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    await onEmailSignIn({
      mode: emailMode,
      fullName: fullName.trim(),
      email: trimmedEmail,
      password,
    });
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();

    const normalized = phone.replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{6,14}$/.test(normalized)) {
      setLocalError('Include country code (e.g. +919876543210).');
      return;
    }

    setPhoneBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'phone-recaptcha-container', {
          size: 'invisible',
        });
      }
      const result = await signInWithPhoneNumber(auth, normalized, recaptchaRef.current);
      setConfirmation(result);
      setSmsCode('');
    } catch (err) {
      setLocalError(mapPhoneError(err));
      if (recaptchaRef.current) {
        recaptchaRef.current.clear();
        recaptchaRef.current = null;
      }
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleVerifySms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation || smsCode.length !== 6) {
      setLocalError('Enter the 6-digit SMS code.');
      return;
    }

    setLocalError(null);
    setPhoneBusy(true);
    try {
      await confirmation.confirm(smsCode);
      await onPhoneVerified();
    } catch (err) {
      setLocalError(mapPhoneError(err));
      setSmsCode('');
    } finally {
      setPhoneBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#081121] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[410px] space-y-8">
        {/* Clean Brand Header */}
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#111C30] border border-[#22314A] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5 text-[#FBBF24]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-[1.75rem] font-bold tracking-tight text-white">
              Secure Personal Document Locker
            </h1>
            <p className="text-sm text-slate-400">
              Private, encrypted storage for your important files.
            </p>
          </div>
        </div>

        {/* Clean Sign-In Card */}
        <div className="bg-[#111C30] border border-[#22314A] rounded-2xl p-6 sm:p-7 shadow-2xl shadow-black/25 space-y-5">
          {/* Segmented Method Tabs */}
          <div
            role="tablist"
            aria-label="Sign-in method"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B1526] border border-[#22314A]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={method === 'google'}
              onClick={() => switchMethod('google')}
              className={`py-2 px-2 text-xs font-medium rounded-lg transition-colors ${
                method === 'google'
                  ? 'bg-[#18253C] text-[#22D3EE]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Google
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={method === 'email'}
              onClick={() => switchMethod('email')}
              className={`py-2 px-2 text-xs font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                method === 'email'
                  ? 'bg-[#18253C] text-[#22D3EE]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Email</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={method === 'mobile'}
              onClick={() => switchMethod('mobile')}
              className={`py-2 px-2 text-xs font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                method === 'mobile'
                  ? 'bg-[#18253C] text-[#22D3EE]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Mobile</span>
            </button>
          </div>

          {activeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-300 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
          )}

          {/* GOOGLE */}
          {method === 'google' && (
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#22D3EE] px-5 py-3 text-sm font-semibold text-[#06131F] hover:bg-[#38BDF8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111C30] transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#06131F"
                  d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.96 2.35-2.04 3.07v2.55h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.65-.06-1.27-.17-1.85z"
                />
                <path
                  fill="#06131F"
                  d="M12.17 22c2.75 0 5.06-.91 6.75-2.46l-3.3-2.55c-.91.61-2.08.97-3.45.97-2.66 0-4.91-1.8-5.71-4.21H3.05v2.64A10.17 10.17 0 0 0 12.17 22z"
                />
                <path
                  fill="#06131F"
                  d="M6.46 13.75a6.08 6.08 0 0 1 0-3.88V7.23H3.05a10.17 10.17 0 0 0 0 9.16l3.41-2.64z"
                />
                <path
                  fill="#06131F"
                  d="M12.17 5.66c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.22 2.62 14.92 1.63 12.17 1.63A10.17 10.17 0 0 0 3.05 7.23l3.41 2.64c.8-2.41 3.05-4.21 5.71-4.21z"
                />
              </svg>
              <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          )}

          {/* EMAIL */}
          {method === 'email' && (
            <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3.5">
              {emailMode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your name"
                    disabled={busy}
                    className="w-full rounded-xl border border-[#2B3D5A] bg-[#0B1526] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={busy}
                  className="w-full rounded-xl border border-[#2B3D5A] bg-[#0B1526] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={emailMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={emailMode === 'register' ? 'Min. 6 characters' : 'Password'}
                    disabled={busy}
                    className="w-full rounded-xl border border-[#2B3D5A] bg-[#0B1526] px-3.5 py-2.5 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#22D3EE] px-5 py-3 text-sm font-semibold text-[#06131F] hover:bg-[#38BDF8] transition-colors disabled:opacity-60"
              >
                {busy
                  ? 'Please wait...'
                  : emailMode === 'register'
                  ? 'Create Account'
                  : 'Sign In'}
              </button>

              <p className="text-center text-xs text-slate-400 pt-1">
                {emailMode === 'register' ? (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('login');
                        setLocalError(null);
                        onClearError();
                      }}
                      className="font-medium text-[#22D3EE] hover:text-[#67E8F9]"
                    >
                      Sign in
                    </button>
                  </>
                ) : (
                  <>
                    New user?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('register');
                        setLocalError(null);
                        onClearError();
                      }}
                      className="font-medium text-[#22D3EE] hover:text-[#67E8F9]"
                    >
                      Create account
                    </button>
                  </>
                )}
              </p>
            </form>
          )}

          {/* MOBILE */}
          {method === 'mobile' && (
            <>
              {!confirmation ? (
                <form onSubmit={(e) => void handleSendSms(e)} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="auth-phone"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Mobile Number
                    </label>
                    <input
                      id="auth-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      disabled={busy}
                      className="w-full rounded-xl border border-[#2B3D5A] bg-[#0B1526] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-[#22D3EE] px-5 py-3 text-sm font-semibold text-[#06131F] hover:bg-[#38BDF8] transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Sending code...' : 'Send OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleVerifySms(e)} className="space-y-4">
                  <p className="text-xs text-slate-400 text-center">
                    Code sent to <span className="font-mono text-slate-200">{phone}</span>
                  </p>
                  <OtpInput
                    idPrefix="sms-otp"
                    value={smsCode}
                    onChange={setSmsCode}
                    disabled={busy}
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={busy || smsCode.length !== 6}
                    className="w-full rounded-xl bg-[#22D3EE] px-5 py-3 text-sm font-semibold text-[#06131F] hover:bg-[#38BDF8] transition-colors disabled:opacity-55"
                  >
                    {busy ? 'Verifying...' : 'Verify & Sign In'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmation(null);
                      setSmsCode('');
                      setLocalError(null);
                    }}
                    className="w-full text-xs font-medium text-[#22D3EE] hover:text-[#67E8F9]"
                  >
                    Change number
                  </button>
                </form>
              )}
              <div id="phone-recaptcha-container" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
