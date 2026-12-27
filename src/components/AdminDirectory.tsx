'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ShieldAlert } from 'lucide-react';
import { supabase } from '../lib/supabase';
import RoleBadge, { roleLabel, type AccountRole } from './RoleBadge';
import type { Language } from '../lib/i18n';
import StaffActivity, { staffTabLabels } from './StaffActivity';

type Account = { user_id: string; email: string; username: string; role: AccountRole; created_at: string };
const roleOrder: AccountRole[] = ['head_admin', 'admin', 'player'];
const PAGE_SIZE = 50;
const pagingCopy: Record<Language, { previous: string; next: string; page: string }> = {
  en: { previous:'Previous', next:'Next', page:'Page' }, pl: { previous:'Poprzednia', next:'Następna', page:'Strona' },
  de: { previous:'Zurück', next:'Weiter', page:'Seite' }, fr: { previous:'Précédente', next:'Suivante', page:'Page' },
  es: { previous:'Anterior', next:'Siguiente', page:'Página' }, it: { previous:'Precedente', next:'Successiva', page:'Pagina' },
  ru: { previous:'Назад', next:'Далее', page:'Страница' },
};
const words: Record<Language, Record<string, string>> = {
  en: { back:'Back to panel', kicker:'ACCOUNT ACCESS', title:'Users and roles', explainer:'Admins, head admins and the owner can view this directory. Only the owner can change roles.', passwordNote:'Passwords are private credentials and are never shown. The directory lists usernames, email addresses and roles.', account:'Username', email:'Email', role:'Role', denied:'This account cannot open the staff directory.', unavailable:'Account services are not configured.', loadError:'Could not load the account directory.', changeError:'Role change was rejected. Check your owner access and try again.', empty:'No accounts found yet.', loading:'Loading accounts…' },
  pl: { back:'Wróć do panelu', kicker:'DOSTĘP DO KONTA', title:'Użytkownicy i role', explainer:'Administratorzy, główni administratorzy i właściciel mogą przeglądać tę listę. Role zmienia wyłącznie właściciel.', passwordNote:'Hasła są prywatnymi danymi logowania i nie są wyświetlane. Lista pokazuje nazwy użytkowników, adresy e-mail i role.', account:'Nazwa użytkownika', email:'E-mail', role:'Rola', denied:'To konto nie ma dostępu do listy użytkowników.', unavailable:'Usługi kont są niedostępne.', loadError:'Nie udało się wczytać listy kont.', changeError:'Baza odrzuciła zmianę roli. Sprawdź uprawnienia właściciela.', empty:'Brak kont.', loading:'Wczytywanie kont…' },
  de: { back:'Zurück zum Panel', kicker:'KONTOZUGRIFF', title:'Nutzer und Rollen', explainer:'Admins, Hauptadmins und Eigentümer können das Verzeichnis ansehen. Rollen ändern kann nur der Eigentümer.', passwordNote:'Passwörter bleiben private Zugangsdaten und werden nie angezeigt. Die Liste enthält Benutzernamen, E-Mail-Adressen und Rollen.', account:'Benutzername', email:'E-Mail', role:'Rolle', denied:'Dieses Konto hat keinen Zugriff auf das Verzeichnis.', unavailable:'Kontodienste sind nicht eingerichtet.', loadError:'Das Kontoverzeichnis konnte nicht geladen werden.', changeError:'Die Rollenänderung wurde abgelehnt.', empty:'Keine Konten gefunden.', loading:'Konten werden geladen…' },
  fr: { back:'Retour au panneau', kicker:'ACCÈS AU COMPTE', title:'Utilisateurs et rôles', explainer:'Les administrateurs, les administrateurs principaux et le propriétaire peuvent consulter cette liste. Seul le propriétaire peut modifier les rôles.', passwordNote:'Les mots de passe restent privés et ne sont jamais affichés. La liste présente les noms, adresses e-mail et rôles.', account:'Nom d’utilisateur', email:'E-mail', role:'Rôle', denied:'Ce compte ne peut pas ouvrir l’annuaire.', unavailable:'Les services de compte ne sont pas configurés.', loadError:'Impossible de charger la liste.', changeError:'La modification du rôle a été refusée.', empty:'Aucun compte trouvé.', loading:'Chargement des comptes…' },
  es: { back:'Volver al panel', kicker:'ACCESO A LA CUENTA', title:'Usuarios y roles', explainer:'Los administradores, administradores principales y el propietario pueden ver esta lista. Solo el propietario puede cambiar roles.', passwordNote:'Las contraseñas son privadas y nunca se muestran. La lista incluye nombres de usuario, correos y roles.', account:'Usuario', email:'Correo', role:'Rol', denied:'Esta cuenta no puede abrir el directorio.', unavailable:'Los servicios de cuenta no están configurados.', loadError:'No se pudo cargar el directorio.', changeError:'Se rechazó el cambio de rol.', empty:'No se encontraron cuentas.', loading:'Cargando cuentas…' },
  it: { back:'Torna al pannello', kicker:'ACCESSO ACCOUNT', title:'Utenti e ruoli', explainer:'Admin, admin principali e proprietario possono consultare l’elenco. Solo il proprietario può modificare i ruoli.', passwordNote:'Le password sono credenziali private e non vengono mai mostrate. L’elenco contiene nomi utente, e-mail e ruoli.', account:'Nome utente', email:'E-mail', role:'Ruolo', denied:'Questo account non può aprire l’elenco.', unavailable:'I servizi account non sono configurati.', loadError:'Impossibile caricare l’elenco.', changeError:'La modifica del ruolo è stata rifiutata.', empty:'Nessun account trovato.', loading:'Caricamento account…' },
  ru: { back:'Назад в панель', kicker:'ДОСТУП К АККАУНТУ', title:'Пользователи и роли', explainer:'Администраторы, главные администраторы и владелец могут просматривать список. Менять роли может только владелец.', passwordNote:'Пароли являются личными данными и никогда не отображаются. В списке указаны имена пользователей, почта и роли.', account:'Имя пользователя', email:'Почта', role:'Роль', denied:'У этого аккаунта нет доступа к списку.', unavailable:'Службы аккаунтов не настроены.', loadError:'Не удалось загрузить список аккаунтов.', changeError:'Изменение роли отклонено.', empty:'Аккаунты не найдены.', loading:'Загрузка аккаунтов…' },
};

export default function AdminDirectory({ onBack, language, role }: { onBack: () => void; language: Language; role:AccountRole }) {
  const [tab,setTab]=useState<'users'|'downloads'|'payments'>('users');
  const tabLabels=staffTabLabels(language);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const t=(key:string)=>words[language][key]??words.en[key]??key;
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!supabase) { if (active) { setError(t('unavailable')); setLoading(false); } return; }
      const { data: role, error: roleError } = await supabase.rpc('gamestats_my_role');
      if (roleError || !['admin', 'head_admin', 'owner'].includes(String(role))) {
        if (active) { setError(t('denied')); setLoading(false); }
        return;
      }
      const { data, error: listError } = await supabase.rpc('gamestats_admin_directory_page', { p_limit: PAGE_SIZE, p_offset: 0 });
      if (!active) return;
      if (listError) setError(t('loadError'));
      else {
        setAccounts((data ?? []) as Account[]);
        setHasNext((data ?? []).length === PAGE_SIZE);
        setCanManage(role === 'owner');
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);
  const loadPage = async (nextPage: number) => {
    if (!supabase || nextPage < 0) return;
    setLoadingPage(true); setError('');
    const { data, error: listError } = await supabase.rpc('gamestats_admin_directory_page', { p_limit: PAGE_SIZE, p_offset: nextPage * PAGE_SIZE });
    if (listError) setError(t('loadError'));
    else { setAccounts((data ?? []) as Account[]); setHasNext((data ?? []).length === PAGE_SIZE); setPage(nextPage); }
    setLoadingPage(false);
  };
  const changeRole = async (account: Account, nextRole: AccountRole) => {
    if (!supabase || account.role === 'owner' || !canManage) return;
    setBusy(account.user_id); setError('');
    const { error: updateError } = await supabase.rpc('gamestats_set_role', { target_user_id: account.user_id, next_role: nextRole });
    if (updateError) setError(t('changeError'));
    else await loadPage(page);
    setBusy('');
  };
  return <section className="staff-page">
    <button className="staff-back" onClick={onBack}><ArrowLeft size={16}/> {t('back')}</button>
    <div className="staff-heading"><h1>Admin</h1><ShieldAlert size={25}/></div>
    <nav className="staff-tabs" aria-label="Admin">
      {(['users','downloads','payments'] as const).map((id,i)=>(i===0||(i===1&&['head_admin','owner'].includes(role))||(i===2&&role==='owner'))&&
        <button key={id} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{tabLabels[i]}</button>)}
    </nav>
    {tab==='users'&&<>
    <p className="staff-explainer">{t('explainer')}</p><p className="staff-password-note">{t('passwordNote')}</p>
    {error && <p className="staff-error" role="alert">{error}</p>}
    {loading && <div className="staff-loading" role="status">{t('loading')}</div>}
    {!error && !loading && <div className="staff-list"><div className="staff-row staff-head"><span>{t('account')}</span><span>{t('email')}</span><span>{t('role')}</span></div>
      {accounts.map(account => <div className="staff-row" key={account.user_id}><span>{account.username || '—'}</span><span className="staff-email">{account.email}</span><span>{canManage && account.role !== 'owner' ? <select aria-label={`${t('role')} — ${account.email}`} disabled={busy === account.user_id} value={account.role} onChange={event => void changeRole(account, event.target.value as AccountRole)}>{account.role==='premium'&&<option value="premium" disabled>Premium</option>}{roleOrder.map(role => <option key={role} value={role}>{roleLabel(role,language)}</option>)}</select> : <RoleBadge role={account.role} language={language}/>}</span></div>)}
      {!accounts.length && <p className="staff-empty">{t('empty')}</p>}
      <div className="staff-pagination"><button className="staff-back" disabled={page === 0 || loadingPage} onClick={() => void loadPage(page - 1)}><ChevronLeft size={16}/> {pagingCopy[language].previous}</button><span>{pagingCopy[language].page} {page + 1}</span><button className="staff-back" disabled={!hasNext || loadingPage} onClick={() => void loadPage(page + 1)}>{pagingCopy[language].next} <ChevronRight size={16}/></button></div>
    </div>}
    </>}
    {tab==='downloads'&&<StaffActivity kind="downloads" language={language}/>}
    {tab==='payments'&&<StaffActivity kind="payments" language={language}/>}
  </section>;
}
