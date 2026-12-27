'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Language } from '../lib/i18n';

type Status = 'idle' | 'checking' | 'verified' | 'error';
export function useAccountConnection(userId?: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{id:string; status:Status}|null>(null);
  const retry = useCallback(()=>setAttempt(value=>value+1), []);
  useEffect(()=>{
    if (!userId || !supabase) return;
    const client=supabase;
    let active=true;
    setResult({id:userId,status:'checking'});
    const timeout=window.setTimeout(()=>{if(active){active=false;setResult({id:userId,status:'error'});}},12000);
    const verify=async()=>{
      try {
        const {data:auth,error:authError}=await client.auth.getUser();
        if(authError || auth.user?.id!==userId) throw new Error('Session verification failed');
        const {data:account,error}=await client.from('gamestats_accounts').select('user_id').eq('user_id',userId).maybeSingle();
        if(error || account?.user_id!==userId) throw new Error('Account verification failed');
        if(active) setResult({id:userId,status:'verified'});
      } catch {
        if(active) setResult({id:userId,status:'error'});
      } finally { window.clearTimeout(timeout); }
    };
    void verify();
    return ()=>{active=false;window.clearTimeout(timeout);};
  },[userId,attempt]);
  const status:Status=!userId?'idle':result?.id===userId?result.status:'checking';
  return {status,retry};
}

const labels:Record<Language,[string,string,string]> = {
  pl:['Połączenie konta potwierdzone','Sprawdzam połączenie konta','Nie udało się potwierdzić konta. Spróbuj ponownie'],
  en:['Account connection verified','Checking account connection','Could not verify the account. Retry'],
  de:['Kontoverbindung bestätigt','Kontoverbindung wird geprüft','Konto konnte nicht bestätigt werden. Erneut versuchen'],
  fr:['Connexion du compte vérifiée','Vérification du compte','Impossible de vérifier le compte. Réessayer'],
  es:['Conexión de cuenta verificada','Comprobando la cuenta','No se pudo verificar la cuenta. Reintentar'],
  it:['Connessione account verificata','Verifica dell’account','Impossibile verificare l’account. Riprova'],
  ru:['Подключение аккаунта подтверждено','Проверка аккаунта','Не удалось подтвердить аккаунт. Повторить'],
};
export function AccountConnection({language,status,retry}:{language:Language;status:Status;retry:()=>void}) {
  if(status==='idle'||status==='verified')return null;
  const t=labels[language];
  if(status==='error')return <button type="button" className="account-connection error" onClick={retry}><ShieldAlert size={16}/><span>{t[2]}</span></button>;
  return <span className={`account-connection ${status}`} role="status" title={t[1]}>
    <RefreshCw size={16} className="spin"/>
    <span className="account-connection-text">{t[1]}</span>
  </span>;
}
