'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { LockKeyhole, LogIn, LoaderCircle, RefreshCw } from 'lucide-react';
import type { Language } from '../lib/i18n';
import type { AccountRole } from './RoleBadge';
import { supabase } from '../lib/supabase';
import { readDisplay } from '../lib/preferences';
import { calculateCs2Stats, type Cs2Match, type Cs2PlayerRound, type Cs2Queue } from '../lib/cs2-analytics';

type Period = 'today' | 'week' | 'fortnight' | 'connected';
type Mode = 'all' | 'premier' | 'competitive' | 'wingman' | 'unknown';
const copy: Record<Language, Record<string, string>> = {
  en: { search:'Steam profile or username', lookup:'Find profile', period:'Period', today:'Today', week:'Last 7 days', fortnight:'Last 14 days', connected:'Since connected', entry:'Entry fragger', bait:'Baiter', noFirst:'No opening duel participation', eco:'Eco-round win rate', full:'Full-buy win rate', adr:'Average damage per round', mode:'Queue', all:'All queues', premier:'Premier', competitive:'Competitive', wingman:'Wingman', unknown:'Other / unclassified', weapons:'Top 3 most bought weapons', dmg:'Average damage / round', map:'Map', allMaps:'All maps', pistol:'Pistol-round win rate', second:'Second-round conversion', weaponAnalysis:'Weapon efficiency', synergy:'Premade vs solo', locked:'Premium', premiumNeed:'Map filters, full match history and these breakdowns are part of Premium.', unavailable:'No parsed match data is available for this Steam profile yet.', source:'Round-by-round purchases and damage are shown only from parsed match data. Steam profile details alone do not provide these stats.', noData:'No match data yet', syncing:'Checking Steam matches and local CS2 demos…', waiting:'Waiting for Valve match history. Keep Steam running and close CS2 to sync recent matches.', replayDone:'Local replay files are synced. Checking recent Valve matches…', noSteam:'Steam is not detected on this PC.', mismatch:'The active Steam account does not match the linked account.', lastSync:'Last game-state update', gsiReady:'GSI config installed; waiting for a CS2 update.', syncSuccess:'Match statistics were synced from this PC.', localOnly:'Replays are parsed on this PC; only match statistics are sent.', cs2Open:'Recent Valve match check waits until CS2 is closed.', noValveMatches:'No new downloadable Valve matches were found.', steamCooldown:'Steam match history was checked recently. It will be checked again automatically.', steamNeeds:'Keep Steam open and signed in. Close CS2, then the app will retry automatically.', syncFailed:'The match could not be downloaded or parsed. The app will retry automatically.' },
  pl: { search:'Profil Steam lub nazwa użytkownika', lookup:'Znajdź profil', period:'Okres', today:'Dzisiaj', week:'Ostatnie 7 dni', fortnight:'Ostatnie 14 dni', connected:'Od połączenia konta', entry:'Entry fragger', bait:'Baiter', noFirst:'Brak udziału w pierwszym pojedynku', eco:'Wygrane rundy eco', full:'Wygrane rundy full buy', adr:'Średnie obrażenia na rundę', mode:'Tryb', premier:'Premier', competitive:'Turniejowy', wingman:'Skrzydłowy', weapons:'3 najczęściej kupowane bronie', dmg:'Śr. obrażenia / rundę', map:'Mapa', allMaps:'Wszystkie mapy', pistol:'Wygrane rundy pistoletowe', second:'Wygrane drugie rundy', weaponAnalysis:'Skuteczność broni', synergy:'Ekipa i solo', locked:'Premium', premiumNeed:'Filtry map, pełna historia i te analizy są dostępne w Premium.', unavailable:'Brak sparsowanych danych meczów dla tego profilu Steam.', source:'Szczegóły zakupów i obrażeń pokazujemy wyłącznie na podstawie sparsowanych meczów. Sam profil Steam ich nie zawiera.', noData:'Brak danych meczów', syncing:'Sprawdzam mecze Steam i lokalne dema CS2…', waiting:'Czekam na dane Valve. Aby synchronizować mecze, Steam musi działać, a CS2 być zamknięte.', replayDone:'Lokalne pliki powtórek zsynchronizowane. Sprawdzam ostatnie mecze Valve…', noSteam:'Nie wykryto Steam na tym komputerze.', mismatch:'Aktywne konto Steam nie zgadza się z połączonym kontem.', lastSync:'Ostatni sygnał gry', gsiReady:'Konfiguracja GSI zainstalowana; czekam na sygnał CS2.', syncSuccess:'Statystyki meczu zsynchronizowano z tego komputera.', localOnly:'Dema są analizowane na tym komputerze; wysyłane są tylko statystyki meczu.', cs2Open:'Sprawdzenie meczów Valve poczeka, aż CS2 zostanie zamknięte.', noValveMatches:'Nie znaleziono nowych dostępnych meczów Valve.', steamCooldown:'Dane Steam sprawdzono niedawno. Kolejna próba wykona się automatycznie.', steamNeeds:'Steam musi być uruchomiony i zalogowany. Zamknij CS2, a aplikacja ponowi próbę automatycznie.', syncFailed:'Nie udało się pobrać lub sparsować meczu. Aplikacja ponowi próbę automatycznie.' },
  de: { search:'Steam-Profil oder Benutzername', lookup:'Profil suchen', period:'Zeitraum', last_match:'Letztes Match', day:'Letzte 24 Stunden', week:'Letzte 7 Tage', all:'Alle verfügbaren', entry:'Entry Fragger', bait:'Baiter', noFirst:'Keine Beteiligung am ersten Duell', eco:'Eco-Runden-Siegquote', full:'Full-Buy-Siegquote', adr:'Durchschnittsschaden pro Runde', mode:'Modus', premier:'Premier', competitive:'Wettkampf', wingman:'Wingman', weapons:'Meistgenutzte Waffen', dmg:'Ø Schaden / Runde', map:'Karte', allMaps:'Alle Karten', pistol:'Pistol-Runden', second:'Zweite Runde nach Pistolenrundensieg', weaponAnalysis:'Waffeneffizienz', synergy:'Gruppe und Solo', locked:'Premium', premiumNeed:'Kartenfilter, vollständiger Verlauf und diese Analysen erfordern Premium.', unavailable:'CS2-Spieldaten sind noch nicht verbunden. Wir zeigen keine Schätzungen als deine Ergebnisse.', source:'Ein Steam-Name findet ein Profil, aber Rundendaten erfordern analysierte Demos und eine autorisierte Datenquelle.', noData:'—' },
  fr: { search:'Profil Steam ou nom', lookup:'Trouver le profil', period:'Période', last_match:'Dernier match', day:'Dernières 24 heures', week:'7 derniers jours', all:'Tout disponible', entry:'Entry fragger', bait:'Baiter', noFirst:'Aucune participation au premier duel', eco:'Victoires en éco', full:'Victoires en full buy', adr:'Dégâts moyens par manche', mode:'Mode', premier:'Premier', competitive:'Compétitif', wingman:'Wingman', weapons:'Armes les plus utilisées', dmg:'Dégâts moyens / manche', map:'Carte', allMaps:'Toutes les cartes', pistol:'Manches au pistolet', second:'Deuxième manche après une victoire au pistolet', weaponAnalysis:'Efficacité des armes', synergy:'Équipe et solo', locked:'Premium', premiumNeed:'Les filtres de carte, l’historique complet et ces analyses nécessitent Premium.', unavailable:'Les données CS2 ne sont pas encore connectées. Aucun résultat estimé ne sera présenté comme le vôtre.', source:'Un nom Steam identifie un profil, mais les détails par manche nécessitent des démos analysées et une source autorisée.', noData:'—' },
  es: { search:'Perfil Steam o nombre de usuario', lookup:'Buscar perfil', period:'Periodo', last_match:'Última partida', day:'Últimas 24 horas', week:'Últimos 7 días', all:'Todo disponible', entry:'Entry fragger', bait:'Baiter', noFirst:'Sin participación en el primer duelo', eco:'Victorias en eco', full:'Victorias en full buy', adr:'Daño medio por ronda', mode:'Modo', premier:'Premier', competitive:'Competitivo', wingman:'Wingman', weapons:'Armas más usadas', dmg:'Daño medio / ronda', map:'Mapa', allMaps:'Todos los mapas', pistol:'Rondas de pistola', second:'Segunda ronda tras ganar la de pistola', weaponAnalysis:'Eficacia de armas', synergy:'Grupo y solo', locked:'Premium', premiumNeed:'Los filtros de mapa, el historial completo y estos análisis requieren Premium.', unavailable:'Los datos de partidas CS2 todavía no están conectados. No mostraremos estimaciones como resultados tuyos.', source:'Un nombre de Steam identifica un perfil, pero los datos por ronda requieren demos analizadas y una fuente autorizada.', noData:'—' },
  it: { search:'Profilo Steam o nome utente', lookup:'Trova profilo', period:'Periodo', last_match:'Ultima partita', day:'Ultime 24 ore', week:'Ultimi 7 giorni', all:'Tutti i dati disponibili', entry:'Entry fragger', bait:'Baiter', noFirst:'Nessun coinvolgimento nel primo duello', eco:'Vittorie nei round eco', full:'Vittorie nei round full buy', adr:'Danni medi per round', mode:'Modalità', premier:'Premier', competitive:'Competitiva', wingman:'Wingman', weapons:'Armi più usate', dmg:'Danni medi / round', map:'Mappa', allMaps:'Tutte le mappe', pistol:'Round con pistole', second:'Secondo round dopo la vittoria con pistole', weaponAnalysis:'Efficacia delle armi', synergy:'Gruppo e solo', locked:'Premium', premiumNeed:'Filtri mappa, cronologia completa e queste analisi richiedono Premium.', unavailable:'I dati delle partite CS2 non sono ancora collegati. Non mostriamo stime come risultati personali.', source:'Un nome Steam identifica un profilo, ma i dati per round richiedono demo analizzate e una fonte autorizzata.', noData:'—' },
  ru: { search:'Профиль Steam или имя', lookup:'Найти профиль', period:'Период', last_match:'Последний матч', day:'Последние 24 часа', week:'Последние 7 дней', all:'Все доступные', entry:'Энтри-фраггер', bait:'Бейтер', noFirst:'Нет участия в первом дуэле', eco:'Победы в эко-раундах', full:'Победы в full buy', adr:'Средний урон за раунд', mode:'Режим', premier:'Премьер', competitive:'Соревновательный', wingman:'Напарники', weapons:'Часто используемое оружие', dmg:'Средний урон / раунд', map:'Карта', allMaps:'Все карты', pistol:'Пистолетные раунды', second:'Второй раунд после победы с пистолетами', weaponAnalysis:'Эффективность оружия', synergy:'Пати и соло', locked:'Premium', premiumNeed:'Фильтр карт, полная история и эти отчёты доступны в Premium.', unavailable:'Данные матчей CS2 пока не подключены. Мы не выдаём оценки за ваши результаты.', source:'Имя Steam находит профиль, но данные по раундам требуют разбора демок и разрешённого источника.', noData:'—' },
};
const steamReturnMessages: Record<string, { pl: string; en: string }> = {
  invalid_state: { pl: 'Sesja logowania Steam wygasła. Uruchom łączenie ponownie z aplikacji.', en: 'The Steam sign-in session expired. Start linking again from the app.' },
  steam_response_invalid: { pl: 'Steam zwrócił nieprawidłową odpowiedź logowania.', en: 'Steam returned an invalid sign-in response.' },
  steam_signature_invalid: { pl: 'Nie udało się potwierdzić odpowiedzi logowania przez Steam.', en: 'Steam could not verify its sign-in response.' },
  invalid_return_origin: { pl: 'Adres powrotu z logowania Steam nie został zaakceptowany.', en: 'The Steam sign-in return address was not accepted.' },
  return_url_invalid: { pl: 'Steam zwrócił nieprawidłowy adres logowania.', en: 'Steam returned an invalid sign-in address.' },
  return_url_mismatch: { pl: 'Adres powrotu z Steam nie pasował do gamestat.eu.', en: 'Steam returned to an address that did not match gamestat.eu.' },
  return_state_mismatch: { pl: 'Sesja logowania wygasła lub nie pasuje. Spróbuj ponownie.', en: 'The sign-in session expired or did not match. Please try again.' },
  state_not_found: { pl: 'Sesja logowania wygasła lub została już użyta. Spróbuj ponownie.', en: 'The sign-in session expired or was already used. Please try again.' },
  steam_already_linked: { pl: 'To konto Steam jest już połączone z innym kontem GameStats.', en: 'This Steam account is already linked to another GameStats account.' },
  profile_save: { pl: 'Steam potwierdził logowanie, ale zapis połączenia nie powiódł się.', en: 'Steam confirmed the sign-in, but GameStats could not save the account link.' },
  server_error: { pl: 'Błąd serwera podczas powrotu ze Steam. Spróbuj ponownie za chwilę.', en: 'The server had a problem completing the Steam link. Please try again shortly.' },
};
function steamReturnMessage(language: Language, reason?: string) {
  const entry = steamReturnMessages[reason ?? ''] ?? steamReturnMessages.server_error;
  return language === 'pl' ? entry.pl : entry.en;
}
const metricCopy: Partial<Record<Language, Record<string, string>>> = {
  en: { kast: 'KAST', hs: 'Headshot rate', trades: 'Trade kills', sides: 'CT / T win rate', force: 'Force-buy rate', kills: 'kills', tradeHint: 'Eliminations avenging a teammate', kastHint: 'Rounds with a kill, assist, survival or trade' },
  pl: { kast: 'KAST', hs: 'Strzały w głowę', trades: 'Trade kille', sides: 'Wygrane CT / T', force: 'Force buy', kills: 'zabójstw', tradeHint: 'Zabójstwa po eliminacji członka drużyny', kastHint: 'Rundy z killem, asystą, przeżyciem lub wymianą' },
};
const syncCopy: Record<'pl' | 'en', Record<string, string>> = {
  pl: {
    checkNow: 'Sprawdź teraz', checkingNow: 'Sprawdzam…', steamNotRunning: 'Uruchom Steam i zaloguj się na konto połączone z GameStats.',
    historyTimeout: 'Steam nie odpowiedział na czas. Upewnij się, że Steam działa, CS2 jest zamknięte, i spróbuj ponownie.',
    historyUnavailable: 'Nie udało się odczytać historii Steam. Uruchom ponownie Steam, zamknij CS2 i sprawdź ponownie.',
    historyInvalid: 'Steam zwrócił nieprawidłową historię. Uruchom ponownie Steam i spróbuj jeszcze raz.',
    helperMissing: 'Brakuje składnika do odczytu meczów Steam. Zainstaluj najnowszą wersję aplikacji.',
    downloadFailed: 'Nie udało się pobrać dema. Sprawdzam kolejne mecze, a potem ponowię próbę.', demo_failed: 'Nie udało się pobrać ani odczytać dema. Sprawdzam kolejne mecze.',
    demo_expired: 'Demo meczu wygasło na serwerze Steam. Aplikacja próbuje pobrać inne dostępne mecze.',
    demo_http_error: 'Serwer Steam odrzucił pobranie dema. Aplikacja sprawdza następne mecze.',
    demo_timeout: 'Pobieranie dema ze Steam trwało za długo. Sprawdź połączenie i spróbuj ponownie.',
    demo_network_error: 'Nie udało się połączyć z serwerem dema Steam. Sprawdź internet i spróbuj ponownie.',
    demo_redirect_failed: 'Steam przekierował pobieranie dema w nieobsługiwane miejsce.',
    demo_empty: 'Serwer Steam zwrócił puste demo. Aplikacja sprawdza następne mecze.',
    demo_too_large: 'Demo przekracza bezpieczny limit rozmiaru i zostało pominięte.',
    demo_decompress_failed: 'Pobrane demo jest uszkodzone albo ma nieprawidłowy format. Sprawdzam kolejne mecze.',
    parser_missing: 'Brakuje analizatora dem. Zainstaluj najnowszą wersję aplikacji.',
    parser_timeout: 'Analiza dema trwała za długo. Spróbuj ponownie, gdy CS2 będzie zamknięte.',
    parser_failed: 'Nie udało się przeanalizować dema. Aplikacja sprawdza następne mecze.',
    parser_invalid: 'Demo nie zawiera danych, które da się zapisać. Aplikacja sprawdza następne mecze.',
    demo_url_invalid: 'Steam zwrócił nieprawidłowy adres dema.',
    demos_unavailable: 'Dema z dostępnych meczów zostały już sprawdzone. Steam może udostępnić je później.',
    noHistory: 'Steam nie zwrócił historii meczów. Zaloguj się do Steam i uruchom CS2 przynajmniej raz.',
    noRecentMatches: 'Steam nie zwrócił meczu z ostatnich 14 dni. Dostępna historia zależy od Steam.',
    noReplays: 'Steam zwrócił mecze, ale nie udostępnił plików dem do pobrania.',
    alreadySynced: 'Dostępne mecze zostały już zsynchronizowane.',
  },
  en: {
    checkNow: 'Check now', checkingNow: 'Checking…', steamNotRunning: 'Open Steam and sign in to the account linked to GameStats.',
    historyTimeout: 'Steam did not respond in time. Keep Steam running, close CS2, and try again.',
    historyUnavailable: 'Could not read Steam match history. Restart Steam, close CS2, and try again.',
    historyInvalid: 'Steam returned invalid match history. Restart Steam and try again.',
    helperMissing: 'The Steam match reader is missing. Install the latest app version.',
    downloadFailed: 'The demo could not be downloaded. The app will try other matches and retry later.', demo_failed: 'The demo could not be downloaded or read. Checking other matches.',
    demo_expired: 'This demo has expired on Steam. The app is trying other available matches.',
    demo_http_error: 'Steam rejected the demo download. The app is checking other matches.',
    demo_timeout: 'The Steam demo download took too long. Check your connection and try again.',
    demo_network_error: 'Could not reach the Steam demo server. Check your connection and try again.',
    demo_redirect_failed: 'Steam redirected the demo download to an unsupported address.',
    demo_empty: 'Steam returned an empty demo. The app is checking other matches.',
    demo_too_large: 'This demo exceeds the safe size limit and was skipped.',
    demo_decompress_failed: 'The downloaded demo is damaged or has an invalid format. Checking other matches.',
    parser_missing: 'The demo parser is missing. Install the latest app version.',
    parser_timeout: 'Demo analysis took too long. Try again while CS2 is closed.',
    parser_failed: 'The demo could not be analyzed. The app is checking other matches.',
    parser_invalid: 'The demo does not contain data that can be saved. Checking other matches.',
    demo_url_invalid: 'Steam returned an invalid demo address.',
    demos_unavailable: 'Available demos have been checked. Steam may make them available later.',
    noHistory: 'Steam returned no match history. Sign in to Steam and launch CS2 at least once.',
    noRecentMatches: 'Steam returned no match from the last 14 days. Available history depends on Steam.',
    noReplays: 'Steam returned matches but did not provide downloadable demo files.',
    alreadySynced: 'All available matches have already been synced.',
  },
};
export default function Cs2StatsPanel({ language, role }: { language: Language; role: AccountRole }) {
  const isDesktop = typeof window !== 'undefined' && Boolean(window.gameStatsDesktop);
  const [steamProfile, setSteamProfile] = useState<{ steamid64: string; persona_name: string; avatar_url: string | null; connected_at?: string } | null>(null);
  const [steamBusy, setSteamBusy] = useState(false);
  const [steamMessage, setSteamMessage] = useState('');
  const [period, setPeriod] = useState<Period>('today');
  const [mode, setMode] = useState<Mode>('all');
  const [hideSteamId,setHideSteamId]=useState(false);
  const [map, setMap] = useState('all');
  const [matches, setMatches] = useState<Cs2Match[]>([]);
  const [dataBusy, setDataBusy] = useState(false);
  const [historyCount, setHistoryCount] = useState(10);
  const [historyStep,setHistoryStep]=useState(10);
  const [showSyncDetails,setShowSyncDetails]=useState(true);
  const [desktopStatus, setDesktopStatus] = useState<Awaited<ReturnType<NonNullable<Window['gameStatsDesktop']>['getLocalStatus']>> | null>(null);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const syncRunning = useRef(false);
  const forceValveSync = useRef(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const premium = role === 'premium' || role === 'admin' || role === 'head_admin' || role === 'owner';
  const t = (key: string) => copy[language][key] ?? copy.en[key] ?? metricCopy[language]?.[key] ?? metricCopy.en?.[key] ?? (language === 'pl' ? syncCopy.pl[key] : syncCopy.en[key]) ?? syncCopy.en[key] ?? key;
  const ratioText = '—';
  useEffect(()=>{
    const prefs=readDisplay();setPeriod(prefs.defaultPeriod);setMode(prefs.defaultQueue);setHideSteamId(prefs.hideSteamId);
    setHistoryCount(prefs.historyPageSize);setHistoryStep(prefs.historyPageSize);setShowSyncDetails(prefs.showSyncDetails);
    const update=()=>{const p=readDisplay();setHideSteamId(p.hideSteamId);setHistoryCount(p.historyPageSize);setHistoryStep(p.historyPageSize);setShowSyncDetails(p.showSyncDetails);};
    window.addEventListener('gamestats-display-changed',update);
    return ()=>window.removeEventListener('gamestats-display-changed',update);
  },[]);
  useEffect(() => {
    let active = true;
    const status = new URLSearchParams(window.location.search).get('steam');
    if (isDesktop && status === 'connected') {
      setSteamMessage(language === 'pl' ? 'Konto Steam zostało połączone.' : 'Steam account linked.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (isDesktop && status === 'error') {
      const reason = new URLSearchParams(window.location.search).get('steam_reason');
      const messages: Record<string, string> = language === 'pl' ? {
        invalid_state: 'Sesja logowania Steam wygasła lub jest nieprawidłowa. Rozpocznij logowanie ponownie.',
        steam_response_invalid: 'Odpowiedź Steam miała nieprawidłowy format. Rozpocznij logowanie ponownie.',
        invalid_return_origin: 'Nieprawidłowy adres powrotu z logowania Steam.',
        return_url_invalid: 'Steam zwrócił nieprawidłowy adres logowania.',
        return_url_mismatch: 'Adres powrotu z Steam nie pasował do gamestat.eu.',
        return_state_mismatch: 'Sesja logowania Steam wygasła lub nie pasuje. Spróbuj ponownie.',
        steam_signature_invalid: 'Steam nie potwierdził odpowiedzi logowania. Spróbuj ponownie.',
        state_not_found: 'Sesja logowania wygasła. Kliknij ponownie Sign in with Steam.',
        steam_already_linked: 'To konto Steam jest już połączone z innym kontem GameStats.',
        profile_save: 'Steam potwierdził logowanie, ale zapis konta się nie powiódł.',
        server_error: 'Wystąpił błąd serwera przy powrocie ze Steam. Spróbuj ponownie.',
      } : {
        invalid_state: 'The Steam sign-in state expired or is invalid. Start again.',
        steam_response_invalid: 'Steam returned an invalid sign-in response. Start again.',
        invalid_return_origin: 'The Steam return address is invalid.',
        return_url_invalid: 'Steam returned an invalid callback address.',
        return_url_mismatch: 'The Steam return address did not match gamestat.eu.',
        return_state_mismatch: 'The Steam sign-in state expired or did not match. Please try again.',
        steam_signature_invalid: 'Steam could not verify the sign-in response. Please try again.',
        state_not_found: 'The sign-in session expired. Click Sign in with Steam again.',
        steam_already_linked: 'This Steam account is already linked to another GameStats account.',
        profile_save: 'Steam confirmed the sign-in, but the account link could not be saved.',
        server_error: 'The server had a problem returning from Steam. Please try again.',
      };
      setSteamMessage((reason && messages[reason]) || (language === 'pl' ? 'Nie udało się połączyć konta Steam. Spróbuj ponownie.' : 'Steam could not be linked. Please try again.'));
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (isDesktop && supabase) void supabase.from('gamestats_steam_profiles').select('steamid64,persona_name,avatar_url,connected_at').maybeSingle().then(({ data }) => {
      if (active && data) setSteamProfile(data);
    });
    return () => { active = false; };
  }, [isDesktop, language]);
  useEffect(() => {
    const bridge = window.gameStatsDesktop;
    if (!bridge?.onSteamAuthResult) return;
    return bridge.onSteamAuthResult(result => {
      setSteamBusy(false);
      if (result.status === 'error') {
        setSteamMessage(steamReturnMessage(language, result.reason));
        return;
      }
      setSteamMessage(language === 'pl' ? 'Steam potwierdził połączenie. Wczytuję konto…' : 'Steam confirmed the link. Loading your account…');
      if (!supabase) return;
      void supabase.from('gamestats_steam_profiles').select('steamid64,persona_name,avatar_url,connected_at').abortSignal(AbortSignal.timeout(10_000)).maybeSingle().then(({ data, error }) => {
        if (data) {
          setSteamProfile(data);
          setSteamMessage(language === 'pl' ? 'Konto Steam zostało połączone.' : 'Steam account linked.');
        } else if (error) {
          setSteamMessage(language === 'pl' ? 'Steam potwierdził logowanie, ale aplikacja nie może odczytać profilu. Odśwież panel i spróbuj ponownie.' : 'Steam confirmed the sign-in, but the app could not read the profile. Refresh the panel and try again.');
        } else {
          setSteamMessage(language === 'pl' ? 'Steam wrócił do aplikacji bez zapisanego profilu. Spróbuj połączyć konto ponownie.' : 'Steam returned to the app without a saved profile. Please try linking again.');
        }
      }, () => {
        setSteamMessage(language === 'pl' ? 'Steam potwierdził logowanie, ale odczyt profilu przekroczył limit czasu. Odśwież panel.' : 'Steam confirmed the sign-in, but loading the profile timed out. Refresh the panel.');
      });
    });
  }, [language]);
  useEffect(() => {
    const client = supabase;
    if (!steamBusy || steamProfile || !client || !window.gameStatsDesktop) return;
    let active = true;
    let checking = false;
    let sawReadError = false;
    const startedAt = Date.now();
    const check = async () => {
      if (checking || !active) return;
      checking = true;
      try {
        const { data, error } = await client.from('gamestats_steam_profiles').select('steamid64,persona_name,avatar_url,connected_at').abortSignal(AbortSignal.timeout(8_000)).maybeSingle();
        if (!active) return;
        if (error) sawReadError = true;
        if (data) {
          setSteamProfile(data);
          setSteamMessage(language === 'pl' ? 'Steam połączony. Statystyki będą widoczne po synchronizacji danych z gry.' : 'Steam linked. Match stats will appear after game data syncs.');
          setSteamBusy(false);
          window.clearInterval(timer);
          return;
        }
        if (Date.now() - startedAt >= 120_000 && active) {
          setSteamBusy(false);
          setSteamMessage(sawReadError
            ? (language === 'pl' ? 'Steam mógł zakończyć logowanie, ale aplikacja nie może odczytać połączenia. Zaloguj się ponownie w GameStats i spróbuj jeszcze raz.' : 'Steam may have completed sign-in, but the app cannot read the link. Sign in to GameStats again and retry.')
            : (language === 'pl' ? 'Nie dotarło potwierdzenie Steam. Wróć do okna logowania i sprawdź, czy zakończyło się poprawnie, potem spróbuj ponownie.' : 'Steam has not confirmed the link. Check that sign-in completed, then try again.'));
          window.clearInterval(timer);
        }
      } catch {
        sawReadError = true;
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(() => { void check(); }, 2000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    void check();
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [steamBusy, steamProfile, language]);
  useEffect(() => {
    let active = true;
    const client = supabase;
    if (!isDesktop || !client || !steamProfile) { setMatches([]); return; }
    const fetchMatchData = async () => {
      setDataBusy(true);
      try {
        const allRows: Array<Record<string, unknown>> = [];
        const cutoff = period === 'today' ? new Date(new Date().toDateString()).toISOString()
          : period === 'week' ? new Date(Date.now() - 7 * 86400_000).toISOString()
          : period === 'fortnight' ? new Date(Date.now() - 14 * 86400_000).toISOString()
          : period === 'connected' && steamProfile.connected_at ? steamProfile.connected_at : null;
        for (let from = 0; active; from += 1000) {
          let query = client.from('gamestats_cs2_matches').select('id,external_match_id,was_premade,queue,map,ended_at').eq('steamid64', steamProfile.steamid64).order('ended_at', { ascending: false }).range(from, from + 999).abortSignal(AbortSignal.timeout(15_000));
          if (cutoff) query = query.gte('ended_at', cutoff);
          const { data, error } = await query;
          if (error || !data) break;
          allRows.push(...data as Array<Record<string, unknown>>);
          if (data.length < 1000) break;
        }
        const eligible = allRows.filter(row => (mode === 'all' || row.queue === mode) && (map === 'all' || String(row.map).toLowerCase() === map.toLowerCase()));
        const mappedMatches: Cs2Match[] = [];
        for (let index = 0; active && index < eligible.length; index += 25) {
          const page = eligible.slice(index, index + 25);
          const { data: roundRows, error } = await client.from('gamestats_cs2_rounds').select('match_id,round_number,won,damage,kills,first_kill,first_death,side,headshot_kills,assists,survived,traded,trade_kills,purchase_spend,has_only_pistols,weapon_values,equipment_bought,grenade_count,weapon_stats,teammate_steamids').in('match_id', page.map(row => String(row.id))).order('round_number').abortSignal(AbortSignal.timeout(15_000));
          if (error || !roundRows) continue;
          const roundsByMatch = new Map<string, typeof roundRows>();
          for (const row of roundRows) {
            const key = String(row.match_id);
            const group = roundsByMatch.get(key) ?? [];
            group.push(row);
            roundsByMatch.set(key, group);
          }
          for (const match of page) {
            const mine = roundsByMatch.get(String(match.id)) ?? [];
            const players: Cs2PlayerRound[] = mine.map(row => {
            const weapons = (row.weapon_stats && typeof row.weapon_stats === 'object' ? row.weapon_stats : {}) as Record<string, { purchased?: boolean; kills?: number; damage?: number }>;
            return { steamId: steamProfile.steamid64, teamId: '', side: row.side === 'CT' || row.side === 'T' ? row.side : null, wonRound: Boolean(row.won), damage: Number(row.damage ?? 0), kills: Number(row.kills ?? 0), headshotKills: Number(row.headshot_kills ?? 0), assists: Number(row.assists ?? 0), survived: typeof row.survived === 'boolean' ? row.survived : null, traded: typeof row.traded === 'boolean' ? row.traded : null, tradeKills: Number(row.trade_kills ?? 0), firstKill: Boolean(row.first_kill), firstDeath: Boolean(row.first_death), purchaseSpend: row.purchase_spend === null ? null : Number(row.purchase_spend), weaponValues: Array.isArray(row.weapon_values) ? row.weapon_values.map(Number) : [], hasOnlyPistols: row.has_only_pistols === null ? null : Boolean(row.has_only_pistols), boughtEquipment: row.equipment_bought === null ? null : Boolean(row.equipment_bought), grenadeCount: row.grenade_count === null ? null : Number(row.grenade_count), weaponDamage: Object.fromEntries(Object.entries(weapons).map(([name, value]) => [name, Number(value.damage ?? 0)])), weaponKills: Object.fromEntries(Object.entries(weapons).map(([name, value]) => [name, Number(value.kills ?? 0)])), weaponPurchased: Object.fromEntries(Object.entries(weapons).map(([name, value]) => [name, Boolean(value.purchased)])), teammates: Array.isArray(row.teammate_steamids) ? row.teammate_steamids : [] };
          });
            mappedMatches.push({ id: String(match.external_match_id), playedAt: String(match.ended_at), queue: match.queue as Cs2Queue, map: String(match.map), wasPremade: typeof match.was_premade === 'boolean' ? match.was_premade : undefined, rounds: mine.map((row, i) => ({ number: Number(row.round_number), players: [players[i]] })) });
          }
        }
        if (active) setMatches(mappedMatches);
      } catch {
        if (active) setMatches([]);
      } finally {
        if (active) setDataBusy(false);
      }
    };
    void fetchMatchData();
    return () => { active = false; };
  }, [isDesktop, steamProfile, period, mode, map, refreshVersion]);
  const connectSteam = async () => {
    if (!supabase || steamBusy) return;
    setSteamBusy(true);
    setSteamMessage('');
    try {
    const { data, error } = await supabase.functions.invoke('steam-auth', { body: { action: 'start' } });
    if (error || !data?.url) {
      setSteamBusy(false);
      let serverMessage = typeof data?.error === 'string' ? data.error : '';
      const context = error && 'context' in error ? error.context : null;
      if (!serverMessage && context instanceof Response) {
        try {
          const responseBody = await context.clone().json() as { error?: unknown };
          if (typeof responseBody.error === 'string') serverMessage = responseBody.error;
        } catch { /* leave the readable fallback below */ }
      }
      if (!serverMessage && error instanceof Error) serverMessage = error.message;
      setSteamMessage(serverMessage || (language === 'pl' ? 'Nie udało się rozpocząć logowania Steam. Spróbuj ponownie.' : 'Could not start Steam sign-in. Please try again.'));
      return;
    }
    const url = new URL(data.url);
    if (url.origin !== 'https://steamcommunity.com' || url.pathname !== '/openid/login') throw new Error('Invalid Steam address');
    if (window.gameStatsDesktop?.openSteamAuth) await window.gameStatsDesktop.openSteamAuth(url.toString());
    else window.location.assign(url.toString());
    } catch {
      setSteamBusy(false);
      setSteamMessage(language === 'pl' ? 'Nie udało się otworzyć logowania Steam. Spróbuj ponownie.' : 'Could not open Steam sign-in. Please try again.');
    }
  };
  useEffect(() => {
    const bridge = window.gameStatsDesktop;
    if (!bridge) return;
    let active = true;
    const refresh = async () => { try { const status = await bridge.getLocalStatus(); if (active) setDesktopStatus(status); } catch { /* desktop may be closing */ } };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const bridge = window.gameStatsDesktop;
    const client = supabase;
    if (!bridge || !steamProfile || !client || syncRunning.current) return;
    let active = true;
    const synchronize = async () => {
      if (syncRunning.current) return;
      syncRunning.current = true;
      if (active) { setSyncBusy(true); setSyncMessage(t('syncing')); }
      try {
        const status = await bridge.getLocalStatus();
        if (!active) return;
        setDesktopStatus(status);
        if (!status.steamId64) { setSyncMessage(t('noSteam')); return; }
        if (status.steamId64 !== steamProfile.steamid64) { setSyncMessage(t('mismatch')); return; }
        const pending = status.replays.filter(item => !item.processed).sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt)).slice(0, 3);
        const { data: sessionData } = await client.auth.getSession();
        const token = sessionData.session?.access_token;
        const api = process.env.NEXT_PUBLIC_DEMO_API_URL?.replace(/\/$/, '');
        const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!token || !api || !publicKey) throw new Error('sync_config');
        const upload = async (payload: { match: Record<string, unknown>; rounds: Array<Record<string, unknown>> }) => {
          const response = await fetch(`${api}/api/v1/cs2/matches/sync`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, apikey: publicKey, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          if (!response.ok) throw new Error('sync_failed');
        };
        if (pending.length) {
          setSyncMessage(t('syncing'));
          let syncedLocal = 0;
          for (const replay of pending) {
            try {
              const parsed = await bridge.parseLocalReplay({ hash: replay.hash, steamId64: steamProfile.steamid64, queue: 'unknown' });
              if (!parsed.alreadyProcessed && parsed.payload) {
                await upload(parsed.payload);
                await bridge.markReplayProcessed(replay.hash);
                syncedLocal += 1;
              }
            } catch {
              // One damaged local demo should not stop other matches from syncing.
            }
          }
          if (syncedLocal > 0) {
            if (active) {
              setSyncMessage(`${t('syncSuccess')} (${syncedLocal})`);
              setRefreshVersion(value => value + 1);
              if (status.pendingCount > syncedLocal) window.setTimeout(() => { if (active) setRefreshVersion(value => value + 1); }, 900);
            }
            return;
          }
        }
        const force = forceValveSync.current;
        forceValveSync.current = false;
        const valveMatch = await bridge.fetchRecentValveMatch(steamProfile.steamid64, { force });
        if (valveMatch.deferred === 'cs2_running') { if (active) setSyncMessage(t('cs2Open')); return; }
        if (valveMatch.deferred === 'cooldown' || valveMatch.deferred === 'sync_running') { if (active) setSyncMessage(t('steamCooldown')); return; }
        if (valveMatch.failure) {
          const failureKeys: Record<string, string> = { steam_not_running: 'steamNotRunning', history_timeout: 'historyTimeout', history_unavailable: 'historyUnavailable', history_invalid: 'historyInvalid', helper_missing: 'helperMissing', download_failed: 'downloadFailed', demo_url_invalid: 'demo_url_invalid', demo_expired: 'demo_expired', demo_http_error: 'demo_http_error', demo_timeout: 'demo_timeout', demo_network_error: 'demo_network_error', demo_redirect_failed: 'demo_redirect_failed', demo_empty: 'demo_empty', demo_too_large: 'demo_too_large', demo_decompress_failed: 'demo_decompress_failed', parser_missing: 'parser_missing', parser_timeout: 'parser_timeout', parser_failed: 'parser_failed', parser_invalid: 'parser_invalid', demos_unavailable: 'demos_unavailable' };
          if (active) setSyncMessage(t(failureKeys[valveMatch.failure] ?? 'syncFailed'));
          return;
        }
        if (valveMatch.noNewMatches || !valveMatch.payload || !valveMatch.matchId) {
          const diagnostics: Record<string, string> = { no_history: 'noHistory', no_recent_matches: 'noRecentMatches', no_replays: 'noReplays', already_synced: 'alreadySynced' };
          if (active) setSyncMessage(t(diagnostics[valveMatch.diagnostic ?? ''] ?? 'noValveMatches'));
          return;
        }
        if (active) setSyncMessage(t('syncing'));
        await upload(valveMatch.payload);
        await bridge.markValveMatchProcessed({ steamId64: steamProfile.steamid64, matchId: valveMatch.matchId });
        if (active) { setSyncMessage(t('syncSuccess')); setRefreshVersion(value => value + 1); }
      } catch (error) {
        if (active) {
          const detail = error instanceof Error ? error.message : '';
          setSyncMessage(/Keep Steam running|Steam account not connected|Steam is not running/i.test(detail) ? t('steamNeeds') : t('syncFailed'));
        }
      } finally { syncRunning.current = false; if (active) setSyncBusy(false); }
    };
    void synchronize();
    const timer = window.setInterval(() => { void synchronize(); }, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, [steamProfile, language, refreshVersion]);
  const checkSteamNow = () => {
    if (syncBusy || !steamProfile) return;
    forceValveSync.current = true;
    setRefreshVersion(value => value + 1);
  };
  const stats = useMemo(() => steamProfile ? calculateCs2Stats(matches, steamProfile.steamid64) : null, [matches, steamProfile]);
  const percentage = (value: number | null | undefined) => value === null || value === undefined ? '—' : `${(value * 100).toFixed(1)}%`;
  const rateClass = (value: number | null | undefined) => value === null || value === undefined ? 'cs2-empty-value' : value >= 0.5 ? 'cs2-rate-good' : 'cs2-rate-bad';
  const hasMatches = matches.length > 0;
  return <div className="cs2-workspace">
    <header className="cs2-workspace-head"><div><p>{dataBusy ? (language === 'pl' ? 'Wczytuję dane meczów…' : 'Loading match data…') : steamProfile ? (hasMatches ? t('localOnly') : (language === 'pl' ? 'Połączono Steam. Aplikacja sprawdza lokalne powtórki CS2.' : 'Steam is linked. The app checks local CS2 replays.')) : (language === 'pl' ? 'Zaloguj się do GameStats, a następnie połącz konto Steam w aplikacji.' : 'Sign in to GameStats, then link Steam in the desktop app.')}</p></div><div className="cs2-steam-connect">{steamProfile ? <div className="cs2-steam-identity">{steamProfile.avatar_url && <img src={steamProfile.avatar_url} alt=""/>}<span><b>{steamProfile.persona_name}</b>{!hideSteamId&&<small>{steamProfile.steamid64}</small>}</span></div> : isDesktop ? <button className="outline-btn" type="button" disabled={steamBusy} onClick={connectSteam}>{steamBusy ? <LoaderCircle size={16} className="spin"/> : <LogIn size={16}/>}Sign in with Steam</button> : <span className="cs2-preview-label">{language === 'pl' ? 'Podgląd demonstracyjny' : 'Static preview'}</span>}{steamMessage && <small role="status">{steamMessage}</small>}{!isDesktop && syncMessage && (showSyncDetails || [t('syncFailed'),t('steamNeeds'),t('mismatch'),t('noSteam')].includes(syncMessage)) && <small role="status"><RefreshCw size={13}/> {syncMessage}</small>}</div></header>
    {isDesktop && <section className="cs2-onboarding"><div className="cs2-onboarding-head"><h3>{language==='pl'?'Synchronizacja na tym komputerze':'Sync on this PC'}</h3><button className="outline-btn" type="button" onClick={checkSteamNow} disabled={syncBusy || !steamProfile || desktopStatus?.steamId64 !== steamProfile.steamid64}><RefreshCw size={14} className={syncBusy?'spin':''}/>{syncBusy?t('checkingNow'):t('checkNow')}</button></div><div><span>{language==='pl'?'Steam':'Steam'}</span><b>{desktopStatus?.personaName || (desktopStatus?.steamFound ? t('syncing') : t('noSteam'))}</b></div><div><span>{language==='pl'?'CS2 GSI':'CS2 GSI'}</span><b>{desktopStatus?.gsiReady ? t('gsiReady') : (language==='pl'?'Oczekiwanie na instalację CS2':'Waiting for CS2 installation')}</b></div><div><span>{language==='pl'?'Pliki lokalne':'Local replay files'}</span><b>{desktopStatus?.pendingCount ?? 0} / {desktopStatus?.replayCount ?? 0}</b></div>{syncMessage&&<small className="cs2-sync-diagnostic" role="status">{syncMessage}</small>}{desktopStatus?.lastGsiAt && <small>{t('lastSync')}: {new Date(desktopStatus.lastGsiAt).toLocaleString(language)}</small>}</section>}
    {!isDesktop && <section className="cs2-preview-grid" aria-label={language === 'pl' ? 'Podgląd statystyk' : 'Statistics preview'}><div className="cs2-stat-layout"><section className="cs2-stat-card cs2-entry-card"><div className="cs2-card-label">{t('entry')} <span>VS</span> {t('bait')}</div><div className="cs2-duel-bar"><i style={{width:'61.5%'}}/><i style={{width:'38.5%'}}/></div><div className="cs2-duel-value cs2-rate-good">61.5% {t('entry')}</div><small>16 / 10</small></section><section className="cs2-stat-card"><div className="cs2-card-label">{t('eco')}</div><strong className="cs2-rate-good">54.2%</strong><div className="cs2-stat-rule"/><small>24 rounds</small></section><section className="cs2-stat-card"><div className="cs2-card-label">{t('full')}</div><strong className="cs2-rate-bad">47.8%</strong><div className="cs2-stat-rule"/><small>46 rounds</small></section><section className="cs2-stat-card cs2-adr-card"><div className="cs2-card-label">{t('adr')}</div><strong className="cs2-empty-value">83.6</strong><div className="cs2-mode-switch"><button className="selected">{t('premier')}</button><button>{t('competitive')}</button><button>{t('wingman')}</button></div></section></div><section className="cs2-weapons"><div className="cs2-card-label">{t('weapons')}</div><div className="cs2-weapon-row"><span>AK-47</span><b>34.2</b></div><div className="cs2-weapon-row"><span>M4A1-S</span><b>29.7</b></div><div className="cs2-weapon-row"><span>AWP</span><b>41.3</b></div></section><p className="cs2-data-honesty">{language === 'pl' ? 'Przykładowy widok. Aplikacja desktopowa pokazuje statystyki sparsowane z Twoich meczów.' : 'Example view. The desktop app shows statistics parsed from your own matches.'}</p></section>}
    {isDesktop && steamProfile && hasMatches && <><div className="cs2-filters"><label>{t('period')}<select value={period} onChange={event => setPeriod(event.target.value as Period)}>{(['today','week','fortnight','connected'] as Period[]).map(value => { const days = steamProfile.connected_at ? Math.max(0, Math.floor((Date.now() - new Date(steamProfile.connected_at!).getTime()) / 86400_000)) : 0; return <option key={value} value={value}>{value === 'connected' ? `${t(value)} (${days} ${language === 'pl' ? 'dni' : 'days'})` : t(value)}</option>; })}</select></label><label>{t('mode')}<select value={mode} onChange={event => setMode(event.target.value as Mode)}>{(['all','premier','competitive','wingman','unknown'] as Mode[]).map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>{premium && <label>{t('map')}<select value={map} onChange={event => setMap(event.target.value)}>{['all','Mirage','Inferno','Dust II','Ancient','Anubis','Nuke','Overpass','Vertigo','Train'].map(value => <option key={value} value={value}>{value === 'all' ? t('allMaps') : value}</option>)}</select></label>}</div>
    <div className="cs2-stat-layout">
      <section className="cs2-stat-card cs2-entry-card"><div className="cs2-card-label">{t('entry')} <span>VS</span> {t('bait')}</div><div className="cs2-duel-bar"><i style={{width:`${(stats?.entryRate ?? 0) * 100}%`}}/><i style={{width:`${stats?.entryRate === null ? 0 : 100 - (stats?.entryRate ?? 0) * 100}%`}}/></div><div className={`cs2-duel-value ${!stats || stats.entryRate === null ? 'cs2-rate-warn' : stats.entryRate >= 0.5 ? 'cs2-rate-good' : 'cs2-rate-bad'}`}>{!stats || stats.entryRate === null ? t('noFirst') : `${percentage(stats.entryRate)} ${stats.entryRate >= 0.5 ? t('entry') : t('bait')}`}</div><small>{stats ? `${stats.entryCount} / ${stats.baitCount}` : t('noData')}</small></section>
      <section className="cs2-stat-card"><div className="cs2-card-label">{t('eco')}</div><strong className={rateClass(stats?.eco.winRate)}>{percentage(stats?.eco.winRate)}</strong><div className="cs2-stat-rule"/><small>{stats?.eco.played ?? 0} rounds</small></section>
      <section className="cs2-stat-card"><div className="cs2-card-label">{t('full')}</div><strong className={rateClass(stats?.fullBuy.winRate)}>{percentage(stats?.fullBuy.winRate)}</strong><div className="cs2-stat-rule"/><small>{stats?.fullBuy.played ?? 0} rounds</small><small>{t('force')}: {percentage(stats?.forceBuy.winRate)} · {stats?.forceBuy.played ?? 0}</small></section>
      <section className="cs2-stat-card cs2-adr-card"><div className="cs2-card-label">{t('adr')}</div><strong className="cs2-empty-value">{stats?.adr === null || stats?.adr === undefined ? t('noData') : stats.adr.toFixed(1)}</strong><div className="cs2-mode-switch">{(['premier','competitive','wingman'] as Mode[]).map(value => <button key={value} className={value === mode ? 'selected' : ''} onClick={() => setMode(value)}>{t(value)}</button>)}</div></section>
    </div>
    <div className="cs2-stat-layout cs2-round-metrics">
      <section className="cs2-stat-card"><div className="cs2-card-label">{t('kast')}</div><strong className={rateClass(stats?.kastRate)}>{percentage(stats?.kastRate)}</strong><div className="cs2-stat-rule"/><small>{t('kastHint')}</small></section>
      <section className="cs2-stat-card"><div className="cs2-card-label">{t('hs')}</div><strong className={rateClass(stats?.headshotRate)}>{percentage(stats?.headshotRate)}</strong><div className="cs2-stat-rule"/><small>{stats?.headshotKills ?? 0} / {stats?.kills ?? 0} {t('kills')}</small></section>
      <section className="cs2-stat-card"><div className="cs2-card-label">{t('trades')}</div><strong>{stats?.tradeKills ?? 0}</strong><div className="cs2-stat-rule"/><small>{t('tradeHint')}</small></section>
      <section className="cs2-stat-card"><div className="cs2-card-label">{t('sides')}</div><strong className="cs2-side-values">{percentage(stats?.sides.ct.winRate)} / {percentage(stats?.sides.t.winRate)}</strong><div className="cs2-stat-rule"/><small>CT / T · {stats?.sides.ct.played ?? 0} / {stats?.sides.t.played ?? 0} {language === 'pl' ? 'rund' : 'rounds'}</small></section>
    </div>
    <section className="cs2-weapons"><div className="cs2-card-label">{t('weapons')}</div><div className="cs2-weapon-row cs2-weapon-head"><span>Weapon</span><span>{t('dmg')}</span></div>{(stats?.weapons ?? []).map(weapon => <div className="cs2-weapon-row" key={weapon.name}><span>{weapon.name}</span><b>{weapon.averageDamagePerRound.toFixed(1)}</b></div>)}{(!stats || stats.weapons.length === 0) && <div className="cs2-weapon-row"><span>{t('noData')}</span><b>—</b></div>}</section>
    <section className={`cs2-premium-block ${premium ? '' : 'locked'}`}><div className="cs2-premium-head"><div className="cs2-card-label">{t('locked')}: {t('weaponAnalysis')}</div>{!premium && <span><LockKeyhole size={13}/> {t('locked')}</span>}</div><div className="cs2-premium-grid"><div><b>{t('pistol')}</b><strong className={rateClass(stats?.pistolRounds.winRate)}>{percentage(stats?.pistolRounds.winRate)}</strong></div><div><b>{t('second')}</b><strong className={rateClass(stats?.secondAfterPistol.winRate)}>{percentage(stats?.secondAfterPistol.winRate)}</strong></div><div><b>{t('weaponAnalysis')}</b><strong>{stats?.weaponEfficiencyTop3[0]?.name ?? '—'}</strong></div><div><b>{t('synergy')}</b><strong>{stats?.teammateRounds[0]?.steamId ?? '—'}</strong></div></div>{!premium && <p>{t('premiumNeed')}</p>}{premium && <div className="cs2-history"><h3>{language==='pl'?'Historia meczów':'Match history'}</h3>{matches.slice(0,historyCount).map(match=><div key={match.id}><b>{match.map}</b><span>{match.queue}</span><time>{new Date(match.playedAt).toLocaleDateString()}</time><span>{match.rounds.length} rounds</span></div>)}{matches.length>historyCount&&<button className="outline-btn" onClick={()=>setHistoryCount(value=>value+historyStep)}>{language==='pl'?'Pokaż więcej':'Load more'}</button>}</div>}</section>
    <p className="cs2-data-honesty">{t('source')}</p></>}
  </div>;
}
