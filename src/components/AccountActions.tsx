'use client';
import { useState, type FormEvent } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { ArrowLeftRight, Plus, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Language } from '../lib/i18n';

type Saved = { id:string; email:string; refreshToken:string };
const key='gamestats-saved-accounts-v1';
function read():Saved[] {
  try { const data=JSON.parse(localStorage.getItem(key)??'[]'); return Array.isArray(data)?data.filter(x=>typeof x.id==='string'&&typeof x.email==='string'&&typeof x.refreshToken==='string').slice(0,5):[]; }
  catch { return []; }
}
function write(accounts:Saved[]) { try { localStorage.setItem(key,JSON.stringify(accounts.slice(0,5))); } catch {} }
export function forgetAccount(id:string) { write(read().filter(a=>a.id!==id)); }
export function clearSavedAccounts() { write([]); }
function remember(session:Session) {
  if(!session.user.email)return;
  write([{id:session.user.id,email:session.user.email,refreshToken:session.refresh_token},...read().filter(a=>a.id!==session.user.id)]);
}
function isolatedClient() {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!anon)throw new Error('Account services unavailable');
  return createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
const copy:Record<Language,string[]>={
  pl:['Przełącz konto','Dodaj konto','Wyloguj się','E-mail','Hasło','Zaloguj i dodaj','Wróć','Nie udało się zalogować. Spróbuj ponownie.','Brak innych zapisanych kont.','Konto aktywne'],
  en:['Switch account','Add account','Sign out','Email','Password','Sign in and add','Back','Could not sign in. Try again.','No other saved accounts.','Current account'],
  de:['Konto wechseln','Konto hinzufügen','Abmelden','E-Mail','Passwort','Anmelden und hinzufügen','Zurück','Anmeldung fehlgeschlagen.','Keine weiteren Konten.','Aktuelles Konto'],
  fr:['Changer de compte','Ajouter un compte','Déconnexion','E-mail','Mot de passe','Se connecter et ajouter','Retour','Connexion impossible.','Aucun autre compte.','Compte actif'],
  es:['Cambiar cuenta','Añadir cuenta','Cerrar sesión','Correo','Contraseña','Entrar y añadir','Volver','No se pudo iniciar sesión.','No hay otras cuentas.','Cuenta actual'],
  it:['Cambia account','Aggiungi account','Esci','E-mail','Password','Accedi e aggiungi','Indietro','Accesso non riuscito.','Nessun altro account.','Account attuale'],
  ru:['Сменить аккаунт','Добавить аккаунт','Выйти','Почта','Пароль','Войти и добавить','Назад','Не удалось войти.','Других аккаунтов нет.','Текущий аккаунт'],
};
export default function AccountActions({language,onLogout,onChanged}:{language:Language;onLogout:()=>void;onChanged:()=>void}) {
  const [mode,setMode]=useState<'switch'|'add'|null>(null);
  const [accounts,setAccounts]=useState<Saved[]>([]);
  const [current,setCurrent]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const t=copy[language];
  const open=async(next:'switch'|'add')=>{
    setError(false);setPassword('');setEmail('');
    const {data}=await supabase!.auth.getSession();
    if(data.session)remember(data.session);
    setCurrent(data.session?.user.id??'');setAccounts(read());setMode(next);
  };
  const switchTo=async(account:Saved)=>{
    if(!supabase||busy)return;
    setBusy(true);setError(false);
    try {
      const {data:old}=await supabase.auth.getSession(); if(old.session)remember(old.session);
      const {data,error}=await isolatedClient().auth.refreshSession({refresh_token:account.refreshToken});
      if(error||!data.session||data.session.user.id!==account.id){forgetAccount(account.id);setAccounts(read());throw new Error();}
      const result=await supabase.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
      if(result.error||!result.data.session)throw new Error();
      remember(result.data.session);onChanged();
    }catch{setError(true);}finally{setBusy(false);}
  };
  const add=async(e:FormEvent)=>{
    e.preventDefault(); if(!supabase||busy)return;
    setBusy(true);setError(false);
    try {
      const {data:old}=await supabase.auth.getSession(); if(old.session)remember(old.session);
      const isolated=isolatedClient();
      const {data,error}=await isolated.auth.signInWithPassword({email:email.trim(),password});
      if(error||!data.session)throw new Error();
      const result=await supabase.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
      if(result.error||!result.data.session)throw new Error();
      remember(result.data.session);setPassword('');onChanged();
    }catch{setError(true);}finally{setBusy(false);}
  };
  if(!supabase)return null;
  return <div className="account-actions">
    {!mode?<><button className="outline-btn" onClick={()=>void open('switch')}><ArrowLeftRight size={16}/>{t[0]}</button>
      <button className="outline-btn" onClick={()=>void open('add')}><Plus size={16}/>{t[1]}</button>
      <button className="outline-btn settings-logout" onClick={()=>{void supabase!.auth.getSession().then(({data})=>{if(data.session)forgetAccount(data.session.user.id);onLogout();});}}><LogOut size={16}/>{t[2]}</button></>:
      <><h4>{t[mode==='switch'?0:1]}</h4>
      {mode==='switch'?<div className="saved-accounts">{accounts.filter(a=>a.id!==current).length===0?<p>{t[8]}</p>:accounts.filter(a=>a.id!==current).map(a=><button key={a.id} className="outline-btn" disabled={busy} onClick={()=>void switchTo(a)}>{a.email}</button>)}
        <button className="outline-btn" onClick={()=>setMode('add')}>{t[1]}</button></div>:
        <form className="auth-form" onSubmit={add}><label>{t[3]}<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
          <label>{t[4]}<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
          <button className="primary-btn" disabled={busy}>{t[5]}</button></form>}
      {error&&<p role="alert">{t[7]}</p>}<button className="outline-btn" disabled={busy} onClick={()=>{setMode(null);setPassword('');setError(false);}}>{t[6]}</button></>}
  </div>;
}
