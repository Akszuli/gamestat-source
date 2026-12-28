'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, FormEvent } from 'react';
import { Check, Crown, LockKeyhole, Settings as SettingsIcon, X } from 'lucide-react';
import DisconnectedGamePanel from '../components/DisconnectedGamePanel';
import BrandLogo from '../components/BrandLogo';
import LanguagePicker from '../components/LanguagePicker';
import { detectLanguage, languageNames, translate, type Language } from '../lib/i18n';
import { translateHome } from '../lib/home-i18n';
import { supabase } from '../lib/supabase';
import PremiumModal from '../components/PremiumModal';
import SubscriptionSettings from '../components/SubscriptionSettings';
import { useAccountConnection } from '../components/AccountConnection';
import { moduleCopy } from '../lib/module-copy';
import { preferredLanguage, refreshNavigate, readDisplay } from '../lib/preferences';
import SettingsDialog from '../components/SettingsDialog';
import GameMark from '../components/GameMark';
import ChessStatsPanel from '../components/ChessStatsPanel';
import AccountActions from '../components/AccountActions';
import { readPremiumDetails } from '../lib/account-billing';
import { startInstallerDownload } from '../lib/downloads';

type GameId = 'cs' | 'lol' | 'val' | 'cr' | 'tft' | 'chess';
const games: { id: GameId; name: string; short: string; symbol: string; premium?: boolean }[] = [
  { id: 'cs', name: 'Counter-Strike 2', short: 'Counter-Strike 2', symbol: 'CS' },
  { id: 'chess', name: 'Chess.com', short: 'Chess.com', symbol: '♟' },
  { id: 'lol', name: 'League of Legends', short: 'League of Legends', symbol: 'L' },
  { id: 'val', name: 'Valorant', short: 'Valorant', symbol: 'V' },
  { id: 'cr', name: 'Clash Royale', short: 'Clash Royale', symbol: 'CR' },
  { id: 'tft', name: 'Teamfight Tactics', short: 'Teamfight Tactics', symbol: 'TFT', premium: true },
];
const featureGames = [
  { id: 'cs', title: 'Counter-Strike 2', code: 'CS2' },
  { id: 'chess', title: 'Chess.com', code: 'CHESS' },
  { id: 'lol', title: 'League of Legends', code: 'LOL' },
  { id: 'val', title: 'Valorant', code: 'VAL' },
  { id: 'cr', title: 'Clash Royale', code: 'CR' },
] as const;
const chessDescription: Record<Language,string> = {
  pl:'Odkryj, jak grałeś ruch po ruchu. Porównaj dokładność obu stron, zobacz błędy i ruchy genialne oraz wróć do zapisanych analiz.',
  en:'Explore your games move by move. Compare both players’ accuracy, spot mistakes and brilliant moves, and revisit saved reviews.',
  de:'Analysiere jede Partie Zug für Zug. Vergleiche die Genauigkeit, erkenne Fehler und brillante Züge und öffne gespeicherte Analysen.',
  fr:'Explorez vos parties coup par coup. Comparez la précision, repérez les erreurs et les coups brillants et retrouvez vos analyses.',
  es:'Explora tus partidas jugada a jugada. Compara la precisión, descubre errores y jugadas brillantes y vuelve a tus análisis.',
  it:'Esplora le partite mossa per mossa. Confronta la precisione, scopri errori e mosse brillanti e ritrova le analisi salvate.',
  ru:'Разбирайте партии ход за ходом. Сравнивайте точность, находите ошибки и блестящие ходы и возвращайтесь к сохранённым разборам.'
};
const siteDescription: Record<Language,string> = {
  en:'One app for all your competitive games. Whether you’re grinding CS2, League of Legends, Valorant, Chess.com, Clash Royale, or TFT, gamestat.eu turns your raw match history into clear, actionable insights. Monitor your progress over time, see what actually works, and uncover areas to improve, all in one place, starting completely free.',
  pl:'Jedna aplikacja do wszystkich gier rywalizacyjnych. Niezależnie od tego, czy grasz w CS2, League of Legends, Valorant, Chess.com, Clash Royale czy TFT, gamestat.eu zamienia historię meczów w czytelne wskazówki. Śledź postępy, sprawdzaj, co działa, i odkrywaj, co możesz poprawić — wszystko w jednym miejscu, całkowicie za darmo na start.',
  de:'Eine App für alle deine kompetitiven Spiele. Egal ob CS2, League of Legends, Valorant, Chess.com, Clash Royale oder TFT: gamestat.eu macht aus deinem Spielverlauf klare, hilfreiche Erkenntnisse. Verfolge deinen Fortschritt, erkenne, was funktioniert, und entdecke, wo du dich verbessern kannst — alles an einem Ort und kostenlos zum Start.',
  fr:'Une seule application pour tous vos jeux compétitifs. Que vous jouiez à CS2, League of Legends, Valorant, Chess.com, Clash Royale ou TFT, gamestat.eu transforme votre historique en conseils clairs et utiles. Suivez vos progrès, découvrez ce qui fonctionne et repérez vos axes d’amélioration, au même endroit et gratuitement pour commencer.',
  es:'Una app para todos tus juegos competitivos. Tanto si juegas a CS2, League of Legends, Valorant, Chess.com, Clash Royale o TFT, gamestat.eu convierte tu historial en información clara y útil. Sigue tu progreso, descubre qué funciona y encuentra aspectos que mejorar, todo en un mismo lugar y gratis para empezar.',
  it:'Un’unica app per tutti i tuoi giochi competitivi. Che tu giochi a CS2, League of Legends, Valorant, Chess.com, Clash Royale o TFT, gamestat.eu trasforma la cronologia delle partite in indicazioni chiare e utili. Segui i tuoi progressi, scopri cosa funziona e trova nuovi margini di miglioramento, tutto in un solo posto e gratis per iniziare.',
  ru:'Одно приложение для всех соревновательных игр. Играете ли вы в CS2, League of Legends, Valorant, Chess.com, Clash Royale или TFT, gamestat.eu превращает историю матчей в понятные и полезные выводы. Следите за прогрессом, узнавайте, что работает, и находите точки роста — всё в одном месте, бесплатно на старте.'
};
const descriptionIndex: Partial<Record<GameId,number>> = {cs:0,lol:1,val:2,cr:3};
export default function Home() {
  const [game, setGame] = useState<GameId>('cs');
  const [toast, setToast] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [language, setLanguage] = useState<Language>('en');
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [uiScale, setUiScale] = useState(100);
  const [authUser, setAuthUser] = useState<{id:string;email?:string}|null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login'|'signup'|'verify'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authCode, setAuthCode] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [premiumAfterLogin, setPremiumAfterLogin] = useState(false);
  const [premiumOpen, setPremiumOpen] = useState(false);
  const [premiumBusy, setPremiumBusy] = useState(false);
  const [premiumError, setPremiumError] = useState('');
  const [premiumActive, setPremiumActive] = useState(false);
  const [premiumLifetime, setPremiumLifetime] = useState(false);
  const [hasSubscription, setHasSubscription] = useState(false);
  const [premiumExpiresAt, setPremiumExpiresAt] = useState<string|null>(null);
  const [premiumStaff, setPremiumStaff] = useState(false);
  const [premiumActivated, setPremiumActivated] = useState(false);
  const connection=useAccountConnection(authUser?.id);
  const t = (key: Parameters<typeof translate>[1], values?: Record<string,string>) => translate(language, key, values);
  const h = (key: Parameters<typeof translateHome>[1]) => translateHome(language, key);
  const logoutLabel: Record<Language, string> = { en:'Sign out', pl:'Wyloguj się', de:'Abmelden', fr:'Se déconnecter', es:'Cerrar sesión', it:'Esci', ru:'Выйти' };
  const premiumLoginRequired: Record<Language, string> = {
    en:'Sign in to your gamestats.eu account to buy Premium.',
    pl:'Aby kupić Premium, zaloguj się na konto gamestats.eu.',
    de:'Melde dich bei gamestats.eu an, um Premium zu kaufen.',
    fr:'Connectez-vous à gamestats.eu pour acheter Premium.',
    es:'Inicia sesión en gamestats.eu para comprar Premium.',
    it:'Accedi a gamestats.eu per acquistare Premium.',
    ru:'Войдите в аккаунт gamestats.eu, чтобы купить Premium.',
  };
  useEffect(() => {
    if(connection.status!=='verified')return;
    const url=new URL(window.location.href);
    if(url.searchParams.get('premium')==='1'){
      url.searchParams.delete('premium');
      window.history.replaceState({},'',url.pathname+url.search+url.hash);
      setPremiumOpen(true);
    }
  },[connection.status]);
  useEffect(() => {
    setLanguage(preferredLanguage());
    setGame(readDisplay().defaultGame);
    const savedBrightness = Number(localStorage.getItem('gamestats-brightness'));
    const savedScale = Number(localStorage.getItem('gamestats-scale'));
    if (savedBrightness >= 70 && savedBrightness <= 130) setBrightness(savedBrightness);
    if (savedScale >= 85 && savedScale <= 120) setUiScale(savedScale);
    setPreferencesReady(true);
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') === 'login' || params.get('auth') === 'signup') {
      setAuthMode(params.get('auth') === 'signup' ? 'signup' : 'login');
      setAuthOpen(true);
      setPremiumAfterLogin(params.get('premium') === '1');
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    if (!supabase) { setAuthReady(true); return; }
    void supabase.auth.getSession().then(({data}) => { setAuthUser(data.session?.user ?? null); setAuthReady(true); }).catch(() => setAuthReady(true));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event, session) => setAuthUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!preferencesReady) return;
    document.documentElement.lang = language;
    document.querySelector('meta[name="description"]')?.setAttribute('content', siteDescription[language]);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', siteDescription[language]);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', siteDescription[language]);
    document.body.dataset.game = game;
    localStorage.setItem('gamestats-brightness', String(brightness));
    localStorage.setItem('gamestats-scale', String(uiScale));
  }, [language, game, brightness, uiScale, preferencesReady]);
  useEffect(() => {
    let active = true;
    if (!authUser || !supabase) { setPremiumActive(false); setPremiumStaff(false); setPremiumLifetime(false); setHasSubscription(false); setPremiumExpiresAt(null); return; }
    void supabase.rpc('gamestats_my_role').then(({data}) => { if (active) { setPremiumActive(['premium','admin','head_admin','owner'].includes(String(data))); setPremiumStaff(['admin','head_admin','owner'].includes(String(data))); } });
    void readPremiumDetails(authUser.id).then(data => {
      if (active) { setHasSubscription(Boolean(data?.hasSubscription)); setPremiumLifetime(Boolean(data?.lifetime)); setPremiumExpiresAt(data?.expiresAt ?? null); }
    });
    return () => { active = false; };
  }, [authUser]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('premium');
    if (payment !== 'success' && payment !== 'cancelled') return;
    if (!authReady) return;
    if (!authUser) {
      if (payment === 'success') {
        setPremiumAfterLogin(true);
        setAuthMode('login');
        setAuthOpen(true);
      }
      return;
    }
    window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    if (payment === 'cancelled') { setPremiumError('cancelled'); setPremiumOpen(true); return; }
    if (!supabase) { setPremiumError('problem'); setPremiumOpen(true); return; }
    let active = true;
    let attempts = 0;
    const check = async () => {
      if (!active || !supabase) return;
      attempts += 1;
      const {data, error} = await supabase.rpc('gamestats_my_role');
      if (!active) return;
      if (!error && data === 'premium') { setPremiumActive(true); setPremiumActivated(true); }
      else if (attempts < 16) window.setTimeout(check, 1500);
      else { setPremiumError('problem'); setPremiumOpen(true); }
    };
    void check();
    return () => { active = false; };
  }, [authReady, authUser]);
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 2600); };
  const buyPremium = () => {
    setPremiumError('');
    if (!authUser) { setPremiumAfterLogin(true); setAuthMode('login'); setAuthMessage(''); setAuthOpen(true); return; }
    if(connection.status!=='verified'){connection.retry();return;}
    setPremiumOpen(true);
  };
  const finishHomeLogin=()=>{
    const url=new URL(window.location.href);
    if(premiumAfterLogin)url.searchParams.set('premium','1');
    refreshNavigate(url.pathname+url.search+url.hash);
  };
  const signOutHome=async()=>{
    if(!supabase)return;
    const {error}=await supabase.auth.signOut({scope:'local'});
    if(error){notify(t('authFailed'));return;}
    refreshNavigate(window.location.pathname+window.location.hash);
  };
  const closeHomeAuth = () => { setAuthOpen(false); setPremiumAfterLogin(false); };
  const submitHomeAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) { setAuthMessage(t('authSetup')); return; }
    setAuthBusy(true); setAuthMessage('');
    try {
      if (authMode === 'signup') {
        const {error} = await supabase.auth.signUp({email:authEmail.trim(),password:authPassword});
        if (error) throw error;
        setAuthMode('verify'); setAuthMessage(t('codeSent',{email:authEmail.trim()}));
      } else if (authMode === 'verify') {
        const {error} = await supabase.auth.verifyOtp({email:authEmail.trim(),token:authCode.trim(),type:'signup'});
        if (error) throw error;
        finishHomeLogin();
      } else {
        const {error} = await supabase.auth.signInWithPassword({email:authEmail.trim(),password:authPassword});
        if (error) throw error;
        finishHomeLogin();
      }
    } catch (error) {
      const raw = error instanceof Error ? error.message : '';
      setAuthMessage(raw.toLowerCase().includes('invalid login') ? (language==='pl'?'Nieprawidłowy e-mail lub hasło.':'Email or password is incorrect.') : raw.toLowerCase().includes('email not confirmed') ? (language==='pl'?'Potwierdź adres e-mail przed logowaniem.':'Confirm your email address before signing in.') : t('authFailed'));
    } finally { setAuthBusy(false); }
  };
  const startHomeCheckout = async (plan:'monthly'|'month_pass'|'lifetime', currency:'pln'|'eur'|'usd'|'gbp'|'chf'|'cad'|'aud') => {
    if (!supabase) { setPremiumError('problem'); return; }
    if (connection.status!=='verified') { setPremiumError('problem'); connection.retry(); return; }
    const {data:sessionData} = await supabase.auth.getSession();
    if (!sessionData.session?.user) {
      setPremiumOpen(false);
      setPremiumAfterLogin(true);
      setAuthMode('login');
      setAuthMessage('');
      setAuthOpen(true);
      return;
    }
    setPremiumBusy(true); setPremiumError('');
    const {data,error} = await supabase.functions.invoke('premium-payments',{body:{plan,currency,language}});
    if (error || !data?.url) { setPremiumBusy(false); setPremiumError('problem'); return; }
    window.location.assign(data.url);
  };
  const chooseGame = (g: GameId) => { setGame(g); if (g === 'tft') notify(h('toastTft')); };
  const connectGame = (g: Exclude<GameId,'tft'>) => {
    notify(g === 'cr' ? h('toastCr') : g === 'cs' ? h('toastSteam') : h('toastRiot'));
  };
  const featureSection=<section className="features shell module-section" id="funkcje">
    <div className="section-head"><div><h2>{h('featuresTitle')}</h2></div><p>{h('featuresHint')}</p></div>
    <div className="module-grid" aria-label={h('featuresTitle')}>
      {featureGames.map((module)=><button type="button" key={module.id}
        className={`module-card ${game===module.id?'selected':''}`} aria-pressed={game===module.id}
        onClick={()=>{chooseGame(module.id);document.getElementById('podglad')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}}>
        <span className="module-heading"><span className="module-code"><GameMark game={module.id}/></span><strong>{module.title}</strong></span>
        <span className="module-tags">{module.id==='chess' ? chessDescription[language] : moduleCopy[language].descriptions[descriptionIndex[module.id]!]}</span>
      </button>)}
    </div>
  </section>;
  const settingsDialog=settingsOpen?<SettingsDialog language={language} onLanguage={setLanguage} brightness={brightness} onBrightness={setBrightness} scale={uiScale} onScale={setUiScale} onClose={()=>setSettingsOpen(false)}>
    {authUser&&<><SubscriptionSettings language={language}/><AccountActions language={language} onLogout={()=>void signOutHome()} onChanged={()=>refreshNavigate(window.location.pathname+window.location.hash)}/></>}
  </SettingsDialog>:null;
  const premiumGateDialog = premiumAfterLogin && authOpen && typeof document !== 'undefined' ? createPortal(<div className="settings-backdrop" onClick={closeHomeAuth}><section className="settings-panel home-auth-panel" role="dialog" aria-modal="true" aria-label="Premium" onClick={event=>event.stopPropagation()}><header><h2>Premium</h2><button className="settings-close" aria-label={t('close')} onClick={closeHomeAuth}><X size={18}/></button></header><p className="premium-login-required" role="status">{premiumLoginRequired[language]}</p><div className="premium-required-actions"><a className="primary-btn" href="/login/?premium=1">{h('login')}</a><button className="outline-btn" type="button" onClick={closeHomeAuth}>{t('close')}</button></div></section></div>, document.body) : null;
  return <main className={`public-home theme-${game}`} style={{'--ui-scale':uiScale/100,filter:`brightness(${brightness}%)`} as CSSProperties}>
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand-language"><a className="brand" href="#top" aria-label="gamestat.eu strona główna" onClick={event=>{if(window.location.pathname==='/'){event.preventDefault();window.location.reload();}}}><BrandLogo/>gamestat.eu</a><LanguagePicker language={language} onChange={setLanguage}/></div>
        <nav className="navlinks"><a href="#podglad">{h('navExamples')}</a><a href="#funkcje">{h('navPanel')}</a><a href="#plany">{h('navPlans')}</a><button className="premium-nav" onClick={buyPremium}>{h('navPremium')}</button></nav>
        <div className="navright"><button type="button" className="public-settings-trigger" aria-label={t('settings')} title={t('settings')} onClick={()=>setSettingsOpen(true)}><SettingsIcon size={20}/></button>{authUser?.email?<><span className="home-account-email">{authUser.email}</span></>:<a className="nav-login" href="/login">{h('login')}</a>}<button className="primary-btn" onClick={()=>void startInstallerDownload(Boolean(authUser))}>{h('install')}</button></div>
      </div>
    </header>
    <section className="hero shell" id="top">
      <h1><span className="hero-title-line">{h('titleTop')}</span><span className="hero-title-line">{h('titleBottom')}</span></h1>
      <p className="hero-subtitle">{moduleCopy[language].intro}</p>
      <div className="hero-actions"><button className="primary-btn" onClick={()=>void startInstallerDownload(Boolean(authUser))}>{h('install')}</button><button className="outline-btn" onClick={buyPremium}>{h('navPremium')}</button></div>
    </section>
    {featureSection}
    <section className="demo-wrap shell" id="podglad">
      <div className="demo-head"><div><h2>{moduleCopy[language].title}</h2></div><p>{h('panelHint')}</p></div>
      <div className="dashboard">
        <div className="game-tabs" role="tablist" aria-label={h('chooseGame')}>{games.map(g=><button key={g.id} role="tab" aria-selected={game===g.id} className={`game-tab ${game===g.id?'active':''}`} onClick={()=>chooseGame(g.id)}><span className="game-icon"><GameMark game={g.id}/></span><span className="tab-long">{g.name}</span>{g.premium&&<><span className="premium-tag">PREMIUM</span><LockKeyhole size={11}/></>}</button>)}</div>
        {game==='chess' ? <ChessStatsPanel language={language} role={premiumActive?'premium':'player'} exampleOnly/> : game==='tft' ? <div className="premium-screen"><div className="crown"><Crown size={20}/></div><h3>{h('tftTitle')}</h3><p>{h('tftBody')}</p><button className="primary-btn" onClick={buyPremium}>{h('tftButton')}</button></div> : <DisconnectedGamePanel game={game} onConnect={()=>connectGame(game)} language={language} staticPreview/>}
      </div>
    </section>
    <section className="pricing shell" id="plany"><div className="section-head"><div><h2>{h('plansTitle')}</h2></div><p>{h('plansHint')}</p></div><div className="plans">
      <article className="plan-card"><div className="plan-top"><div className="plan-name">{h('free')}</div></div><div className="price">{language==='pl'?'0 zł':language==='de'?'0 €':language==='fr'?'0 €':language==='es'?'0 €':language==='it'?'0 €':language==='ru'?'0 ₽':'€0'} <small>/ {h('always')}</small></div><p className="plan-desc">{h('freeDesc')}</p><ul className="plan-list">{(['free1','free2','free3','free4'] as const).map(key=><li key={key}><Check size={13} className="check"/>{h(key)}</li>)}</ul><button className="outline-btn" onClick={()=>document.getElementById('podglad')?.scrollIntoView({behavior:'smooth'})}>{h('preview')}</button></article>
      <article className="plan-card pro"><div className="plan-top"><div className="plan-name">{h('premium')}</div><div className="plan-badge">{h('premium')}</div></div><div className="price">{language==='pl'?'16,99 zł':language==='de'?'3,99 €':language==='fr'?'3,99 €':language==='es'?'3,99 €':language==='it'?'3,99 €':language==='ru'?'3,99 €':'$4.17'} <small>/ {language==='pl'?'miesiąc':language==='de'?'Monat':language==='fr'?'mois':language==='es'?'mes':language==='it'?'mese':language==='ru'?'месяц':'month'}</small></div><p className="plan-desc">{h('premiumDesc')}</p><ul className="plan-list">{(['premium1','premium2','premium3','premium4'] as const).map(key=><li key={key}><Check size={13} className="check"/>{h(key)}</li>)}</ul><button className="primary-btn" onClick={buyPremium}>{h('buy')}</button></article>
    </div></section>
    <footer className="footer"><div className="shell footer-inner"><a className="brand" href="#top" onClick={event=>{if(window.location.pathname==='/'){event.preventDefault();window.location.reload();}}}><BrandLogo/>gamestat.eu</a><span>{h('footerStats')}</span><span>© 2026 gamestat.eu</span></div><div className="shell legal-notes"><p>{h('riotLegal')}</p><p>{h('supercellLegal')} <a href="https://supercell.com/en/fan-content-policy/" target="_blank" rel="noreferrer">{h('supercellPolicy')}</a>.</p></div></footer>
    {toast&&<div className="toast" role="status">{toast}</div>}{settingsDialog}
    {authOpen&&!premiumAfterLogin&&<div className="settings-backdrop" onClick={closeHomeAuth}><section className="settings-panel home-auth-panel" role="dialog" aria-modal="true" aria-label={h('login')} onClick={event=>event.stopPropagation()}><header><h2>{authMode==='signup'?t('signup'):authMode==='verify'?t('verify'):t('login')}</h2><button className="settings-close" aria-label={t('close')} onClick={closeHomeAuth}><X size={18}/></button></header><form className="auth-form" onSubmit={submitHomeAuth}>{authMode!=='verify'&&<label>{t('email')}<input type="email" autoComplete="email" required value={authEmail} onChange={event=>setAuthEmail(event.target.value)}/></label>}{authMode==='verify'?<label>{t('code')}<input inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} value={authCode} onChange={event=>setAuthCode(event.target.value.replace(/\D/g,''))}/></label>:<label>{t('password')}<input type="password" autoComplete={authMode==='signup'?'new-password':'current-password'} required minLength={8} value={authPassword} onChange={event=>setAuthPassword(event.target.value)}/></label>}<button className="primary-btn auth-submit" type="submit" disabled={authBusy}>{authBusy?t('wait'):authMode==='signup'?t('submitSignup'):authMode==='verify'?t('activate'):t('login')}</button></form>{authMessage&&<p className="auth-message error" role="status">{authMessage}</p>}{authMode==='verify'?<button className="auth-link" type="button" onClick={async()=>{if(supabase){setAuthBusy(true);const {error}=await supabase.auth.resend({type:'signup',email:authEmail.trim()});setAuthMessage(error?t('authFailed'):t('resendOk'));setAuthBusy(false);}}}>{t('resend')}</button>:<button className="auth-link" type="button" onClick={()=>{setAuthMode(authMode==='signup'?'login':'signup');setAuthMessage('');}}>{authMode==='signup'?t('hasAccount'):t('noAccount')}</button>}</section></div>}
    {premiumGateDialog}
    {premiumOpen&&<PremiumModal language={language} active={premiumActive} lifetime={premiumLifetime} hasSubscription={hasSubscription} expiresAt={premiumExpiresAt} staff={premiumStaff} busy={premiumBusy} error={premiumError} onClose={()=>{setPremiumOpen(false);setPremiumError('');}} onBuy={startHomeCheckout} onManage={async()=>{if(!supabase){setPremiumError('problem');return;}setPremiumBusy(true);const {data,error}=await supabase.functions.invoke('premium-payments',{body:{action:'portal'}});if(error||!data?.url){setPremiumBusy(false);setPremiumError('problem');return;}window.location.assign(data.url);}}/>}
    {premiumActivated&&<div className="premium-modal-backdrop" onClick={()=>setPremiumActivated(false)}><section className="premium-success" role="dialog" aria-modal="true" aria-labelledby="premium-thanks" onClick={event=>event.stopPropagation()}><button className="premium-modal-close" aria-label={t('close')} onClick={()=>setPremiumActivated(false)}><X size={19}/></button><div className="premium-success-mark"><Crown size={24}/></div><h2 id="premium-thanks">{{pl:'Dziękujemy za zakup!',en:'Thank you for your purchase!',de:'Vielen Dank für deinen Kauf!',fr:'Merci pour votre achat !',es:'¡Gracias por tu compra!',it:'Grazie per il tuo acquisto!',ru:'Спасибо за покупку!'}[language]}</h2><p>{{pl:'Premium zostało aktywowane na Twoim koncie.',en:'Premium has been activated on your account.',de:'Premium ist für dein Konto aktiv.',fr:'Premium a été activé sur votre compte.',es:'Premium se ha activado en tu cuenta.',it:'Premium è stato attivato sul tuo account.',ru:'Premium активирован на вашем аккаунте.'}[language]}</p><button className="primary-btn" onClick={()=>setPremiumActivated(false)}>{t('close')}</button></section></div>}
  </main>;
}

