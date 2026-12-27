'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import BrandLogo from '../../components/BrandLogo';
import LanguagePicker from '../../components/LanguagePicker';
import { preferredLanguage, refreshNavigate } from '../../lib/preferences';
import { supabase } from '../../lib/supabase';
import { detectLanguage, languageNames, translate, type Language } from '../../lib/i18n';

export default function LoginPage() {
  const [language, setLanguage] = useState<Language>('en');
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup' | 'verify'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = (key: Parameters<typeof translate>[1], values?: Record<string, string>) => translate(language, key, values);

  useEffect(() => {
    const selected = preferredLanguage();
    setLanguage(selected);
    document.documentElement.lang = selected;
    if (!supabase) { setReady(true); return; }
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) refreshNavigate(new URLSearchParams(window.location.search).get('premium')==='1'?'/?premium=1':'/');
      else setReady(true);
    }).catch(() => setReady(true));
  }, []);

  const selectLanguage = (next: Language) => {
    setLanguage(next);
    document.documentElement.lang = next;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) { setMessage(t('authSetup')); return; }
    setBusy(true); setMessage('');
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { username: username.trim() } } });
        if (error) throw error;
        setMode('verify'); setSuccess(true); setMessage(t('codeSent', { email: email.trim() }));
      } else if (mode === 'verify') {
        const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' });
        if (error) throw error;
        refreshNavigate(new URLSearchParams(window.location.search).get('premium')==='1'?'/?premium=1':'/');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        refreshNavigate(new URLSearchParams(window.location.search).get('premium')==='1'?'/?premium=1':'/');
      }
    } catch (error) {
      const raw = error instanceof Error ? error.message.toLowerCase() : '';
      const invalid = language === 'pl' ? 'Nieprawidłowy e-mail lub hasło.' : language === 'de' ? 'E-Mail-Adresse oder Passwort ist falsch.' : language === 'fr' ? 'Adresse e-mail ou mot de passe incorrect.' : language === 'es' ? 'Correo o contraseña incorrectos.' : language === 'it' ? 'E-mail o password non corretti.' : language === 'ru' ? 'Неверная почта или пароль.' : 'Email or password is incorrect.';
      const unconfirmed = language === 'pl' ? 'Potwierdź adres e-mail przed zalogowaniem.' : language === 'de' ? 'Bestätige zuerst deine E-Mail-Adresse.' : language === 'fr' ? 'Confirmez votre adresse e-mail avant de vous connecter.' : language === 'es' ? 'Confirma tu correo antes de iniciar sesión.' : language === 'it' ? 'Conferma l’e-mail prima di accedere.' : language === 'ru' ? 'Подтвердите адрес электронной почты.' : 'Confirm your email address before signing in.';
      setMessage(raw.includes('invalid login') ? invalid : raw.includes('email not confirmed') ? unconfirmed : t('authFailed'));
    } finally { setBusy(false); }
  };

  const resend = async () => {
    if (!supabase) return;
    setBusy(true); setMessage('');
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    setSuccess(!error); setMessage(error ? t('authFailed') : t('resendOk')); setBusy(false);
  };

  if (!ready) return <main className="app-only auth-page"><div className="auth-loading"><BrandLogo/>{t('opening')}</div></main>;
  return <main className="app-only auth-page web-login-page">
    <div className="web-login-top"><a className="brand" href="/"><BrandLogo/>gamestat.eu</a><LanguagePicker language={language} onChange={selectLanguage}/></div>
    <section className="auth-card">
      <div className="auth-logo"><BrandLogo/></div>
      <div className="section-kicker">{t('account')}</div>
      <h1>{mode === 'signup' ? t('signup') : mode === 'verify' ? t('verify') : t('login')}</h1>
      <p className="auth-intro">{mode === 'verify' ? t('verifyIntro') : t('signInIntro')}</p>
      <form className="auth-form" onSubmit={submit}>
        {mode === 'signup' && <label>{t('username')}<input autoComplete="username" required minLength={3} maxLength={24} value={username} onChange={event => setUsername(event.target.value)}/></label>}
        {mode !== 'verify' && <label>{t('email')}<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/></label>}
        {mode === 'verify' && <label>{t('code')}<input inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} placeholder="000000"/></label>}
        {mode !== 'verify' && <label>{t('password')}<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder={t('passwordHint')}/></label>}
        <button className="primary-btn auth-submit" type="submit" disabled={busy}>{busy ? t('wait') : mode === 'signup' ? t('submitSignup') : mode === 'verify' ? t('activate') : t('login')}</button>
      </form>
      {message && <p className={`auth-message ${success ? 'success' : 'error'}`} role="status">{message}</p>}
      {mode === 'verify' ? <button className="auth-link" type="button" onClick={resend} disabled={busy}>{t('resend')}</button> : <button className="auth-link" type="button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setMessage(''); setSuccess(false); }}>{mode === 'signup' ? t('hasAccount') : t('noAccount')}</button>}
      <a className="auth-back" href="/">{t('back')}</a>
    </section>
  </main>;
}
