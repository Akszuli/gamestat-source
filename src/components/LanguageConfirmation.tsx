'use client';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { rememberLanguage } from '../lib/preferences';
import type { Language } from '../lib/i18n';

const copy:Record<Language,[string,string,string,string]> = {
  pl:['Zapamiętać język?','Czy zapisać ten wybór na tym urządzeniu?','Tak, zapamiętaj','Nie, tylko na tę sesję'],
  en:['Remember language?','Save this choice on this device?','Yes, remember','No, this session only'],
  de:['Sprache merken?','Diese Auswahl auf diesem Gerät speichern?','Ja, merken','Nein, nur diese Sitzung'],
  fr:['Mémoriser la langue ?','Enregistrer ce choix sur cet appareil ?','Oui, mémoriser','Non, cette session'],
  es:['¿Recordar idioma?','¿Guardar esta elección en este dispositivo?','Sí, recordar','No, solo esta sesión'],
  it:['Ricordare la lingua?','Salvare questa scelta sul dispositivo?','Sì, ricorda','No, solo questa sessione'],
  ru:['Запомнить язык?','Сохранить выбор на этом устройстве?','Да, запомнить','Нет, только на сеанс'],
};
export default function LanguageConfirmation({language, onClose}:{language:Language;onClose:()=>void}) {
  const t=copy[language];
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[onClose]);
  if(typeof document==='undefined')return null;
  return createPortal(<div className="settings-backdrop confirm-backdrop" onClick={onClose}>
    <section className="settings-panel language-confirm" role="dialog" aria-modal="true" aria-labelledby="language-confirm-title" onClick={e=>e.stopPropagation()}>
      <h2 id="language-confirm-title">{t[0]}</h2><p>{t[1]}</p>
      <div className="confirm-actions"><button className="outline-btn" autoFocus onClick={onClose}>{t[3]}</button>
      <button className="primary-btn" onClick={()=>{rememberLanguage(language);onClose();}}>{t[2]}</button></div>
    </section>
  </div>,document.body);
}
