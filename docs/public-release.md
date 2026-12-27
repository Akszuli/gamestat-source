# Przed publicznym uruchomieniem

## Klucze i backend

Klucze Steam, Riot i Stripe umieszczaj w sekretach funkcji serwerowych. Klient powinien wysyłać żądania do uwierzytelnionego endpointu backendu, który sprawdza uprawnienia, ogranicza częstotliwość żądań i dopiero wtedy kontaktuje się z dostawcą. Nie przekazuj klucza dostawcy do klienta. Klucze publikowalne Supabase są przeznaczone do klienta, a dostęp do danych musi chronić RLS.

## Podpis Windows

W ustawieniach GitHub Actions dodaj sekrety `WINDOWS_SIGNING_PFX_BASE64` i `WINDOWS_SIGNING_PASSWORD`. Pierwszy zawiera certyfikat PFX zakodowany w Base64, drugi jego hasło. Workflow przekazuje je do electron-builder i sprawdza podpis instalatora. Bez sekretów wydanie pozostaje niepodpisane. Base64 nie szyfruje certyfikatu. Rozważ usługę podpisywania z kluczem chronionym sprzętowo, jeśli wymaga tego wystawca certyfikatu.

Podpis nie gwarantuje braku ostrzeżeń SmartScreen. Windows uwzględnia reputację pliku i wydawcy. Więcej informacji zawiera [dokumentacja Microsoft](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

## Informacje prawne

Przed sprzedażą opublikuj regulamin usługi z danymi przedsiębiorcy, cenami, zasadami płatności, odnowienia, anulowania, reklamacji i prawami konsumenta. Przygotuj politykę prywatności z administratorem danych, celami i podstawami przetwarzania, odbiorcami, okresami przechowywania, transferami i prawami osób. Zweryfikuj obowiązki dotyczące cookies oraz zgód. Sprawdź przepisy o treściach cyfrowych i odstąpieniu od umowy z prawnikiem.

Zweryfikuj aktualne [zasady Riot Games](https://developer.riotgames.com/policies/general) i [politykę treści fanowskich Supercell](https://supercell.com/en/fan-content-policy/). Dodaj wymagane noty i sprawdź warunki komercyjnego wykorzystania przed udostępnieniem płatnych funkcji. Informacje o RODO udostępnia [Komisja Europejska](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en).
