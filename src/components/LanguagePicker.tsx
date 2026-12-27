'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { languageNames, type Language } from '../lib/i18n';
import { selectSessionLanguage } from '../lib/preferences';
import LanguageConfirmation from './LanguageConfirmation';

function CountryFlag({ language }: { language: Language }) {
  const flag = (() => {
    switch (language) {
      case 'pl': return <><rect width="24" height="8" fill="#fff"/><rect y="8" width="24" height="8" fill="#dc143c"/></>;
      case 'de': return <><rect width="24" height="5.34" fill="#111"/><rect y="5.33" width="24" height="5.34" fill="#dd0000"/><rect y="10.66" width="24" height="5.34" fill="#ffce00"/></>;
      case 'fr': return <><rect width="8" height="16" fill="#0055a4"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#ef4135"/></>;
      case 'es': return <><rect width="24" height="4" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/><rect y="12" width="24" height="4" fill="#aa151b"/></>;
      case 'it': return <><rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#ce2b37"/></>;
      case 'ru': return <><rect width="24" height="5.34" fill="#fff"/><rect y="5.33" width="24" height="5.34" fill="#0039a6"/><rect y="10.66" width="24" height="5.34" fill="#d52b1e"/></>;
      default: return <><rect width="24" height="16" fill="#21468b"/><path d="M0 0 24 16M24 0 0 16" stroke="#fff" strokeWidth="4"/><path d="M0 0 24 16M24 0 0 16" stroke="#c8102e" strokeWidth="1.7"/><path d="M12 0v16M0 8h24" stroke="#fff" strokeWidth="6"/><path d="M12 0v16M0 8h24" stroke="#c8102e" strokeWidth="3"/></>;
    }
  })();
  return <svg className="country-flag" viewBox="0 0 24 16" aria-hidden="true">{flag}<rect x=".5" y=".5" width="23" height="15" rx="2" fill="none" stroke="rgba(255,255,255,.28)"/></svg>;
}

export default function LanguagePicker({ language, onChange }: { language: Language; onChange: (language: Language) => void }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Language|null>(null);
  const container=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;
    const pointer=(event:PointerEvent)=>{if(!container.current?.contains(event.target as Node))setOpen(false);};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);container.current?.querySelector('button')?.focus();}};
    document.addEventListener('pointerdown',pointer);
    document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',pointer);document.removeEventListener('keydown',key);};
  },[open]);
  return <div ref={container} className="language-picker">
    <button type="button" className="language-trigger" aria-label={languageNames[language]} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <CountryFlag language={language}/><ChevronDown size={13}/>
    </button>
    {open && <div className="language-menu" role="menu">{(Object.keys(languageNames) as Language[]).map(code =>
      <button type="button" role="menuitem" key={code} onClick={() => { if(code!==language){selectSessionLanguage(code);onChange(code);setPending(code);} setOpen(false); }}>
        <CountryFlag language={code}/>{languageNames[code]}{code === language && <span className="language-selected">✓</span>}
      </button>
    )}</div>}
  {pending&&<LanguageConfirmation language={pending} onClose={()=>setPending(null)}/>}
  </div>;
}
