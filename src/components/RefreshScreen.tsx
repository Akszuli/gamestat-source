'use client';
import { useEffect, useState } from 'react';
import { applyDisplay, readDisplay, preferredLanguage } from '../lib/preferences';
import { translate } from '../lib/i18n';

// The static shell is visible only during a browser reload.
export default function RefreshScreen() {
  const [label,setLabel]=useState('Opening gamestat.eu…');
  useEffect(() => {
    applyDisplay(readDisplay());
    setLabel(translate(preferredLanguage(),'opening'));
    const root=document.documentElement;
    const finish=()=>{
      const elapsed=performance.now()-Number(root.dataset.refreshStart??0);
      return window.setTimeout(()=>root.classList.remove('refresh-loading'),Math.max(0,320-elapsed));
    };
    let timer=finish();
    const restored=(event:PageTransitionEvent)=>{
      if(!event.persisted)return;
      root.classList.add('refresh-loading');
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>root.classList.remove('refresh-loading'),320);
    };
    window.addEventListener('pageshow',restored);
    return ()=>{window.clearTimeout(timer);window.removeEventListener('pageshow',restored);};
  },[]);
  return <div className="refresh-screen" role="status" aria-label={label}>
    <svg viewBox="4 28 96 88" aria-hidden="true"><path d="M77 36c-6-4-13-6-22-6-18 0-30 11-30 27 0 15 11 25 28 25 6 0 12-1 17-4v8c0 8-6 13-16 13-9 0-17-3-24-8l-9 15c9 7 21 11 34 11 23 0 37-12 37-33V35H77zm-17 30c-8 0-13-4-13-10s5-10 13-10 13 4 13 10-5 10-13 10z" fill="currentColor"/></svg>
    <span>{label}</span>
  </div>;
}
