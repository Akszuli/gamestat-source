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

Ustaw wersję w `desktop/package.json` i pliku blokady zależności. W ustawieniach repozytorium dodaj zmienne Actions `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` i opcjonalnie `NEXT_PUBLIC_DEMO_API_URL`. Wypchnięcie taga zgodnego z wersją, np. `v1.0.35`, uruchamia budowanie na Windows. Wydanie zawiera instalator i `SHA256SUMS.txt`. Publiczne repozytorium otrzymuje również poświadczenie pochodzenia artefaktu GitHub Actions.

Po pobraniu porównaj wynik polecenia PowerShell `Get-FileHash .\gamestats-setup-1.0.35.exe -Algorithm SHA256` z plikiem sum z tego samego wydania. Jeśli masz GitHub CLI, możesz też użyć `gh attestation verify .\gamestats-setup-1.0.35.exe --repo Akszuli/gamestat-source`. Suma potwierdza zgodność pliku z opublikowaną wartością, a poświadczenie wiąże artefakt z procesem budowania.

## Prywatność i bezpieczeństwo

Powtórki są analizowane lokalnie, a statystyki przesyłane do backendu konta. Logowanie i dane konta obsługuje Supabase. Dane płatnicze trafiają do Stripe Checkout. Szczegóły przetwarzania zależą od konfiguracji wdrożenia. Nie publikuj plików `.env.local`, kluczy serwerowych ani certyfikatów. Klucze Steam, Riot i Stripe przechowuj wyłącznie w sekretach backendu. Klucze oznaczone `NEXT_PUBLIC_` są widoczne w aplikacji.

Zgłoszenia podatności opisuje [SECURITY.md](SECURITY.md). Wymagania przed uruchomieniem usługi opisuje [docs/public-release.md](docs/public-release.md).

## Licencja

Kod jest dostępny na licencji MIT. Nazwy i znaki gier należą do ich właścicieli. Licencje zależności pozostają w mocy.

## Przegląd partii Chess.com

Panel pobiera publiczne partie Chess.com i analizuje je silnikiem Stockfish 19 w pełnej wersji jednowątkowej. Pliki silnika są przygotowywane z pakietu npm podczas budowania. Pierwsze uruchomienie może pobrać około 99 MB.

Dokładność jest szacunkiem na podstawie ocen Stockfisha MultiPV 2. Analiza korzysta z maksymalnie dwóch równoległych silników i ograniczonego budżetu węzłów. Ruchy wyjątkowe są sprawdzane ponownie na większej głębokości. Ruch genialny wymaga bezpośrednio zbitego poświęconego materiału, straty po uwzględnieniu legalnych odbić, przewagi PV1 nad PV2 o co najmniej 180 cp, oceny przed ruchem od -150 do +450 cp i straty szans do 1 punktu procentowego. To zachowawcza heurystyka, której wyniki mogą różnić się od Chess.com. Ranking wykorzystuje średnią rankingów graczy, oczekiwaną dokładność 64 + R_baza/125, mnożnik 26, wynik partii (±45) oraz bonus do 400 za ruchy genialne. Limit 100–3200 obowiązuje przed bonusem. Starsze zapisane analizy są przeliczane przy pierwszym otwarciu.


Biblioteka debiutów korzysta z danych [Lichess chess-openings](https://github.com/lichess-org/chess-openings) na licencji CC0. Ruchy z biblioteki są oznaczane jako książkowe. Plik pozycji można odtworzyć poleceniem "node tools/build-chess-openings.cjs".

Test obliczeń i działania MultiPV po przygotowaniu silnika: `node tools/test-chess-review.cjs`.
