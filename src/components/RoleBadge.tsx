import type { ReactNode } from 'react';
import type { Language } from '../lib/i18n';

export type AccountRole = 'player' | 'premium' | 'admin' | 'head_admin' | 'owner';

const labels: Record<Language, Record<AccountRole, string>> = {
  en: { player: 'Player', premium: 'Premium', admin: 'Admin', head_admin: 'Head Admin', owner: 'Owner' },
  pl: { player: 'Gracz', premium: 'Premium', admin: 'Admin', head_admin: 'Główny admin', owner: 'Właściciel' },
  de: { player: 'Spieler', premium: 'Premium', admin: 'Admin', head_admin: 'Hauptadmin', owner: 'Eigentümer' },
  fr: { player: 'Joueur', premium: 'Premium', admin: 'Admin', head_admin: 'Admin principal', owner: 'Propriétaire' },
  es: { player: 'Jugador', premium: 'Premium', admin: 'Admin', head_admin: 'Admin principal', owner: 'Propietario' },
  it: { player: 'Giocatore', premium: 'Premium', admin: 'Admin', head_admin: 'Admin principale', owner: 'Proprietario' },
  ru: { player: 'Игрок', premium: 'Premium', admin: 'Админ', head_admin: 'Главный админ', owner: 'Владелец' },
};

export const roleLabel = (role: AccountRole, language: Language) => labels[language][role];

export default function RoleBadge({ role, children, language = 'en' }: { role: AccountRole; children?: ReactNode; language?: Language }) {
  return <span className={`role-badge role-${role}`}>{children ?? roleLabel(role, language)}</span>;
}
