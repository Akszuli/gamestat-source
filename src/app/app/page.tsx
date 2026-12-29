'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Crown, Download, LockKeyhole, Settings as SettingsIcon, X } from 'lucide-react';
import DisconnectedGamePanel from '../../components/DisconnectedGamePanel';
import BrandLogo from '../../components/BrandLogo';
import LanguagePicker from '../../components/LanguagePicker';
import SettingsDialog from '../../components/SettingsDialog';
import GameMark from '../../components/GameMark';
import { preferredLanguage, refreshNavigate, readDisplay } from '../../lib/preferences';
import AdminDirectory from '../../components/AdminDirectory';
import Cs2StatsPanel from '../../components/Cs2StatsPanel';
import ChessStatsPanel from '../../components/ChessStatsPanel';
import RoleBadge, { type AccountRole } from '../../components/RoleBadge';
import PremiumModal from '../../components/PremiumModal';
import SubscriptionSettings from '../../components/SubscriptionSettings';
import { AccountConnection, useAccountConnection } from '../../components/AccountConnection';
import { supabase } from '../../lib/supabase';
import AccountActions from '../../components/AccountActions';
import { readPremiumDetails } from '../../lib/account-billing';
import { startInstallerDownload } from '../../lib/downloads';
import { detectLanguage, languageNames, translate, type Language } from '../../lib/i18n';

type GameId = 'cs' | 'lol' | 'val' | 'cr' | 'tft' | 'chess';
const games: {id:GameId;name:string;mark:string;premium?:boolean}[] = [
  {id:'cs',name:'Counter-Strike 2',mark:'CS'},
  {id:'chess',name:'Chess.com',mark:'♟'},
  {id:'lol',name:'League of Legends',mark:'LoL'},
  {id:'val',name:'Valorant',mark:'V'},
  {id:'cr',name:'Clash Royale',mark:'CR'},
  {id:'tft',name:'Teamfight Tactics',mark:'TFT',premium:true},
];

export default function StatisticsApp(){
  const [game,setGame]=useState<GameId>('cs');
  const [notice,setNotice]=useState('');
  const [desktopApp,setDesktopApp]=useState(false);
  const [closeConfirmOpen,setCloseConfirmOpen]=useState(false);
  const [desktopWebAuth,setDesktopWebAuth]=useState(false);
  const [authReady,setAuthReady]=useState(false);
  const [authUser,setAuthUser]=useState<{id:string;email?:string}|null>(null);
  const connection=useAccountConnection(authUser?.id);
  const [authMode,setAuthMode]=useState<'login'|'signup'|'verify'>('login');
  const [username,setUsername]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [verificationCode,setVerificationCode]=useState('');
  const [authMessage,setAuthMessage]=useState('');
  const [authMessageKind,setAuthMessageKind]=useState<'error'|'success'>('error');
  const [authBusy,setAuthBusy]=useState(false);
  const [language,setLanguage]=useState<Language>('en');
  const [preferencesReady,setPreferencesReady]=useState(false);
  const [brightness,setBrightness]=useState(100);
  const [uiScale,setUiScale]=useState(100);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [accountRole,setAccountRole]=useState<AccountRole>('player');
  const [staffView,setStaffView]=useState(false);
  const [premiumOpen,setPremiumOpen]=useState(false);
  const [premiumBusy,setPremiumBusy]=useState(false);
  const [premiumError,setPremiumError]=useState('');
  const [premiumActivated,setPremiumActivated]=useState(false);
  const [premiumLifetime,setPremiumLifetime]=useState(false);
  const [hasSubscription,setHasSubscription]=useState(false);
  const [premiumExpiresAt,setPremiumExpiresAt]=useState<string|null>(null);
  const t=(key:Parameters<typeof translate>[1],values?:Record<string,string>)=>translate(language,key,values);
  const downloadInstaller=()=>void startInstallerDownload(Boolean(authUser));
  useEffect(()=>{
    const runningInDesktop=Boolean(window.gameStatsDesktop)||navigator.userAgent.includes('Electron');
    setDesktopApp(runningInDesktop);
    if(!runningInDesktop){
      const current=new URLSearchParams(window.location.search);
      const forward=new URLSearchParams();
      if(current.get('auth')==='login'||current.get('auth')==='signup')forward.set('auth',current.get('auth')!);
      if(current.get('premium')==='1')forward.set('premium','1');
      window.location.replace(`/${forward.size?`?${forward.toString()}`:''}`);
      return;
    }
    setDesktopWebAuth(new URLSearchParams(window.location.search).get('desktopWebAuth')==='1');
    setLanguage(preferredLanguage(runningInDesktop?'en':undefined));
    setGame(readDisplay().defaultGame);
    const savedBrightness=Number(localStorage.getItem('gamestats-brightness'));
    const savedScale=Number(localStorage.getItem('gamestats-scale'));
    if(savedBrightness>=70&&savedBrightness<=130)setBrightness(savedBrightness);
    if(savedScale>=85&&savedScale<=120)setUiScale(savedScale);
    setPreferencesReady(true);
    setStaffView(new URLSearchParams(window.location.search).get('view')==='staff');
    if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>undefined);
    const requestedAuth=new URLSearchParams(window.location.search).get('auth');
    if(requestedAuth==='signup') setAuthMode('signup');
    if(requestedAuth==='login') setAuthMode('login');
    if(!supabase){setAuthReady(true);return;}
    void supabase.auth.getSession().then(({data})=>{setAuthUser(data.session?.user??null);setAuthReady(true);}).catch(()=>setAuthReady(true));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setAuthUser(session?.user??null));
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!preferencesReady)return;
    document.documentElement.lang=language;
    document.body.dataset.game=game;
    localStorage.setItem('gamestats-brightness',String(brightness));
    localStorage.setItem('gamestats-scale',String(uiScale));
  },[language,game,brightness,uiScale,preferencesReady]);
  useEffect(()=>{
    let active=true;
    if(!supabase||!authUser){setAccountRole('player');return;}
    void supabase.rpc('gamestats_my_role').then(({data,error})=>{
      if(!active)return;
      const role=String(data??'player');
      if(!error&&['player','premium','admin','head_admin','owner'].includes(role))setAccountRole(role as AccountRole);
    });
    return ()=>{active=false;};
  },[authUser]);
  useEffect(()=>{
    let active=true;
    if(!supabase||!authUser){setPremiumLifetime(false);setPremiumExpiresAt(null);return;}
    void readPremiumDetails(authUser.id).then(data=>{
      if(!active)return;
      setHasSubscription(Boolean(data?.hasSubscription));
      setPremiumLifetime(Boolean(data?.lifetime));
      setPremiumExpiresAt(data?.expiresAt??null);
    });
    return ()=>{active=false;};
  },[authUser]);
  useEffect(()=>{
    if(!authReady || !desktopApp)return;
    const bridge=(window as Window & {gameStatsDesktop?:{notifyReady?:()=>void}}).gameStatsDesktop;
    bridge?.notifyReady?.();
  },[authReady,desktopApp]);
  useEffect(()=>{
    if(!desktopApp)return;
    const bridge=window.gameStatsDesktop;
    if(!bridge?.onCloseRequest)return;
    return bridge.onCloseRequest(()=>setCloseConfirmOpen(true));
  },[desktopApp]);
  useEffect(()=>{
    if(!closeConfirmOpen)return;
    window.gameStatsDesktop?.closeConfirmationReady();
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key!=='Escape')return;
      setCloseConfirmOpen(false);
      void window.gameStatsDesktop?.resolveCloseRequest(false);
    };
    window.addEventListener('keydown',onKeyDown);
    return ()=>window.removeEventListener('keydown',onKeyDown);
  },[closeConfirmOpen]);
  useEffect(()=>{
    if(!authUser)return;
    const params=new URLSearchParams(window.location.search);
    const premiumStatus=params.get('premium');
    if(premiumStatus==='1'){setPremiumOpen(true);window.history.replaceState({},'',window.location.pathname);return;}
    if(premiumStatus==='cancelled'){setPremiumError('cancelled');setPremiumOpen(true);window.history.replaceState({},'',window.location.pathname);return;}
    if(premiumStatus!=='success'||!supabase)return;
    let active=true;
    let attempts=0;
    const poll=async()=>{
      if(!active||!supabase)return;
      attempts+=1;
      const {data,error}=await supabase.rpc('gamestats_my_role');
      const role=String(data??'player');
      if(!error&&role==='premium'){
        setAccountRole('premium');
        const account=await readPremiumDetails(authUser.id);
        setHasSubscription(Boolean(account?.hasSubscription));setPremiumLifetime(Boolean(account?.lifetime));setPremiumExpiresAt(account?.expiresAt??null);setPremiumActivated(true);
        window.history.replaceState({},'',window.location.pathname);
      }else if(attempts<16){window.setTimeout(poll,1500);}
      else {setPremiumOpen(true);setPremiumError('problem');window.history.replaceState({},'',window.location.pathname);}
    };
    void poll();
    return ()=>{active=false;};
  },[authUser]);
  const install=downloadInstaller;
  const openPremium=()=>{
    setPremiumError('');
    if(!authUser){window.location.assign('/app/?auth=login&premium=1');return;}
    setPremiumOpen(true);
  };
  const startPremiumCheckout=async(plan:'monthly'|'month_pass'|'lifetime',currency:'pln'|'eur'|'usd'|'gbp'|'chf'|'cad'|'aud')=>{
    if(connection.status!=='verified'){setPremiumError('problem');connection.retry();return;}
    if(!supabase){setPremiumError('problem');return;}
    setPremiumBusy(true);setPremiumError('');
    const {data,error}=await supabase.functions.invoke('premium-payments',{body:{plan,currency,language}});
    if(error||!data?.url){setPremiumBusy(false);setPremiumError('problem');return;}
    window.location.assign(data.url);
  };
  const openBillingPortal=async()=>{
    if(!supabase){setPremiumError('problem');return;}
    setPremiumBusy(true);setPremiumError('');
    const {data,error}=await supabase.functions.invoke('premium-payments',{body:{action:'portal'}});
    if(error||!data?.url){setPremiumBusy(false);setPremiumError('problem');return;}
    window.location.assign(data.url);
  };
  const connect=()=>{
    const provider=game==='cs'?'Steam':game==='cr'?'Clash Royale':'Riot';
    setNotice(game==='cr'?t('clashWait'):`${provider==='Steam'?t('steamWait'):t('riotWait')} ${t('noPasswords')}`);
    window.setTimeout(()=>setNotice(''),4500);
  };
  const submitAuth=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setAuthMessage('');
    if(!supabase){setAuthMessageKind('error');setAuthMessage(t('authSetup'));return;}
    setAuthBusy(true);
    try{
      if(authMode==='signup'){
        const {error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{username:username.trim()}}});
        if(error) throw error;
        setAuthMode('verify');setAuthMessageKind('success');setAuthMessage(t('codeSent',{email:email.trim()}));
      }else if(authMode==='verify'){
        const {error}=await supabase.auth.verifyOtp({email:email.trim(),token:verificationCode.trim(),type:'signup'});
        if(error) throw error;
        setAuthMessageKind('success');setAuthMessage(t('confirmed'));
      }else{
        const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
        const next=new URL(window.location.href);next.searchParams.delete('auth');refreshNavigate(next.pathname+next.search);
      }
    }catch(error){setAuthMessageKind('error');const raw=error instanceof Error?error.message:'';setAuthMessage(raw.toLowerCase().includes('invalid login')? (language==='pl'?'Nieprawidłowy e-mail lub hasło.':language==='de'?'E-Mail-Adresse oder Passwort ist falsch.':language==='fr'?'Adresse e-mail ou mot de passe incorrect.':language==='es'?'Correo o contraseña incorrectos.':language==='it'?'E-mail o password non corretti.':language==='ru'?'Неверная почта или пароль.':'Email or password is incorrect.') : raw.toLowerCase().includes('email not confirmed') ? (language==='pl'?'Potwierdź adres e-mail przed zalogowaniem.':language==='de'?'Bestätige zuerst deine E-Mail-Adresse.':language==='fr'?'Confirmez votre adresse e-mail avant de vous connecter.':language==='es'?'Confirma tu correo antes de iniciar sesión.':language==='it'?'Conferma l’e-mail prima di accedere.':language==='ru'?'Подтвердите адрес электронной почты.':'Confirm your email address before signing in.') : t('authFailed'));}
    finally{setAuthBusy(false);}
  };
  const resendCode=async()=>{
    if(!supabase)return;
    setAuthBusy(true);setAuthMessage('');
    const {error}=await supabase.auth.resend({type:'signup',email:email.trim()});
    setAuthMessageKind(error?'error':'success');setAuthMessage(error?t('authFailed'):t('resendOk'));setAuthBusy(false);
  };
  const logout=async()=>{if(!supabase)return;const {error}=await supabase.auth.signOut({scope:'local'});if(error){setNotice(t('authFailed'));return;}setAuthUser(null);setAuthMode('login');setSettingsOpen(false);refreshNavigate('/app/');};
  const openWebsiteAuth=(mode:'login'|'signup')=>{
    const bridge=(window as Window & {gameStatsDesktop?:{openWebsiteAuth:(mode:'login'|'signup')=>Promise<void>}}).gameStatsDesktop;
    if(bridge){void bridge.openWebsiteAuth(mode);return;}
    window.location.assign(`/app/?auth=${mode}`);
  };
  const activeGame=games.find(item=>item.id===game)!;
  const gameSwitch=<nav className="app-game-switch" role="tablist" aria-label={t('panel')}>{games.map(g=><button key={g.id} role="tab" aria-selected={game===g.id} className={`game-tab ${game===g.id?'active':''}`} onClick={()=>{setGame(g.id);setNotice('')}}><span className="game-icon"><GameMark game={g.id}/></span><span>{g.name}</span>{g.premium&&<><span className="premium-tag">PREMIUM</span><LockKeyhole size={11}/></>}</button>)}</nav>;
  const staffLabels:Record<Language,string>={en:'Admin',pl:'Admin',de:'Admin',fr:'Admin',es:'Admin',it:'Admin',ru:'Админ'};
  const premiumLabels:Record<Language,{activate:string;active:string}>={en:{activate:'Activate Premium',active:'Premium active'},pl:{activate:'Aktywuj Premium',active:'Premium aktywne'},de:{activate:'Premium aktivieren',active:'Premium aktiv'},fr:{activate:'Activer Premium',active:'Premium actif'},es:{activate:'Activar Premium',active:'Premium activo'},it:{activate:'Attiva Premium',active:'Premium attivo'},ru:{activate:'Активировать Premium',active:'Premium активен'}};
  const settingsDialog=settingsOpen?<SettingsDialog language={language} onLanguage={setLanguage} brightness={brightness} onBrightness={setBrightness} scale={uiScale} onScale={setUiScale} onClose={()=>setSettingsOpen(false)}>
    {authUser&&accountRole!=='player'&&<div className="settings-role-version"><span>Version 1.0.41</span><RoleBadge role={accountRole} language={language}/></div>}
    {authUser&&['admin','head_admin','owner'].includes(accountRole)&&<button className="outline-btn settings-admin" onClick={()=>{setSettingsOpen(false);setStaffView(true);window.history.pushState({},'',`${window.location.pathname}?view=staff`);}}>{staffLabels[language]}</button>}
    {authUser&&<SubscriptionSettings language={language}/>}
    {authUser&&<AccountActions language={language} onLogout={()=>void logout()} onChanged={()=>refreshNavigate('/app/')}/>}
  </SettingsDialog>:null;
  if(!authReady) return <main className="app-only auth-page"><div className="auth-loading"><BrandLogo/>{t('opening')}</div></main>;
  if(!authUser) return <main className={`app-only auth-page ${desktopApp?'desktop-auth':''}`}>
    <a className="auth-brand" href={desktopApp?'#auth-card':'/'} onClick={event=>{if(window.gameStatsDesktop){event.preventDefault();document.getElementById('auth-card')?.scrollIntoView({behavior:'smooth'});}}} aria-label="gamestat.eu"><BrandLogo/>gamestat.eu</a>
    <section className="auth-card" id="auth-card">
      <div className="auth-logo"><BrandLogo/></div>
      {!desktopApp&&<div className="section-kicker">{t('account')}</div>}
      <h1>{authMode==='signup'?t('signup'):authMode==='verify'?t('verify'):t('login')}</h1>
      <p className="auth-intro">{authMode==='verify'?t('verifyIntro'):t('signInIntro')}</p>
      {desktopApp&&!desktopWebAuth?<div className="desktop-auth-actions"><button className="primary-btn auth-submit" type="button" onClick={()=>openWebsiteAuth('login')}>{t('login')}</button><button className="outline-btn desktop-signup" type="button" onClick={()=>openWebsiteAuth('signup')}>{t('signup')}</button></div>:<><form className="auth-form" onSubmit={submitAuth}>
        {authMode==='signup'&&<label>{t('username')}<input autoComplete="username" required minLength={3} maxLength={24} value={username} onChange={event=>setUsername(event.target.value)}/></label>}
        {authMode!=='verify'&&<label>{t('email')}<input type="email" autoComplete="email" required value={email} onChange={event=>setEmail(event.target.value)}/></label>}
        {authMode==='verify'&&<label>{t('code')}<input inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} value={verificationCode} onChange={event=>setVerificationCode(event.target.value.replace(/\D/g,''))} placeholder="000000"/></label>}
        {authMode!=='verify'&&<label>{t('password')}<input type="password" autoComplete={authMode==='signup'?'new-password':'current-password'} required minLength={8} value={password} onChange={event=>setPassword(event.target.value)} placeholder={t('passwordHint')}/></label>}
        <button className="primary-btn auth-submit" type="submit" disabled={authBusy}>{authBusy?t('wait'):authMode==='signup'?t('submitSignup'):authMode==='verify'?t('activate'):t('login')}</button>
      </form>
      {authMessage&&<p className={`auth-message ${authMessageKind}`} role="status">{authMessage}</p>}
      {authMode==='verify'?<button className="auth-link" type="button" onClick={resendCode} disabled={authBusy}>{t('resend')}</button>:<button className="auth-link" type="button" onClick={()=>{setAuthMode(authMode==='signup'?'login':'signup');setAuthMessage('')}}>{authMode==='signup'?t('hasAccount'):t('noAccount')}</button>}
      {!supabase&&<p className="auth-setup-note">{t('authSetup')}</p>}</>}
      {!desktopApp&&<a className="auth-back" href="/">{t('back')}</a>}
    </section>
  </main>;
  if(staffView) return <main className={`app-only theme-${game} ${desktopApp?'desktop-mode':''}`} style={{'--ui-scale':uiScale/100,filter:`brightness(${brightness}%)`} as CSSProperties}><section className="app-body staff-body"><div className="staff-role-current"><span>Version 1.0.41</span><RoleBadge role={accountRole} language={language}/></div><AdminDirectory role={accountRole} language={language} onBack={()=>{setStaffView(false);window.history.pushState({},'',window.location.pathname);}}/></section>{settingsDialog}</main>;
  return <main className={`app-only theme-${game} ${desktopApp?'desktop-mode':''}`} style={{'--ui-scale':uiScale/100,filter:`brightness(${brightness}%)`} as CSSProperties}>
    <header id="app-topbar" className={`app-topbar ${desktopApp?'desktop-app-topbar':''}`}><a className="brand" href={desktopApp?'#app-topbar':'/'} onClick={event=>{if(window.gameStatsDesktop){event.preventDefault();window.scrollTo({top:0,behavior:'smooth'});}}} aria-label="gamestat.eu"><BrandLogo/>gamestat.eu</a>{!desktopApp&&<LanguagePicker language={language} onChange={setLanguage}/>}<div className="app-top-actions"><AccountConnection language={language} status={connection.status} retry={connection.retry}/>{authUser.email&&<span className="app-account-state" title={authUser.email}>{authUser.email}</span>}<button className="premium-activate" onClick={openPremium}>{accountRole==='premium'||['admin','head_admin','owner'].includes(accountRole)?premiumLabels[language].active:premiumLabels[language].activate}</button><button className="outline-btn icon-action" aria-label={t('settings')} title={t('settings')} onClick={()=>setSettingsOpen(true)}><SettingsIcon size={18}/></button>{!desktopApp&&<button className="outline-btn icon-action" aria-label={t('install')} title={t('install')} onClick={install}><Download size={18}/></button>}</div></header>
    <section className="app-body">
      {desktopApp&&<div className="desktop-game-switch">{gameSwitch}</div>}{!desktopApp&&<div className="browser-game-switch">{gameSwitch}</div>}
      {game!=='chess'&&<div className="app-heading"><div><div className="section-kicker">{activeGame.name.toUpperCase()}</div><h1>{activeGame.name}</h1></div></div>}
      <div className={"dashboard app-dashboard " + (game==="chess" ? "chess-dashboard" : "")}>
        {game==='cs'?<Cs2StatsPanel language={language} role={accountRole}/>:game==='chess'?<ChessStatsPanel language={language} role={accountRole}/>:game==='tft'?<div className="premium-screen"><div className="section-kicker">TEAMFIGHT TACTICS</div><h3>{t('tftTitle')}</h3><p>{t('tftBody')}</p><button className="outline-btn" onClick={connect}>{t('connect',{provider:'Riot ID'})}</button></div>:<DisconnectedGamePanel game={game} onConnect={connect} language={language}/>}
      </div>
    </section>
    <footer className="app-legal">{t('legal')} <a href="https://supercell.com/en/fan-content-policy/" target="_blank" rel="noreferrer">{t('policy')}</a>.</footer>
    {notice&&<div className="toast" role="status">{notice}</div>}{settingsDialog}{premiumOpen&&<PremiumModal language={language} active={accountRole==='premium'} lifetime={premiumLifetime} hasSubscription={hasSubscription} expiresAt={premiumExpiresAt} staff={['admin','head_admin','owner'].includes(accountRole)} busy={premiumBusy} error={premiumError} onClose={()=>{setPremiumOpen(false);setPremiumError('');}} onBuy={startPremiumCheckout} onManage={openBillingPortal}/>}{premiumActivated&&<div className="premium-modal-backdrop" onClick={()=>setPremiumActivated(false)}><section className="premium-success" role="dialog" aria-modal="true" aria-labelledby="premium-success-title" onClick={event=>event.stopPropagation()}><button className="premium-modal-close" aria-label={language==='pl'?'Zamknij':'Close'} onClick={()=>setPremiumActivated(false)}><X size={19}/></button><div className="premium-success-mark"><Crown size={24}/></div><h2 id="premium-success-title">{language==='pl'?'Dziękujemy za zakup!':language==='de'?'Vielen Dank für deinen Kauf!':language==='fr'?'Merci pour votre achat !':language==='es'?'¡Gracias por tu compra!':language==='it'?'Grazie per il tuo acquisto!':language==='ru'?'Спасибо за покупку!':'Thank you for your purchase!'}</h2><p>{language==='pl'?'Premium zostało aktywowane na Twoim koncie.':language==='de'?'Premium wurde für dein Konto aktiviert.':language==='fr'?'Premium a été activé sur votre compte.':language==='es'?'Premium se ha activado en tu cuenta.':language==='it'?'Premium è stato attivato sul tuo account.':language==='ru'?'Premium активирован на вашем аккаунте.':'Premium has been activated on your account.'}</p><button className="primary-btn" onClick={()=>setPremiumActivated(false)}>{language==='pl'?'Gotowe':'Done'}</button></section></div>}{desktopApp&&closeConfirmOpen&&typeof document!=='undefined'&&createPortal(<div className="app-close-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget){setCloseConfirmOpen(false);void window.gameStatsDesktop?.resolveCloseRequest(false);}}}><section className="app-close-dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-close-title" aria-describedby="app-close-description"><h2 id="app-close-title">{language==='pl'?'Zamknąć gamestat.eu?':'Close gamestat.eu?'}</h2><p id="app-close-description">{language==='pl'?'Aplikacja może działać w tle. Zamknięcie całkowicie zakończy synchronizację i proces aplikacji.':'The app can keep running in the background. Closing it fully stops syncing and exits the app.'}</p><div className="app-close-actions"><button className="outline-btn" onClick={()=>{setCloseConfirmOpen(false);void window.gameStatsDesktop?.resolveCloseRequest(false);}}>{language==='pl'?'Wróć do aplikacji':'Keep open'}</button><button className="app-close-quit" onClick={()=>void window.gameStatsDesktop?.resolveCloseRequest(true)}>{language==='pl'?'Zamknij całkowicie':'Close completely'}</button></div></section></div>,document.body)}
  </main>;
}

