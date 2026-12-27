#!/usr/bin/env python3
"""Parse one CS2 .dem locally and send normalized personal round rows to Supabase.

The demo file itself is never uploaded. Only the match/round summary is sent to
the authenticated `cs2-ingest` Edge Function. CLI login uses Supabase password
grant and keeps the access token in memory for this process only.
"""

from __future__ import annotations

import argparse
import getpass
import hashlib
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests
from demoparser2 import DemoParser
from tools.cs2_metrics import player_round_metrics


WEAPON_PRICES = {
    # Used only for the premium weapon-value test, never to estimate total spend.
    "ak47": 2700, "m4a1": 2900, "m4a1_silencer": 2900, "m4a4": 2900,
    "awp": 4750, "ssg08": 1700, "aug": 3300, "sg556": 3000,
    "famas": 2050, "galilar": 1800, "ump45": 1200, "mp9": 1250,
    "mac10": 1050, "mp7": 1500, "mp5sd": 1500, "p90": 2350,
    "bizon": 1400, "nova": 1050, "xm1014": 2000, "mag7": 1300,
    "sawedoff": 1100, "m249": 5200, "negev": 1700, "glock": 200,
    "hkp2000": 200, "usp_silencer": 200, "usp": 200, "p250": 300,
    "tec9": 500, "fiveseven": 500, "cz75a": 500, "deagle": 700,
    "revolver": 600, "elite": 300, "g3sg1": 5000, "scar20": 5000,
}
PISTOLS = {"glock", "hkp2000", "usp_silencer", "usp", "p250", "tec9", "fiveseven", "cz75a", "deagle", "revolver", "elite"}
GRENADES = {"hegrenade", "flashbang", "smokegrenade", "molotov", "incgrenade", "decoy"}
EQUIPMENT = {"vest", "vesthelm", "defuser"}


def load_public_settings() -> tuple[str, str]:
    url = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    key = (os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") or "").strip()
    env_file = Path(".env.local")
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            if "=" not in line or line.lstrip().startswith("#"):
                continue
            name, value = line.split("=", 1)
            value = value.strip().strip('"').strip("'")
            if name.strip() == "NEXT_PUBLIC_SUPABASE_URL" and not url:
                url = value
            elif name.strip() in {"NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"} and not key:
                key = value
    if not url or not key:
        raise RuntimeError("Missing public Supabase URL/key. Add them to .env.local first.")
    return url.rstrip("/"), key


def login(url: str, anon_key: str) -> str:
    email = input("Supabase account email: ").strip()
    password = getpass.getpass("Supabase password (hidden): ")
    response = requests.post(
        f"{url}/auth/v1/token?grant_type=password",
        headers={"apikey": anon_key, "Content-Type": "application/json"},
        json={"email": email, "password": password},
        timeout=30,
    )
    password = ""
    if not response.ok:
        raise RuntimeError(f"Supabase sign-in failed ({response.status_code}). Check the email/password and email confirmation.")
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Supabase did not return a session access token.")
    return token


def records(frame: Any) -> list[dict[str, Any]]:
    if frame is None:
        return []
    if hasattr(frame, "to_dict"):
        try:
            return frame.to_dict(orient="records")
        except TypeError:
            pass
    if isinstance(frame, list):
        return frame
    return []


def read_event(parser: DemoParser, name: str, player_fields: list[str], other_fields: list[str]) -> list[dict[str, Any]]:
    """Try the stable demoparser event API, reducing optional fields if a build differs."""
    attempts = [
        (player_fields, other_fields),
        (player_fields, []),
        (player_fields[:1], other_fields),
        (player_fields[:1], []),
        ([], other_fields),
        ([], []),
    ]
    last_error: Exception | None = None
    for player, other in attempts:
        try:
            return records(parser.parse_event(name, player=player, other=other))
        except Exception as error:  # different parser releases expose slightly different event columns
            last_error = error
    print(f"Notice: event {name!r} is unavailable ({last_error}); some metrics may be missing.", file=sys.stderr)
    return []


def field(row: dict[str, Any], *names: str) -> Any:
    for name in names:
        if row.get(name) is not None:
            return row[name]
    return None


def sid(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    return text if re.fullmatch(r"\d{17}", text) else ""


def item_name(value: Any) -> str:
    return re.sub(r"^(weapon_|item_)", "", str(value or "").lower().strip())


def inventory_names(value: Any) -> list[str]:
    if isinstance(value, dict):
        value = list(value.values())
    if isinstance(value, (list, tuple, set)):
        found = []
        for item in value:
            if isinstance(item, dict):
                candidate = field(item, "name", "weapon", "item", "classname")
            else:
                candidate = item
            name = item_name(candidate)
            if name:
                found.append(name)
        return found
    if isinstance(value, str):
        return [item_name(name) for name in re.findall(r"(?:weapon_|item_)?[a-z][a-z0-9_]+", value.lower())]
    return []


def as_int(value: Any, default: int = 0) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def round_number(row: dict[str, Any]) -> int | None:
    value = field(row, "total_rounds_played", "round_num", "round_number")
    if value is None:
        return None
    return as_int(value, -1)


def normalize_round_numbers(groups: dict[int, Any]) -> dict[int, Any]:
    if groups and min(groups) == 0:
        return {key + 1: value for key, value in groups.items()}
    return groups


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def team_side(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).strip().lower()
    if text in {"2", "t", "terrorist", "terrorists"} or "terrorist" in text:
        return "T"
    if text in {"3", "ct", "counter-terrorist", "counter-terrorists"} or "counter-terror" in text:
        return "CT"
    return ""


def parse_demo(path: Path, player_id: str, queue: str, map_name: str, played_at: str | None) -> dict[str, Any]:
    parser = DemoParser(str(path))
    deaths = read_event(parser, "player_death", ["team_name"], ["total_rounds_played"])
    hurts = read_event(parser, "player_hurt", ["team_name"], ["total_rounds_played"])
    purchases = read_event(parser, "item_purchase", ["team_name"], ["total_rounds_played"])
    spawns = read_event(parser, "player_spawn", ["team_name"], ["total_rounds_played"])
    ends = read_event(parser, "round_end", [], ["total_rounds_played"])
    freeze_end = read_event(parser, "round_freeze_end", [], ["total_rounds_played"])

    if not deaths:
        raise RuntimeError("No player_death events were parsed; this .dem may use a parser-incompatible format or be incomplete.")

    all_rounds = [n for event_rows in (deaths, hurts, purchases, spawns, ends) for row in event_rows if (n := round_number(row)) is not None and n >= 0]
    if not all_rounds:
        raise RuntimeError("The demo parser returned no round number fields. No database rows were written.")
    observed_player_ids = {
        sid(field(row, "steamid", "user_steamid"))
        for row in [*deaths, *hurts, *purchases, *spawns]
    }
    observed_player_ids.update(
        sid(field(row, "attacker_steamid"))
        for row in [*deaths, *hurts]
    )
    observed_player_ids.discard("")
    if player_id not in observed_player_ids:
        raise RuntimeError("The Steam account linked to this GameStats user was not found in the selected demo.")
    offset = 1 if min(all_rounds) == 0 else 0
    normalized = lambda row: (round_number(row) + offset) if round_number(row) is not None else None
    round_ids = sorted({normalized(row) for row in [*deaths, *hurts, *purchases, *spawns, *ends] if normalized(row) is not None})
    round_ids = [number for number in round_ids if number > 0]
    if not round_ids:
        raise RuntimeError("No usable rounds were found.")

    player_team: dict[int, str] = {}
    teammate_ids: dict[int, set[str]] = defaultdict(set)
    for row in spawns:
        number = normalized(row)
        spawn_id = sid(field(row, "steamid", "user_steamid"))
        if number is not None:
            if spawn_id:
                teammate_ids[number].add(spawn_id)
            if spawn_id == player_id:
                side = team_side(field(row, "user_team_name", "team_name", "team_num", "user_team_num"))
                if side:
                    player_team[number] = side

    # Death events also identify the user's side, covering demos without spawn events.
    for row in deaths:
        number = normalized(row)
        if number is None:
            continue
        if sid(field(row, "steamid", "user_steamid")) == player_id:
            side = team_side(field(row, "user_team_name", "team_name", "team_num", "user_team_num"))
            if side:
                player_team.setdefault(number, side)
        if sid(field(row, "attacker_steamid")) == player_id:
            side = team_side(field(row, "attacker_team_name", "attacker_team_num"))
            if side:
                player_team.setdefault(number, side)

    round_winner: dict[int, str] = {}
    for row in ends:
        number = normalized(row)
        side = team_side(field(row, "winner", "winner_team_num", "winner_team_name"))
        if number is not None and side:
            round_winner[number] = side

    buys: dict[int, list[str]] = defaultdict(list)
    for row in purchases:
        if sid(field(row, "steamid", "user_steamid")) == player_id:
            number = normalized(row)
            if number is not None:
                buys[number].append(item_name(field(row, "item", "weapon")))

    # demoparser2 documents cash_spent_this_round and supports sampling ticks
    # at round_freeze_end. This reads actual spend instead of estimating prices.
    spend_by_round: dict[int, int] = {}
    inventory_by_round: dict[int, list[str]] = {}
    if freeze_end:
        try:
            freeze_ticks = sorted({as_int(field(row, "tick"), -1) for row in freeze_end if as_int(field(row, "tick"), -1) >= 0})
            snapshots = records(parser.parse_ticks(
                ["player_steamid", "cash_spent_this_round", "team_num", "total_rounds_played"],
                ticks=freeze_ticks,
            ))
            inventory_by_player_round: dict[tuple[int, str], list[str]] = {}
            try:
                inventory_snapshots = records(parser.parse_ticks(
                    ["player_steamid", "inventory", "total_rounds_played"], ticks=freeze_ticks,
                ))
                for snapshot in inventory_snapshots:
                    snapshot_id = sid(field(snapshot, "player_steamid", "steamid"))
                    number = round_number(snapshot)
                    names = inventory_names(field(snapshot, "inventory"))
                    if snapshot_id and number is not None and names:
                        inventory_by_player_round[(number + offset, snapshot_id)] = names
            except Exception as error:
                print(f"Notice: freeze-time inventory unavailable ({error}); purchase-event classification will be used.", file=sys.stderr)
            for snapshot in snapshots:
                number = round_number(snapshot)
                if number is None:
                    continue
                normalized_number = number + offset
                snapshot_id = sid(field(snapshot, "player_steamid", "steamid"))
                if not snapshot_id:
                    continue
                side = team_side(field(snapshot, "team_num"))
                if side:
                    teammate_ids[normalized_number].add(snapshot_id)
                if snapshot_id != player_id:
                    continue
                spent = field(snapshot, "cash_spent_this_round")
                if number is not None and spent is not None:
                    spend_by_round[normalized_number] = max(0, as_int(spent))
                if side:
                    player_team.setdefault(normalized_number, side)
                names = inventory_by_player_round.get((normalized_number, snapshot_id))
                if names:
                    inventory_by_round[normalized_number] = names
        except Exception as error:
            print(f"Notice: exact spend samples unavailable ({error}); spend-based rates will be incomplete.", file=sys.stderr)

    damages: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for row in hurts:
        number = normalized(row)
        if number is not None and sid(field(row, "attacker_steamid")) == player_id:
            weapon = item_name(field(row, "weapon")) or "unknown"
            damages[number][weapon] += max(0, as_int(field(row, "dmg_health", "damage")))

    kills: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    user_kills: dict[int, int] = defaultdict(int)
    user_deaths: dict[int, int] = defaultdict(int)
    ordered_deaths: dict[int, list[dict[str, Any]]] = defaultdict(list)
    death_events_by_round: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for row in deaths:
        number = normalized(row)
        if number is None:
            continue
        death_events_by_round[number].append(row)
        victim = sid(field(row, "steamid", "user_steamid"))
        attacker = sid(field(row, "attacker_steamid"))
        weapon = item_name(field(row, "weapon")) or "unknown"
        if attacker == player_id:
            user_kills[number] += 1
            kills[number][weapon] += 1
        if victim == player_id:
            user_deaths[number] += 1
        if attacker and victim and attacker != victim:
            ordered_deaths[number].append(row)

    opening: dict[int, tuple[bool, bool]] = {}
    for number, rows in ordered_deaths.items():
        rows.sort(key=lambda row: as_int(field(row, "tick"), 2**63 - 1))
        for row in rows:
            attacker = sid(field(row, "attacker_steamid"))
            victim = sid(field(row, "steamid", "user_steamid"))
            attacker_side = team_side(field(row, "attacker_team_name", "attacker_team_num"))
            victim_side = team_side(field(row, "user_team_name", "team_name", "team_num", "user_team_num"))
            if attacker_side and victim_side and attacker_side == victim_side:
                continue
            opening[number] = (attacker == player_id, victim == player_id)
            break

    end_date = datetime.fromisoformat(played_at.replace("Z", "+00:00")) if played_at else datetime.fromtimestamp(path.stat().st_mtime, timezone.utc)
    if end_date.tzinfo is None:
        end_date = end_date.replace(tzinfo=timezone.utc)
    match_hash = sha256_file(path)
    output_rounds = []
    for number in round_ids:
        bought = buys[number]
        weapon_buys = [item for item in bought if item not in GRENADES and item not in EQUIPMENT and item not in {"", "unknown"}]
        spend = spend_by_round.get(number)
        freeze_inventory = inventory_by_round.get(number)
        # Prefer the actual freeze-time inventory. If this demo build does not expose it,
        # purchase events are only a lower-confidence fallback; unknown stays null.
        if freeze_inventory is not None:
            inventory_weapons = [item for item in freeze_inventory if item not in GRENADES and item not in EQUIPMENT]
            only_pistols = bool(inventory_weapons) and all(item in PISTOLS for item in inventory_weapons)
            equipped = any(item in EQUIPMENT for item in freeze_inventory)
            grenade_count = sum(item in GRENADES for item in freeze_inventory)
        else:
            only_pistols = (bool(weapon_buys) and all(item in PISTOLS for item in weapon_buys)) if bought else None
            equipped = any(item in EQUIPMENT for item in bought) if bought else None
            grenade_count = sum(item in GRENADES for item in bought) if bought else None
        weapon_stats: dict[str, dict[str, Any]] = {}
        for weapon in set(buys[number]) | set(damages[number]) | set(kills[number]):
            if weapon in GRENADES or weapon in EQUIPMENT or not weapon:
                continue
            weapon_stats[weapon] = {
                "purchased": weapon in buys[number],
                "kills": kills[number].get(weapon, 0),
                "damage": damages[number].get(weapon, 0),
            }
        winner = round_winner.get(number)
        my_side = player_team.get(number)
        if winner and my_side:
            won = winner == my_side
        else:
            raise RuntimeError(f"Could not determine round winner or your side for round {number}. No database rows were written; check this demo/parser version.")
        entry, bait = opening.get(number, (False, False))
        round_metrics = player_round_metrics(death_events_by_round[number], player_id, teammate_ids[number])
        output_rounds.append({
            "round_number": number,
            "won": won,
            "damage": sum(damages[number].values()),
            "kills": user_kills[number],
            "headshot_kills": round_metrics["headshot_kills"],
            "assists": round_metrics["assists"],
            "survived": round_metrics["survived"],
            "traded": round_metrics["traded"],
            "trade_kills": round_metrics["trade_kills"],
            "side": my_side,
            "first_kill": entry,
            "first_death": bait,
            "purchase_spend": spend,
            "has_only_pistols": only_pistols,
            "weapon_values": [WEAPON_PRICES[name] for name in weapon_buys if name in WEAPON_PRICES],
            "equipment_bought": equipped,
            "grenade_count": grenade_count,
            "weapon_stats": weapon_stats,
            "teammate_steamids": sorted(teammate_ids[number] - {player_id}),
        })

    return {
        "match": {
            "external_match_id": f"demo-sha256-{match_hash}",
            "source": "demo",
            "queue": queue,
            "map": map_name,
            "ended_at": end_date.isoformat(),
            "steamid64": player_id,
        },
        "rounds": output_rounds,
    }


def main() -> int:
    cli = argparse.ArgumentParser(description="Parse one CS2 demo locally and save this player's round data.")
    cli.add_argument("demo", type=Path, help="Path to one .dem file")
    cli.add_argument("--steamid", required=True, help="Your linked SteamID64 (17 digits)")
    cli.add_argument("--queue", required=True, choices=["premier", "competitive", "wingman"], help="Queue label; match mode may not be present in every demo")
    cli.add_argument("--map", required=True, help="Map name such as Mirage or de_mirage")
    cli.add_argument("--played-at", required=True, help="Match end timestamp with timezone, e.g. 2026-12-25T18:30:00Z")
    args = cli.parse_args()
    if not args.demo.is_file() or args.demo.suffix.lower() != ".dem":
        raise RuntimeError("Choose an existing .dem file.")
    if not re.fullmatch(r"\d{17}", args.steamid):
        raise RuntimeError("SteamID64 must contain exactly 17 digits.")
    if args.demo.stat().st_size > 2_000_000_000:
        raise RuntimeError("Demo is over 2 GB. This MVP parser refuses oversized files.")

    url, anon_key = load_public_settings()
    print("Parsing demo locally. The .dem file will not be uploaded.")
    payload = parse_demo(args.demo, args.steamid, args.queue, args.map, args.played_at)
    print(f"Parsed {len(payload['rounds'])} rounds. Signing in to Supabase to save the summary.")
    access_token = login(url, anon_key)
    try:
        response = requests.post(
            f"{url}/functions/v1/cs2-ingest",
            headers={"apikey": anon_key, "Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
            json=payload,
            timeout=90,
        )
    finally:
        access_token = ""
    if not response.ok:
        detail = response.json().get("error", "Unknown ingest error") if response.headers.get("content-type", "").startswith("application/json") else response.text[:300]
        raise RuntimeError(f"Supabase save failed ({response.status_code}): {detail}")
    print(f"Saved {response.json().get('rounds', len(payload['rounds']))} round summaries to your account.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("Cancelled.", file=sys.stderr)
        raise SystemExit(130)
    except Exception as error:
        print(f"Error: {error}", file=sys.stderr)
        raise SystemExit(1)
