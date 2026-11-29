import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  Shield,
  User,
} from 'lucide-react';
import {
  supabase,
  isSupabaseConfigured,
  getSupabaseConfig,
} from '../lib/supabase';
import { supabaseService } from '../services/supabaseService';
import {
  authenticateLocalUser,
  registerLocalUser,
  setActiveLocalSession,
} from '../utils/cryptoVault';

interface LoginScreenProps {
  onLoginSuccess: (user: any) => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');

  // Form states
  const [identifier, setIdentifier] = useState('');
  const [signUpUsername, setSignUpUsername] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const config = getSupabaseConfig();
  const isConfigured = isSupabaseConfigured();

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(false);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (config.isSecretKey) {
      setErrorMsg(
        'Vercel Configuration Error: You entered Supabase\'s "service_role / secret" key instead of the "anon public" key. Supabase blocks secret keys in browsers. Please replace VITE_SUPABASE_ANON_KEY in Vercel with your "anon public" key from Supabase Dashboard → Settings → API.'
      );
      return;
    }

    setLoading(true);

    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setErrorMsg('Please enter your username/email and password.');
      setLoading(false);
      return;
    }

    try {
      let loggedInUser: any = null;

      // 1. If Supabase is configured, authenticate with Supabase Cloud
      if (isConfigured && supabase) {
        let emailToTry = cleanId;

        if (!cleanId.includes('@')) {
          const resolvedEmail = await supabaseService.resolveEmailFromUsername(cleanId);
          if (resolvedEmail) {
            emailToTry = resolvedEmail;
          } else {
            emailToTry = `${cleanId.toLowerCase()}@pounds-paisa.app`;
          }
        }

        const { data, error } = await supabase.auth.signInWithPassword({
          email: emailToTry,
          password,
        });

        if (!error && data?.user) {
          loggedInUser = data.user;
          setActiveLocalSession({
            id: data.user.id,
            username: data.user.user_metadata?.username || cleanId,
            email: data.user.email || emailToTry,
            displayName: data.user.user_metadata?.display_name || cleanId,
            passwordHash: '',
            salt: '',
            createdAt: data.user.created_at,
          });
        } else {
          // Try local fallback
          try {
            const localUser = await authenticateLocalUser(cleanId, password);
            loggedInUser = {
              id: localUser.id,
              email: localUser.email,
              username: localUser.username,
              user_metadata: {
                username: localUser.username,
                display_name: localUser.displayName,
              },
            };

            // AUTO-SYNC TO CLOUD:
            // The user exists in this device's local vault, but not yet in Supabase Cloud!
            // Automatically register them in Supabase Cloud so all other devices stay in sync!
            if (isConfigured && supabase) {
              try {
                const { data: cloudSignUp, error: cloudSignUpErr } = await supabase.auth.signUp({
                  email: localUser.email,
                  password,
                  options: {
                    data: {
                      username: localUser.username,
                      display_name: localUser.displayName,
                    },
                  },
                });

                if (!cloudSignUpErr && cloudSignUp?.user) {
                  loggedInUser = cloudSignUp.user;
                  setActiveLocalSession({
                    id: cloudSignUp.user.id,
                    username: localUser.username,
                    email: localUser.email,
                    displayName: localUser.displayName,
                    passwordHash: '',
                    salt: '',
                    createdAt: cloudSignUp.user.created_at || new Date().toISOString(),
                  });
                  // Establish cloud session
                  await supabase.auth.signInWithPassword({
                    email: localUser.email,
                    password,
                  });
                }
              } catch (autoRegErr) {
                console.warn('Auto cloud registration warning:', autoRegErr);
              }
            }
          } catch {
            if (error) {
              const msg = error.message.toLowerCase();
              if (msg.includes('secret api key') || msg.includes('forbidden use of secret')) {
                throw new Error(
                  'Vercel Configuration Error: The Supabase "secret / service_role" key was entered in Vercel instead of the "anon public" key. Supabase blocks secret keys in browsers. Please replace VITE_SUPABASE_ANON_KEY in Vercel with your "anon public" key from Supabase Dashboard → Settings → API.'
                );
              }
              if (msg.includes('email not confirmed')) {
                throw new Error(
                  'Email not confirmed in Supabase. Please turn OFF "Confirm email" in Supabase Auth Settings (Auth → Providers → Email) so users can sign in immediately.'
                );
              }
              if (msg.includes('invalid login credentials')) {
                throw new Error(
                  'Account not found or password incorrect. If you created this account on your laptop before connecting Supabase, click "Create Account" above to register it in the cloud, or sign in once on your laptop to auto-sync it.'
                );
              }
              throw new Error(error.message || 'Failed to sign in.');
            }
            throw new Error('Invalid credentials. Please check your username/email and password.');
          }
        }
      } else {
        // Fallback to Local Encrypted Vault (when cloud not configured)
        const localUser = await authenticateLocalUser(cleanId, password);
        loggedInUser = {
          id: localUser.id,
          email: localUser.email,
          username: localUser.username,
          user_metadata: {
            username: localUser.username,
            display_name: localUser.displayName,
          },
        };
      }

      if (loggedInUser) {
        setSuccessMsg('Signed in successfully.');
        setTimeout(() => {
          onLoginSuccess(loggedInUser);
        }, 300);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanUsername = signUpUsername.trim();
    if (!cleanUsername) {
      setErrorMsg('Please enter a username.');
      setLoading(false);
      return;
    }

    if (config.isSecretKey) {
      setErrorMsg(
        'Vercel Configuration Error: You entered Supabase\'s "service_role / secret" key instead of the "anon public" key. Supabase blocks secret keys in browsers. Please replace VITE_SUPABASE_ANON_KEY in Vercel with your "anon public" key from Supabase Dashboard → Settings → API.'
      );
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      setLoading(false);
      return;
    }

    const effectiveEmail =
      signUpEmail.trim() || `${cleanUsername.toLowerCase()}@pounds-paisa.app`;

    try {
      let createdUser: any = null;

      // Register local vault account first so device always works offline
      const localUser = await registerLocalUser(cleanUsername, effectiveEmail, password);

      // If Supabase is configured, create cloud user
      if (isConfigured && supabase) {
        try {
          const { data, error } = await supabase.auth.signUp({
            email: effectiveEmail,
            password,
            options: {
              data: {
                username: cleanUsername,
                display_name: cleanUsername,
              },
            },
          });

          if (!error && data?.user) {
            createdUser = data.user;
            if (!data.session) {
              const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
                email: effectiveEmail,
                password,
              });
              if (signInData?.user) {
                createdUser = signInData.user;
              } else if (signInErr) {
                const sMsg = signInErr.message.toLowerCase();
                if (sMsg.includes('email not confirmed')) {
                  throw new Error(
                    'Account created! However, Supabase has "Confirm email" enabled. Please turn OFF "Confirm email" in Supabase Auth Settings (Auth → Providers → Email) so accounts can sign in immediately.'
                  );
                }
              }
            }
          } else if (error) {
            const errStr = error.message.toLowerCase();
            if (errStr.includes('already registered')) {
              // Attempt to sign in with these credentials
              const { data: existingSignIn, error: existingErr } = await supabase.auth.signInWithPassword({
                email: effectiveEmail,
                password,
              });
              if (!existingErr && existingSignIn?.user) {
                createdUser = existingSignIn.user;
              } else {
                throw new Error(
                  `An account with email "${effectiveEmail}" already exists in the cloud. Please sign in instead.`
                );
              }
            } else {
              throw new Error(error.message);
            }
          }
        } catch (cloudErr: any) {
          if (cloudErr?.message) {
            throw cloudErr;
          }
          console.warn('Cloud signup warning:', cloudErr);
        }
      }

      if (!createdUser) {
        createdUser = {
          id: localUser.id,
          email: localUser.email,
          username: localUser.username,
          user_metadata: {
            username: localUser.username,
            display_name: localUser.displayName,
          },
        };
      }

      setActiveLocalSession({
        id: createdUser.id,
        username: cleanUsername,
        email: createdUser.email || effectiveEmail,
        displayName: cleanUsername,
        passwordHash: '',
        salt: '',
        createdAt: createdUser.created_at || new Date().toISOString(),
      });

      setSuccessMsg(`Account created for @${cleanUsername}.`);
      setTimeout(() => {
        onLoginSuccess(createdUser);
      }, 300);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0C232D] text-white flex flex-col justify-center items-center px-4 py-8 sm:px-6 relative overflow-hidden">
      {/* Radial atmospheric background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(24,84,104,0.65)_0%,_rgba(12,35,45,0.95)_55%,_rgba(8,24,32,1)_100%)]"
      />

      <div className="relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-[#0C232D] shadow-xl shadow-teal-500/25 mb-3.5">
            <Shield className="w-8 h-8 stroke-[2.5]" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white mb-1.5 font-display">
            Pounds &amp; Paisa
          </h1>
          <p className="text-sm text-slate-300">
            Sign in to access your budget
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-[#0F2936]/90 border border-teal-500/30 rounded-2xl shadow-2xl p-6 sm:p-8 backdrop-blur-xl">

          {/* Tab Switcher */}
          <div className="flex border-b border-white/10 mb-6 text-sm">
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 pb-3 font-semibold text-center border-b-2 transition ${
                tab === 'signin'
                  ? 'border-teal-400 text-teal-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 pb-3 font-semibold text-center border-b-2 transition ${
                tab === 'signup'
                  ? 'border-teal-400 text-teal-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Feedback Messages */}
          {config.isSecretKey && (
            <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-300">Supabase Secret Key in Vercel</p>
                <p className="text-[11px] text-amber-200/90 mt-0.5">
                  The <code className="bg-black/30 px-1 py-0.5 rounded">service_role secret</code> key was entered in Vercel instead of the <code className="bg-black/30 px-1 py-0.5 rounded">anon public</code> key. Supabase blocks secret keys in browsers. Please update <code className="bg-black/30 px-1 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> in Vercel.
                </p>
              </div>
            </div>
          )}
          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2 animate-fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === 'signin' ? (
            <form onSubmit={handleSignIn} className="space-y-4" autoComplete="off">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Email or Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-teal-400 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-teal-400 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 font-bold text-[#0C232D] text-sm shadow-lg shadow-teal-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
              >
                <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-4" autoComplete="off">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={signUpUsername}
                    onChange={(e) => setSignUpUsername(e.target.value)}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-teal-400 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Email Address</span>
                  <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="email"
                    value={signUpEmail}
                    onChange={(e) => setSignUpEmail(e.target.value)}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-teal-400 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-teal-400 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-teal-400 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 font-bold text-[#0C232D] text-sm shadow-lg shadow-teal-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
              >
                <span>{loading ? 'Creating account...' : 'Create Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
