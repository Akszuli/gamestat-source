'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, RotateCcw, Settings as SettingsIcon, Settings2, Palette, Accessibility, UserRound, LayoutDashboard, Shield, History, Activity } from 'lucide-react';
import { languageNames, translate, type Language } from '../lib/i18n';
import { applyDisplay, defaultDisplay, readDisplay, saveDisplay, selectSessionLanguage, type DisplayPreferences } from '../lib/preferences';
import LanguageConfirmation from './LanguageConfirmation';
import { clearSavedAccounts } from './AccountActions';

const labels:Record<Language,[string,string,string,string,string,string,string,string,string]> = {
  pl:['Wygląd','Ogranicz animacje','Kompaktowy układ','Wyższy kontrast','Domyślna gra','Przywróć ustawienia','Interfejs i dostępność','Preferencje zapisane na tym urządzeniu.','Konto'],
  en:['Appearance','Reduce motion','Compact layout','Higher contrast','Default game','Reset settings','Interface and accessibility','Preferences are saved on this device.','Account'],
  de:['Darstellung','Animationen reduzieren','Kompaktes Layout','Höherer Kontrast','Standardspiel','Einstellungen zurücksetzen','Oberfläche und Barrierefreiheit','Einstellungen werden auf diesem Gerät gespeichert.','Konto'],
  fr:['Apparence','Réduire les animations','Disposition compacte','Contraste élevé','Jeu par défaut','Réinitialiser','Interface et accessibilité','Préférences enregistrées sur cet appareil.','Compte'],
  es:['Apariencia','Reducir animaciones','Diseño compacto','Mayor contraste','Juego predeterminado','Restablecer ajustes','Interfaz y accesibilidad','Preferencias guardadas en este dispositivo.','Cuenta'],
  it:['Aspetto','Riduci animazioni','Layout compatto','Contrasto maggiore','Gioco predefinito','Ripristina impostazioni','Interfaccia e accessibilità','Preferenze salvate su questo dispositivo.','Account'],
  ru:['Оформление','Уменьшить анимацию','Компактный вид','Повышенный контраст','Игра по умолчанию','Сбросить настройки','Интерфейс и доступность','Настройки сохранены на устройстве.','Аккаунт'],
};
const tabs:Record<Language,[string,string,string,string]> = {
  pl:['Ogólne','Wygląd','Dostępność','Konto'], en:['General','Appearance','Accessibility','Account'],
  de:['Allgemein','Darstellung','Barrierefreiheit','Konto'], fr:['Général','Apparence','Accessibilité','Compte'],
  es:['General','Apariencia','Accesibilidad','Cuenta'], it:['Generali','Aspetto','Accessibilità','Account'],
  ru:['Общие','Оформление','Доступность','Аккаунт'],
};
const tabIds=['general','appearance','accessibility','panel','history','sync','privacy','account'] as const;
type TabId=typeof tabIds[number];
const extra:Record<Language,string[]>={
  pl:['Panel','Prywatność','Domyślny okres','Dzisiaj','Ostatnie 7 dni','Ostatnie 14 dni','Od połączenia','Usuń zapisane konta','Zapisane konta zostały usunięte z urządzenia.'],
  en:['Panel','Privacy','Default period','Today','Last 7 days','Last 14 days','Since connected','Remove saved accounts','Saved accounts were removed from this device.'],
  de:['Panel','Datenschutz','Standardzeitraum','Heute','Letzte 7 Tage','Letzte 14 Tage','Seit Verbindung','Gespeicherte Konten entfernen','Gespeicherte Konten wurden entfernt.'],
  fr:['Panneau','Confidentialité','Période par défaut','Aujourd’hui','7 derniers jours','14 derniers jours','Depuis la connexion','Supprimer les comptes enregistrés','Comptes enregistrés supprimés.'],
  es:['Panel','Privacidad','Periodo predeterminado','Hoy','Últimos 7 días','Últimos 14 días','Desde la conexión','Eliminar cuentas guardadas','Cuentas guardadas eliminadas.'],
  it:['Pannello','Privacy','Periodo predefinito','Oggi','Ultimi 7 giorni','Ultimi 14 giorni','Dalla connessione','Rimuovi account salvati','Account salvati rimossi.'],
  ru:['Панель','Приватность','Период по умолчанию','Сегодня','Последние 7 дней','Последние 14 дней','С момента подключения','Удалить сохранённые аккаунты','Сохранённые аккаунты удалены.'],
};
const privacyCopy:Record<Language,[string,string]>={
  pl:['Domyślny tryb CS2','Ukryj SteamID w panelu'],en:['Default CS2 mode','Hide SteamID in panel'],
  de:['Standard-CS2-Modus','SteamID im Panel ausblenden'],fr:['Mode CS2 par défaut','Masquer le SteamID dans le panneau'],
  es:['Modo CS2 predeterminado','Ocultar SteamID en el panel'],it:['Modalità CS2 predefinita','Nascondi SteamID nel pannello'],
  ru:['Режим CS2 по умолчанию','Скрыть SteamID в панели'],
};
const more:Record<Language,string[]>={
  pl:['Historia','Synchronizacja','Mecze na stronę','Pokaż informacje o synchronizacji','Kolor akcentu','Kolor gry','Złoty gamestat.eu'],
  en:['History','Synchronization','Matches per page','Show sync details','Accent color','Game color','gamestat.eu gold'],
  de:['Verlauf','Synchronisierung','Matches pro Seite','Sync-Details anzeigen','Akzentfarbe','Spielfarbe','gamestat.eu Gold'],
  fr:['Historique','Synchronisation','Matchs par page','Afficher les détails de synchronisation','Couleur d’accent','Couleur du jeu','Or gamestat.eu'],
  es:['Historial','Sincronización','Partidas por página','Mostrar detalles de sincronización','Color de acento','Color del juego','Dorado gamestat.eu'],
  it:['Cronologia','Sincronizzazione','Partite per pagina','Mostra dettagli di sincronizzazione','Colore accento','Colore del gioco','Oro gamestat.eu'],
  ru:['История','Синхронизация','Матчей на странице','Показывать сведения о синхронизации','Цвет акцента','Цвет игры','Золото gamestat.eu'],
};
const gameNames = {cs:'Counter-Strike 2',lol:'League of Legends',val:'Valorant',cr:'Clash Royale',tft:'Teamfight Tactics'};
export default function SettingsDialog({language,onLanguage,brightness,onBrightness,scale,onScale,onClose,children}:{
  language:Language;onLanguage:(l:Language)=>void;brightness:number;onBrightness:(n:number)=>void;
  scale:number;onScale:(n:number)=>void;onClose:()=>void;children?:ReactNode;
}) {
  const [display,setDisplay]=useState<DisplayPreferences>(defaultDisplay);
  const [pending,setPending]=useState<Language|null>(null);
  const [closing,setClosing]=useState(false);
  const [tab,setTab]=useState<TabId>('general');
  const [cleared,setCleared]=useState(false);
  const closeTimer=useRef<number|null>(null);
  const panel=useRef<HTMLElement>(null);
  const closeRef=useRef(onClose);
  const requestClose=()=>{
    if(closeTimer.current!==null)return;
    if(document.body.dataset.motion==='reduced'||window.matchMedia('(prefers-reduced-motion: reduce)').matches){onClose();return;}
    setClosing(true);closeTimer.current=window.setTimeout(onClose,160);
  };
  closeRef.current=requestClose;
  const t=(key:Parameters<typeof translate>[1])=>translate(language,key);
  const words=labels[language];
  useEffect(()=>{
    setDisplay(readDisplay());
    const previous=document.activeElement as HTMLElement|null;
    panel.current?.focus();
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();closeRef.current();}
      if(e.key==='Tab'&&panel.current){
        const items=Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), select, input, a[href]'));
        if(!items.length)return;
        if(e.shiftKey&&(document.activeElement===items[0]||document.activeElement===panel.current)){e.preventDefault();items.at(-1)?.focus();}
        else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus();}
      }
    };
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('keydown',key);if(closeTimer.current!==null)window.clearTimeout(closeTimer.current);previous?.focus();};
  },[]);
  const update=(patch:Partial<DisplayPreferences>)=>{
    const next={...display,...patch};setDisplay(next);saveDisplay(next);
  };
  const reset=()=>{
    setDisplay({...defaultDisplay});saveDisplay({...defaultDisplay});onBrightness(100);onScale(100);
  };
  if(typeof document==='undefined')return null;
  return createPortal(<div className={`settings-backdrop settings-dialog-backdrop ${closing?'is-closing':''}`} onMouseDown={e=>{if(e.target===e.currentTarget)requestClose();}}>
    <section ref={panel} tabIndex={-1} className="settings-panel settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header><div className="settings-title"><span className="settings-symbol"><SettingsIcon size={20} strokeWidth={2}/></span><h2 id="settings-title">{t('settingsTitle')}</h2></div>
        <button className="settings-close" aria-label={t('close')} onClick={requestClose}><X size={19}/></button></header>
      <p className="settings-intro">{words[6]}</p>
      <div className="settings-layout">
        <nav className="settings-nav" role="tablist" aria-label={t('settingsTitle')} aria-orientation="vertical">
          {tabIds.map((id,i)=>{
            if(id==='account'&&!children)return null;
            const Icon=[Settings2,Palette,Accessibility,LayoutDashboard,History,Activity,Shield,UserRound][i];
            return <button key={id} type="button" role="tab" id={`settings-tab-${id}`} aria-selected={tab===id}
              aria-controls="settings-tab-panel" className={tab===id?'active':''} onClick={()=>setTab(id)}
              onKeyDown={e=>{
                if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key))return;
                e.preventDefault();
                const available=tabIds.filter(x=>x!=='account'||Boolean(children));
                const step=e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1;
                const next=available[(available.indexOf(id)+step+available.length)%available.length];
                setTab(next);document.getElementById(`settings-tab-${next}`)?.focus();
              }}><Icon size={18}/>{id==='panel'?extra[language][0]:id==='privacy'?extra[language][1]:id==='history'?more[language][0]:id==='sync'?more[language][1]:tabs[language][id==='account'?3:i]}</button>;
          })}
        </nav>
        <div className="settings-tab-panel" role="tabpanel" id="settings-tab-panel" aria-labelledby={`settings-tab-${tab}`}>
          <h3>{tab==='panel'?extra[language][0]:tab==='privacy'?extra[language][1]:tab==='history'?more[language][0]:tab==='sync'?more[language][1]:tabs[language][tab==='account'?3:tabIds.indexOf(tab)]}</h3>
          {tab==='general'&&<>
            <label>{t('language')}<select value={language} onChange={e=>{const next=e.target.value as Language;selectSessionLanguage(next);onLanguage(next);setPending(next);}}>{Object.entries(languageNames).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
            <button type="button" className="outline-btn settings-reset" onClick={reset}><RotateCcw size={15}/>{words[5]}</button>
          </>}
          {tab==='appearance'&&<>
            <label>{t('brightness')} <output>{brightness}%</output><input type="range" min="70" max="130" step="5" value={brightness} onChange={e=>onBrightness(Number(e.target.value))}/></label>
            <label>{t('size')} <output>{scale}%</output><input type="range" min="85" max="120" step="5" value={scale} onChange={e=>onScale(Number(e.target.value))}/></label>
            <label>{more[language][4]}<select value={display.accent} onChange={e=>update({accent:e.target.value as DisplayPreferences['accent']})}><option value="game">{more[language][5]}</option><option value="brand">{more[language][6]}</option></select></label>
          </>}
          {tab==='accessibility'&&<>
            {(['reducedMotion','contrast'] as const).map((key,i)=><label className="settings-toggle" key={key}><span>{words[i===0?1:3]}</span><input type="checkbox" checked={display[key]} onChange={e=>update({[key]:e.target.checked})}/></label>)}
          </>}
          {tab==='panel'&&<>
            <label>{words[4]}<select value={display.defaultGame} onChange={e=>update({defaultGame:e.target.value as DisplayPreferences['defaultGame']})}>{Object.entries(gameNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
            <label>{extra[language][2]}<select value={display.defaultPeriod} onChange={e=>update({defaultPeriod:e.target.value as DisplayPreferences['defaultPeriod']})}>{(['today','week','fortnight','connected'] as const).map((id,i)=><option key={id} value={id}>{extra[language][i+3]}</option>)}</select></label>
            <label>{privacyCopy[language][0]}<select value={display.defaultQueue} onChange={e=>update({defaultQueue:e.target.value as DisplayPreferences['defaultQueue']})}>{(['all','premier','competitive','wingman'] as const).map(id=><option key={id} value={id}>{id==='all'?(language==='pl'?'Wszystkie':language==='en'?'All':id):id==='competitive'&&language==='pl'?'Turniejowy':id}</option>)}</select></label>
            <label className="settings-toggle"><span>{words[2]}</span><input type="checkbox" checked={display.compact} onChange={e=>update({compact:e.target.checked})}/></label>
          </>}
          {tab==='privacy'&&<>
            <label className="settings-toggle"><span>{privacyCopy[language][1]}</span><input type="checkbox" checked={display.hideSteamId} onChange={e=>update({hideSteamId:e.target.checked})}/></label>
            <button type="button" className="outline-btn settings-reset" onClick={()=>{clearSavedAccounts();setCleared(true);}}><Shield size={15}/>{extra[language][7]}</button>
            {cleared&&<p role="status">{extra[language][8]}</p>}
          </>}
          {tab==='history'&&<label>{more[language][2]}<select value={display.historyPageSize} onChange={e=>update({historyPageSize:Number(e.target.value) as DisplayPreferences['historyPageSize']})}>{[10,25,50].map(n=><option key={n} value={n}>{n}</option>)}</select></label>}
          {tab==='sync'&&<label className="settings-toggle"><span>{more[language][3]}</span><input type="checkbox" checked={display.showSyncDetails} onChange={e=>update({showSyncDetails:e.target.checked})}/></label>}
          {tab==='account'&&<div className="settings-account-actions">{children}</div>}
        </div>
      </div>
    </section>
    {pending&&<LanguageConfirmation language={pending} onClose={()=>setPending(null)}/>}
  </div>,document.body);
}
