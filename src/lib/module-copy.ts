import type { Language } from './i18n';
type ModuleCopy = { intro:string; title:string; descriptions:string[] };
export const moduleCopy:Record<Language,ModuleCopy>={
  pl:{intro:'Pobierz aplikację i zaloguj się, aby śledzić statystyki. Sprawdź, co działa, nad czym trzeba popracować i ulepszaj swoją grę.',title:'Statystyki',descriptions:[
    'Odkryj swoją skuteczność w pierwszych pojedynkach, sprawdź wygrane rundy eco i full buy oraz obrażenia na rundę w każdym trybie. Premium pozwala porównać mapy, rundy pistoletowe i grę z ekipą.',
    'Sprawdź CS na minutę, udział w zabójstwach i kontrolę wizji, aby lepiej ocenić swoją grę w każdej roli.',
    'Porównaj ACS i KAST, przeanalizuj skuteczność agentów oraz sprawdź wyniki w ataku i obronie.',
    'Śledź pucharki i korony, wracaj do historii bitew i sprawdzaj, które talie przynoszą najlepsze wyniki.']},
  en:{intro:'Download the app and sign in to track your stats. See what works, spot areas to improve and level up your game.',title:'Statistics',descriptions:[
    'Explore opening duel success, eco and full-buy win rates, and average damage per round across modes. Premium adds map, pistol-round and premade comparisons.',
    'Track CS per minute, kill participation and vision to understand your impact in each role.',
    'Compare ACS and KAST, review agent performance and see your attack and defence results.',
    'Track trophies and crowns, revisit battle history and see which decks deliver your best results.']},
  de:{intro:'Lade die App herunter und melde dich an. Finde heraus, was funktioniert und wo du dein Spiel verbessern kannst.',title:'Statistiken',descriptions:[
    'Analysiere Eröffnungsduelle, Siegquoten in Eco- und Full-Buy-Runden sowie Schaden pro Runde. Premium ergänzt Karten-, Pistolenrunden- und Teamvergleiche.',
    'Verfolge CS pro Minute, Kill-Beteiligung und Sicht, um deinen Einfluss je Rolle zu verstehen.',
    'Vergleiche ACS und KAST, Agentenleistung sowie Ergebnisse in Angriff und Verteidigung.',
    'Verfolge Trophäen, Kronen und deinen Kampfverlauf und entdecke deine besten Decks.']},
  fr:{intro:'Téléchargez l’application et connectez-vous pour suivre vos statistiques, repérer vos points forts et progresser.',title:'Statistiques',descriptions:[
    'Analysez vos duels d’ouverture, vos victoires en éco et en achat complet et vos dégâts moyens par manche. Premium ajoute les comparaisons par carte, manche au pistolet et équipe.',
    'Suivez vos CS par minute, votre participation aux éliminations et votre vision selon le rôle.',
    'Comparez ACS et KAST, les performances des agents et vos résultats en attaque et en défense.',
    'Suivez trophées et couronnes, retrouvez vos combats et identifiez vos meilleurs decks.']},
  es:{intro:'Descarga la aplicación e inicia sesión para seguir tus estadísticas, descubrir qué funciona y mejorar tu juego.',title:'Estadísticas',descriptions:[
    'Analiza tus duelos iniciales, victorias en eco y compra completa y daño medio por ronda. Premium añade comparaciones de mapas, rondas de pistola y equipo.',
    'Sigue tus CS por minuto, participación en bajas y visión para entender tu impacto en cada rol.',
    'Compara ACS y KAST, el rendimiento de agentes y tus resultados en ataque y defensa.',
    'Sigue trofeos y coronas, revisa tus batallas y descubre qué mazos te dan mejores resultados.']},
  it:{intro:'Scarica l’app e accedi per seguire le statistiche, capire cosa funziona e migliorare il tuo gioco.',title:'Statistiche',descriptions:[
    'Analizza i duelli iniziali, le vittorie nei round eco e full buy e il danno medio per round. Premium aggiunge confronti per mappa, round pistola e squadra.',
    'Segui CS al minuto, partecipazione alle uccisioni e visione per capire il tuo impatto in ogni ruolo.',
    'Confronta ACS e KAST, le prestazioni degli agenti e i risultati in attacco e difesa.',
    'Segui trofei e corone, rivedi le battaglie e scopri quali mazzi danno i risultati migliori.']},
  ru:{intro:'Скачайте приложение и войдите, чтобы отслеживать статистику, находить точки роста и улучшать игру.',title:'Статистика',descriptions:[
    'Анализируйте первые дуэли, победы в эко и полных закупках, средний урон за раунд. Premium добавляет сравнение карт, пистолетных раундов и игры в команде.',
    'Отслеживайте CS в минуту, участие в убийствах и обзор для каждой роли.',
    'Сравнивайте ACS и KAST, эффективность агентов и результаты атаки и защиты.',
    'Следите за трофеями и коронами, изучайте историю боёв и лучшие колоды.']},
};
