'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crown, X } from 'lucide-react';
import type { Language } from '../lib/i18n';

type Plan = 'monthly' | 'month_pass' | 'lifetime';
type Currency = 'pln' | 'eur' | 'usd' | 'gbp' | 'chf' | 'cad' | 'aud';
const text: Record<Language, Record<string,string>> = {
  en:{title:'Activate Premium',intro:'More of your match history, with deeper breakdowns.',monthly:'Monthly',lifetime:'Lifetime',recommended:'Recommended',month:'/ month',once:'one-time payment',old:'Regular price',perk1:'Full match history and map filters',perk2:'Detailed round and weapon breakdowns',perk3:'Premade and solo comparison',monthlyTerms:'Renews monthly until you cancel. Manage or cancel in Stripe billing settings.',lifetimeTerms:'One-time payment. Premium access does not renew.',tax:'The final amount is shown securely in Stripe Checkout.',buyMonth:'Choose monthly Premium',buyLifetime:'Get lifetime Premium',close:'Close',busy:'Opening secure checkout…',active:'Premium is active on your account.',manage:'Manage billing',cancelled:'Checkout was closed. No payment was made.',problem:'Could not start checkout. Please try again.',staff:'Staff access includes Premium.'},
  pl:{title:'Aktywuj Premium',intro:'Więcej historii meczów i dokładniejsze analizy.',monthly:'Miesięcznie',lifetime:'Dożywotnio',recommended:'Polecany',month:'/ miesiąc',once:'płatność jednorazowa',old:'Cena regularna',perk1:'Pełna historia meczów i filtry map',perk2:'Szczegóły rund i skuteczności broni',perk3:'Porównanie gry solo i z ekipą',monthlyTerms:'Plan odnawia się co miesiąc do anulowania. Zarządzaj subskrypcją w ustawieniach płatności Stripe.',lifetimeTerms:'Płatność jednorazowa. Dostęp Premium nie odnawia się.',tax:'Końcową kwotę zobaczysz bezpiecznie w Stripe Checkout.',buyMonth:'Wybieram Premium miesięczne',buyLifetime:'Kupuję Premium dożywotnie',close:'Zamknij',busy:'Otwieram bezpieczną płatność…',active:'Premium jest aktywne na Twoim koncie.',manage:'Zarządzaj płatnościami',cancelled:'Płatność została zamknięta. Nic nie pobrano.',problem:'Nie udało się rozpocząć płatności. Spróbuj ponownie.',staff:'Dostęp personelu obejmuje Premium.'},
  de:{title:'Premium aktivieren',intro:'Mehr Matchverlauf und detailliertere Analysen.',monthly:'Monatlich',lifetime:'Dauerhaft',recommended:'Empfohlen',month:'/ Monat',once:'einmalige Zahlung',old:'Regulärer Preis',perk1:'Vollständiger Matchverlauf und Kartenfilter',perk2:'Runden- und Waffenanalysen',perk3:'Vergleich: Solo und Gruppe',monthlyTerms:'Verlängert sich monatlich, bis du kündigst. Verwaltung über die Stripe-Abrechnung.',lifetimeTerms:'Einmalige Zahlung. Der Premium-Zugang verlängert sich nicht.',tax:'Der endgültige Betrag wird sicher in Stripe Checkout angezeigt.',buyMonth:'Monatliches Premium wählen',buyLifetime:'Dauerhaftes Premium holen',close:'Schließen',busy:'Sicherer Checkout wird geöffnet…',active:'Premium ist für dein Konto aktiv.',manage:'Zahlungen verwalten',cancelled:'Checkout geschlossen. Es wurde nichts abgebucht.',problem:'Checkout konnte nicht gestartet werden.',staff:'Der Teamzugang enthält Premium.'},
  fr:{title:'Activer Premium',intro:'Plus d’historique et des analyses plus détaillées.',monthly:'Mensuel',lifetime:'À vie',recommended:'Recommandé',month:'/ mois',once:'paiement unique',old:'Prix normal',perk1:'Historique complet et filtres de carte',perk2:'Détails des manches et des armes',perk3:'Comparaison solo et équipe',monthlyTerms:'Renouvelé chaque mois jusqu’à résiliation. Gérez l’abonnement dans Stripe.',lifetimeTerms:'Paiement unique. L’accès Premium ne se renouvelle pas.',tax:'Le montant final est affiché dans Stripe Checkout.',buyMonth:'Choisir Premium mensuel',buyLifetime:'Obtenir Premium à vie',close:'Fermer',busy:'Ouverture du paiement sécurisé…',active:'Premium est actif sur votre compte.',manage:'Gérer les paiements',cancelled:'Paiement fermé. Aucun débit effectué.',problem:'Impossible de démarrer le paiement.',staff:'L’accès équipe inclut Premium.'},
  es:{title:'Activar Premium',intro:'Más historial de partidas y análisis detallados.',monthly:'Mensual',lifetime:'De por vida',recommended:'Recomendado',month:'/ mes',once:'pago único',old:'Precio normal',perk1:'Historial completo y filtros de mapa',perk2:'Detalles de rondas y armas',perk3:'Comparación en grupo y en solitario',monthlyTerms:'Se renueva cada mes hasta que lo canceles. Gestiona la suscripción en Stripe.',lifetimeTerms:'Pago único. Premium no se renueva.',tax:'Stripe Checkout muestra el importe final de forma segura.',buyMonth:'Elegir Premium mensual',buyLifetime:'Obtener Premium de por vida',close:'Cerrar',busy:'Abriendo pago seguro…',active:'Premium está activo en tu cuenta.',manage:'Gestionar pagos',cancelled:'Pago cerrado. No se realizó ningún cargo.',problem:'No se pudo iniciar el pago.',staff:'El acceso de staff incluye Premium.'},
  it:{title:'Attiva Premium',intro:'Più storico partite e analisi dettagliate.',monthly:'Mensile',lifetime:'A vita',recommended:'Consigliato',month:'/ mese',once:'pagamento unico',old:'Prezzo standard',perk1:'Cronologia completa e filtri mappa',perk2:'Dettagli di round e armi',perk3:'Confronto tra solo e gruppo',monthlyTerms:'Si rinnova ogni mese finché non annulli. Gestisci l’abbonamento su Stripe.',lifetimeTerms:'Pagamento unico. Premium non si rinnova.',tax:'L’importo finale è mostrato in sicurezza da Stripe Checkout.',buyMonth:'Scegli Premium mensile',buyLifetime:'Ottieni Premium a vita',close:'Chiudi',busy:'Apertura del pagamento sicuro…',active:'Premium è attivo sul tuo account.',manage:'Gestisci pagamenti',cancelled:'Pagamento chiuso. Nessun addebito effettuato.',problem:'Impossibile avviare il pagamento.',staff:'L’accesso staff include Premium.'},
  ru:{title:'Активировать Premium',intro:'Полная история матчей и подробный анализ.',monthly:'На месяц',lifetime:'Навсегда',recommended:'Рекомендуем',month:'/ месяц',once:'разовый платёж',old:'Обычная цена',perk1:'Полная история матчей и фильтры карт',perk2:'Разбор раундов и оружия',perk3:'Сравнение соло и игры в группе',monthlyTerms:'Продлевается каждый месяц, пока вы не отмените подписку в Stripe.',lifetimeTerms:'Разовый платёж. Подписка Premium не продлевается.',tax:'Итоговая сумма безопасно отображается в Stripe Checkout.',buyMonth:'Выбрать Premium на месяц',buyLifetime:'Купить Premium навсегда',close:'Закрыть',busy:'Открываем безопасную оплату…',active:'Premium активирован на вашем аккаунте.',manage:'Управление оплатой',cancelled:'Оплата закрыта. Списание не выполнено.',problem:'Не удалось запустить оплату.',staff:'Доступ сотрудника включает Premium.'},
};
const currencyFor=(language:Language):Currency=>language==='pl'?'pln':language==='en'?'usd':'eur';
const amounts:Record<Currency,{monthly:number;regular:number;lifetime:number}>={
  pln:{monthly:16.99,regular:23.99,lifetime:129.99},eur:{monthly:3.99,regular:5.99,lifetime:36.99},usd:{monthly:4.17,regular:5.99,lifetime:38.99},
  gbp:{monthly:3.49,regular:4.99,lifetime:32.99},chf:{monthly:3.79,regular:5.49,lifetime:34.99},cad:{monthly:5.79,regular:8.49,lifetime:54.99},aud:{monthly:6.49,regular:9.49,lifetime:59.99},
};
const locales:Record<Language,string>={en:'en-US',pl:'pl-PL',de:'de-DE',fr:'fr-FR',es:'es-ES',it:'it-IT',ru:'ru-RU'};
const billingLabels:Record<Language,[string,string,string,string]> = {
  pl:['Rozliczenie','Odnawiaj co miesiąc','Jeden miesiąc','Jednorazowa płatność bez odnowienia.'],
  en:['Billing','Renew monthly','One month','One payment, no automatic renewal.'],
  de:['Abrechnung','Monatlich verlängern','Ein Monat','Einmalzahlung ohne Verlängerung.'],
  fr:['Facturation','Renouveler chaque mois','Un mois','Paiement unique sans renouvellement.'],
  es:['Facturación','Renovar cada mes','Un mes','Pago único sin renovación automática.'],
  it:['Pagamento','Rinnovo mensile','Un mese','Pagamento unico senza rinnovo.'],
  ru:['Оплата','Продлевать ежемесячно','Один месяц','Разовая оплата без автопродления.'],
};

export default function PremiumModal({language,active=false,lifetime=false,hasSubscription=false,expiresAt=null,staff=false,busy=false,error='',onClose,onBuy,onManage}:{language:Language;active?:boolean;lifetime?:boolean;hasSubscription?:boolean;expiresAt?:string|null;staff?:boolean;busy?:boolean;error?:string;onClose:()=>void;onBuy:(plan:Plan,currency:Currency)=>void;onManage:()=>void}){
  const [currency,setCurrency]=useState<Currency>(()=>currencyFor(language));
  const [renew,setRenew]=useState(true);
  const [closing,setClosing]=useState(false);
  const panel=useRef<HTMLElement>(null);
  const closeRef=useRef(onClose);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>{closeRef.current=onClose;},[onClose]);
  const close=useCallback(()=>{
    if(timer.current) return;
    setClosing(true);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timer.current=setTimeout(()=>closeRef.current(),reduced?0:160);
  },[]);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    panel.current?.querySelector<HTMLButtonElement>('.premium-modal-close')?.focus();
    const keydown=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();close();return;}
      if(event.key!=='Tab'||!panel.current)return;
      const items=Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'));
      if(!items.length)return;
      if(event.shiftKey&&document.activeElement===items[0]){event.preventDefault();items[items.length-1].focus();}
      else if(!event.shiftKey&&document.activeElement===items[items.length-1]){event.preventDefault();items[0].focus();}
    };
    document.addEventListener('keydown',keydown);
    return ()=>{document.removeEventListener('keydown',keydown);document.body.style.overflow=overflow;if(timer.current)clearTimeout(timer.current);previous?.focus();};
  },[close]);
  useEffect(()=>setCurrency(currencyFor(language)),[language]);
  const t=(key:string)=>text[language][key]??text.en[key]??key;
  const format=(amount:number)=>new Intl.NumberFormat(locales[language],{style:'currency',currency:currency.toUpperCase()}).format(amount);
  if (typeof document === 'undefined') return null;
  return createPortal(<div className={`premium-modal-backdrop ${closing?'is-closing':''}`} onClick={close}><section ref={panel} className="premium-modal" role="dialog" aria-modal="true" aria-labelledby="premium-title" onClick={event=>event.stopPropagation()}>
    <button className="premium-modal-close" aria-label={t('close')} onClick={close}><X size={19}/></button>
    <div className="premium-modal-kicker"><Crown size={15}/> GAMESTATS.EU PREMIUM</div><h2 id="premium-title">{t('title')}</h2><p className="premium-modal-intro">{t('intro')}</p>
    {staff?<div className="premium-status-card"><strong>{t('staff')}</strong></div>:active?<div className="premium-status-card"><strong>{t('active')}</strong>{lifetime?<small>{t('lifetime')}</small>:expiresAt&&<small>{new Date(expiresAt).toLocaleDateString(locales[language])}</small>}{!lifetime&&hasSubscription&&<button className="outline-btn" disabled={busy} onClick={onManage}>{busy?t('busy'):t('manage')}</button>}</div>:<>
      <label className="premium-currency">{language==='pl'?'Waluta':language==='de'?'Währung':language==='fr'?'Devise':language==='es'?'Moneda':language==='it'?'Valuta':language==='ru'?'Валюта':'Currency'}<select value={currency} onChange={event=>setCurrency(event.target.value as Currency)}><option value="pln">PLN · zł</option><option value="eur">EUR · €</option><option value="usd">USD · $</option><option value="gbp">GBP · £</option><option value="chf">CHF · Fr.</option><option value="cad">CAD · C$</option><option value="aud">AUD · A$</option></select></label>
      <div className="premium-offers">
        <article className="premium-offer monthly"><div className="premium-offer-top"><h3>{t('monthly')}</h3><span>{t('recommended')}</span></div><div className="premium-price"><del>{format(amounts[currency].regular)}</del><strong>{format(amounts[currency].monthly)}</strong><small>{t('month')}</small></div><ul><li><Check size={14}/>{t('perk1')}</li><li><Check size={14}/>{t('perk2')}</li><li><Check size={14}/>{t('perk3')}</li></ul><label className="premium-billing-choice">{billingLabels[language][0]}<select value={renew?'renew':'once'} onChange={event=>setRenew(event.target.value==='renew')}><option value="renew">{billingLabels[language][1]}</option><option value="once">{billingLabels[language][2]}</option></select></label><p>{renew?t('monthlyTerms'):billingLabels[language][3]}</p><button className="primary-btn" disabled={busy} onClick={()=>onBuy(renew?'monthly':'month_pass',currency)}>{busy?t('busy'):t('buyMonth')}</button></article>
        <article className="premium-offer lifetime"><div className="premium-offer-top"><h3>{t('lifetime')}</h3></div><div className="premium-price"><strong>{format(amounts[currency].lifetime)}</strong><small>{t('once')}</small></div><ul><li><Check size={14}/>{t('perk1')}</li><li><Check size={14}/>{t('perk2')}</li><li><Check size={14}/>{t('perk3')}</li></ul><p>{t('lifetimeTerms')}</p><button className="primary-btn" disabled={busy} onClick={()=>onBuy('lifetime',currency)}>{busy?t('busy'):t('buyLifetime')}</button></article>
      </div>
      <p className="premium-checkout-note">{t('tax')}</p>
    </>}
    {error&&<p className="premium-checkout-error" role="alert">{t(error)}</p>}
  </section></div>, document.body);
}
