'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Language } from '../lib/i18n';

type Row={event_id:string;user_id:string;email:string;username:string;detail:string;amount:number|null;currency:string|null;happened_at:string;account_downloads:number|null};
const copy:Record<Language,string[]>={
  pl:['Użytkownicy','Pobrania','Wpłaty','Konto','Szczegóły','Data','Łącznie','Pobrania konta','Poprzednia','Następna','Nie udało się wczytać danych.','Brak zdarzeń.','Pobrania rozpoczęte przez zalogowane konta.'],
  en:['Users','Downloads','Payments','Account','Details','Date','Total','Account downloads','Previous','Next','Could not load data.','No activity.','Downloads started by signed-in accounts.'],
  de:['Nutzer','Downloads','Zahlungen','Konto','Details','Datum','Gesamt','Konto-Downloads','Zurück','Weiter','Daten konnten nicht geladen werden.','Keine Aktivitäten.','Von angemeldeten Konten gestartete Downloads.'],
  fr:['Utilisateurs','Téléchargements','Paiements','Compte','Détails','Date','Total','Téléchargements du compte','Précédent','Suivant','Chargement impossible.','Aucune activité.','Téléchargements lancés par les comptes connectés.'],
  es:['Usuarios','Descargas','Pagos','Cuenta','Detalles','Fecha','Total','Descargas de cuenta','Anterior','Siguiente','No se pudieron cargar los datos.','Sin actividad.','Descargas iniciadas por cuentas conectadas.'],
  it:['Utenti','Download','Pagamenti','Account','Dettagli','Data','Totale','Download account','Precedente','Successiva','Caricamento non riuscito.','Nessuna attività.','Download avviati da account connessi.'],
  ru:['Пользователи','Загрузки','Платежи','Аккаунт','Детали','Дата','Всего','Загрузки аккаунта','Назад','Далее','Не удалось загрузить данные.','Нет событий.','Загрузки вошедших пользователей.'],
};
export const staffTabLabels=(language:Language)=>copy[language].slice(0,3);
export default function StaffActivity({kind,language}:{kind:'downloads'|'payments';language:Language}) {
  const [rows,setRows]=useState<Row[]>([]);
  const [total,setTotal]=useState<number|null>(null);
  const [cursors,setCursors]=useState<Array<{time:string;id:string}|null>>([null]);
  const [page,setPage]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const t=copy[language];
  useEffect(()=>{
    let active=true;setLoading(true);setError(false);
    if(!supabase){setError(true);setLoading(false);return;}
    const cursor=cursors[page];
    void Promise.all([
      supabase.rpc('gamestats_staff_activity',{p_kind:kind,p_before:cursor?.time??null,p_cursor:cursor?.id??null,p_limit:50}),
      supabase.rpc('gamestats_staff_activity_count',{p_kind:kind}),
    ]).then(([list,count])=>{
      if(!active)return;
      if(list.error||count.error)setError(true);
      else {setRows((list.data??[]) as Row[]);setTotal(Number(count.data));}
      setLoading(false);
    }).catch(()=>{if(active){setError(true);setLoading(false);}});
    return ()=>{active=false;};
  },[kind,page,cursors]);
  const next=()=>{
    const last=rows.at(-1);if(!last)return;
    setCursors(old=>[...old.slice(0,page+1),{time:last.happened_at,id:last.event_id}]);setPage(page+1);
  };
  return <section className="staff-activity">
    <div className="activity-summary"><h2>{t[kind==='downloads'?1:2]}</h2><span>{t[6]} {total??'—'}</span></div>
    {kind==='downloads'&&<p className="staff-password-note">{t[12]}</p>}
    {error&&<p role="alert" className="staff-error">{t[10]}</p>}
    {loading?<p role="status">…</p>:!error&&<div className="activity-table">
      <div className="activity-row activity-head"><span>{t[3]}</span><span>{kind==='downloads'?t[7]:t[4]}</span><span>{t[5]}</span></div>
      {rows.map(r=><div className="activity-row" key={r.event_id}>
        <span><strong>{r.username||r.email}</strong><small>{r.email}</small></span>
        <span>{kind==='downloads'? `${r.account_downloads??0} · v${r.detail}` :
          `${r.amount!==null&&r.currency?new Intl.NumberFormat(language,{style:'currency',currency:r.currency.toUpperCase()}).format(r.amount/100):'—'} · ${r.detail}`}</span>
        <time dateTime={r.happened_at}>{new Date(r.happened_at).toLocaleString(language)}</time>
      </div>)}
      {!rows.length&&<p className="staff-empty">{t[11]}</p>}
      <div className="staff-pagination"><button className="outline-btn" disabled={page===0} onClick={()=>setPage(page-1)}>{t[8]}</button><span>{page+1}</span><button className="outline-btn" disabled={rows.length<50} onClick={next}>{t[9]}</button></div>
    </div>}
  </section>;
}
