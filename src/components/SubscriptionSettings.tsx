'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Language } from '../lib/i18n';

type Subscription = { cancelAtPeriodEnd: boolean; expiresAt: string };
const cancelHelp:Record<Language,string> = {
  pl:'Anulowanie wyłączy kolejne obciążenie. Premium pozostanie aktywne do końca opłaconego okresu.',
  en:'Cancel to stop the next charge. Premium stays active until the end of the paid period.',
  de:'Die Kündigung stoppt die nächste Abbuchung. Premium bleibt bis zum Ende des bezahlten Zeitraums aktiv.',
  fr:'L’annulation arrête le prochain prélèvement. Premium reste actif jusqu’à la fin de la période payée.',
  es:'La cancelación detiene el próximo cobro. Premium seguirá activo hasta el final del período pagado.',
  it:'La cancellazione interrompe il prossimo addebito. Premium resta attivo fino alla fine del periodo pagato.',
  ru:'Отмена остановит следующее списание. Premium останется активным до конца оплаченного периода.',
};
const labels: Record<Language, string[]> = {
  pl: ['Anuluj subskrypcję','Czy na pewno chcesz anulować subskrypcję? Premium pozostanie aktywne do końca opłaconego okresu.','Tak, anuluj','Wróć','Odnowienie zostało wyłączone. Dostęp pozostaje aktywny do','Nie udało się anulować subskrypcji. Spróbuj ponownie.'],
  en: ['Cancel subscription','Cancel your subscription? Premium remains active until the end of the paid period.','Yes, cancel','Go back','Renewal is off. Access remains active until','Could not cancel the subscription. Please try again.'],
  de: ['Abonnement kündigen','Abonnement kündigen? Premium bleibt bis zum Ende des bezahlten Zeitraums aktiv.','Ja, kündigen','Zurück','Die Verlängerung ist deaktiviert. Zugriff bis','Kündigung fehlgeschlagen. Bitte erneut versuchen.'],
  fr: ['Annuler l’abonnement','Annuler l’abonnement ? Premium reste actif jusqu’à la fin de la période payée.','Oui, annuler','Retour','Le renouvellement est désactivé. Accès jusqu’au','Impossible d’annuler. Réessayez.'],
  es: ['Cancelar suscripción','¿Cancelar la suscripción? Premium seguirá activo hasta el final del período pagado.','Sí, cancelar','Volver','La renovación está desactivada. Acceso hasta','No se pudo cancelar. Inténtalo de nuevo.'],
  it: ['Annulla abbonamento','Annullare l’abbonamento? Premium resta attivo fino alla fine del periodo pagato.','Sì, annulla','Indietro','Rinnovo disattivato. Accesso fino al','Impossibile annullare. Riprova.'],
  ru: ['Отменить подписку','Отменить подписку? Premium останется активным до конца оплаченного периода.','Да, отменить','Назад','Продление отключено. Доступ до','Не удалось отменить подписку. Повторите попытку.'],
};

export default function SubscriptionSettings({ language }: { language: Language }) {
  const [subscription, setSubscription] = useState<Subscription|null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const t = labels[language];
  useEffect(() => {
    let active = true;
    if (supabase) void supabase.functions.invoke('premium-payments', { body: { action: 'billing-status' } })
      .then(({ data, error }) => { if (active && !error) setSubscription(data?.subscription ?? null); });
    return () => { active = false; };
  }, []);
  const cancel = async () => {
    if (!supabase || busy) return;
    setBusy(true); setError(false);
    try {
      const { data, error } = await supabase.functions.invoke('premium-payments', { body: { action: 'cancel-subscription' } });
      if (error || !data?.subscription?.cancelAtPeriodEnd) { setError(true); return; }
      setSubscription(data.subscription);
    } catch { setError(true); } finally { setBusy(false); }
  };
  if (!subscription) return null;
  return <div className="subscription-settings">
    {subscription.cancelAtPeriodEnd
      ? <p role="status">{t[4]} {new Date(subscription.expiresAt).toLocaleDateString(language)}.</p>
      : <><p>{cancelHelp[language]}</p><button className="outline-btn settings-logout" disabled={busy} onClick={cancel}>{t[0]}</button></>}
    {error&&<p role="alert">{t[5]}</p>}
  </div>;
}
