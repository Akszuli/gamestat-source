# gamestat.eu

Panel statystyk gier i aplikacja Windows. Strona korzysta z Next.js i TypeScript, aplikacja desktopowa z Electrona i JavaScript, a lokalny parser powtórek CS2 z Pythona.

## Funkcje

- Panel statystyk CS2, historia meczów i lokalna analiza powtórek.
- Logowanie przez Supabase, ustawienia interfejsu i uprawnienia kont.
- Połączenie Steam w aplikacji desktopowej.
- Premium z płatnościami obsługiwanymi przez Stripe po stronie serwera.

## Struktura

- `src/app`, `src/components`, `src/lib` — panel i strona.
- `src/desktop` — proces główny Electrona, preload i ekran startowy.
- `src/parser_service`, `tools` — parser i narzędzia.
- `desktop` — konfiguracja pakowania aplikacji Windows.
- `supabase` — migracje i funkcje backendu.
- `.github/workflows/release.yml` — budowanie i publikacja wydań.

## Uruchomienie lokalne

Wymagane są Node.js 22, Python 3.12 i Windows do budowania instalatora.

1. Skopiuj `.env.example` do `.env.local` i wpisz adres własnego projektu Supabase oraz jego klucz publikowalny. Ustaw adres API parsera, jeśli go używasz.
2. Uruchom `npm ci` oraz `npm ci --prefix desktop`.
3. Stronę uruchom przez `npm run dev`.
4. Panel desktopowy zbuduj przez `npm run build`, a następnie uruchom `npm --prefix desktop start`.

Do lokalnego budowania parsera w Windows użyj `python -m pip install -r tools/requirements-demo.txt pyinstaller`, a następnie `python -m PyInstaller --clean --onefile --name gamestats-parser --distpath desktop-parser-dist tools/parse_local_demo.py`.

Instalator utworzysz przez `npm --prefix desktop run dist` po zbudowaniu panelu i parsera. Funkcje wymagające usług zewnętrznych potrzebują własnej konfiguracji Supabase i Stripe.

## Testy

- `node --test tests/premium-payments.test.cjs`
- `python -m unittest discover -s tests`

Testy lokalne nie zastępują testu płatności w trybie testowym Stripe ani testu instalacji na Windows.

## Wydania

Ustaw wersję w `desktop/package.json` i pliku blokady zależności. W ustawieniach repozytorium dodaj zmienne Actions `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` i opcjonalnie `NEXT_PUBLIC_DEMO_API_URL`. Wypchnięcie taga zgodnego z wersją, np. `v1.0.25`, uruchamia budowanie na Windows. Wydanie zawiera instalator i `SHA256SUMS.txt`. Publiczne repozytorium otrzymuje również poświadczenie pochodzenia artefaktu GitHub Actions.

Po pobraniu porównaj wynik polecenia PowerShell `Get-FileHash .\gamestats-setup-1.0.25.exe -Algorithm SHA256` z plikiem sum z tego samego wydania. Jeśli masz GitHub CLI, możesz też użyć `gh attestation verify .\gamestats-setup-1.0.25.exe --repo Akszuli/gamestat-source`. Suma potwierdza zgodność pliku z opublikowaną wartością, a poświadczenie wiąże artefakt z procesem budowania.

## Prywatność i bezpieczeństwo

Powtórki są analizowane lokalnie, a statystyki przesyłane do backendu konta. Logowanie i dane konta obsługuje Supabase. Dane płatnicze trafiają do Stripe Checkout. Szczegóły przetwarzania zależą od konfiguracji wdrożenia. Nie publikuj plików `.env.local`, kluczy serwerowych ani certyfikatów. Klucze Steam, Riot i Stripe przechowuj wyłącznie w sekretach backendu. Klucze oznaczone `NEXT_PUBLIC_` są widoczne w aplikacji.

Zgłoszenia podatności opisuje [SECURITY.md](SECURITY.md). Wymagania przed uruchomieniem usługi opisuje [docs/public-release.md](docs/public-release.md).

## Licencja

Kod jest dostępny na licencji MIT. Nazwy i znaki gier należą do ich właścicieli. Licencje zależności pozostają w mocy.

## Przegląd partii Chess.com

Panel pobiera publiczne partie Chess.com i analizuje je silnikiem Stockfish 19 w pełnej wersji jednowątkowej. Pliki silnika są przygotowywane z pakietu npm podczas budowania. Pierwsze uruchomienie może pobrać około 99 MB.

Dokładność jest liczona osobno dla każdego gracza na podstawie zmian szans wygranej. Wzór na dokładność ruchu opiera się na [opisie metryki Lichess](https://lichess.org/page/accuracy). Wynik może różnić się od Chess.com. Szacowany ranking wykorzystuje dokładność i rozkład ocen ruchów, bez rankingu graczy i wyniku partii. Jest to własna skala przybliżona od 100 do 3200 Elo, która nie odtwarza niepublicznego wzoru Chess.com. Analizy są zapisywane w pamięci przeglądarki aplikacji i można je ponownie otworzyć w sekcji Analizowane partie. Ocena genialnych ruchów jest heurystyczna i uwzględnia możliwą ofiarę materiału.


Biblioteka debiutów korzysta z danych [Lichess chess-openings](https://github.com/lichess-org/chess-openings) na licencji CC0. Ruchy z biblioteki są oznaczane jako książkowe. Plik pozycji można odtworzyć poleceniem "node tools/build-chess-openings.cjs".
