from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any


def _steam_id(value: Any) -> str:
    text = str(value or '').strip()
    return text if len(text) == 17 and text.isdigit() else ''


def _number(value: Any, default: int = -1) -> int:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _truth(value: Any) -> bool:
    return value is True or value == 1 or (isinstance(value, str) and value.strip().lower() in {'true', '1', 'yes'})


def player_round_metrics(
    death_events: Iterable[Mapping[str, Any]], player_id: str, teammate_ids: Iterable[str], trade_window_ticks: int = 320,
) -> dict[str, int | bool]:
    """Derive per-round headshots, assists, survival and trade metrics from demo events."""
    events = list(death_events)
    teammates = {_steam_id(value) for value in teammate_ids} - {player_id, ''}
    events.sort(key=lambda event: _number(event.get('tick'), 2**63 - 1))
    kills = sum(_steam_id(event.get('attacker_steamid')) == player_id for event in events)
    headshots = sum(
        _steam_id(event.get('attacker_steamid')) == player_id and _truth(event.get('headshot'))
        for event in events
    )
    assists = sum(_steam_id(event.get('assister_steamid')) == player_id for event in events)
    player_deaths = [event for event in events if _steam_id(event.get('steamid', event.get('user_steamid'))) == player_id]

    traded = False
    trade_kills = 0
    for death in player_deaths:
        enemy_id = _steam_id(death.get('attacker_steamid'))
        death_tick = _number(death.get('tick'))
        if not enemy_id or death_tick < 0:
            continue
        for follow_up in events:
            follow_tick = _number(follow_up.get('tick'))
            follow_victim = _steam_id(follow_up.get('steamid', follow_up.get('user_steamid')))
            follow_attacker = _steam_id(follow_up.get('attacker_steamid'))
            elapsed = follow_tick - death_tick
            if 0 <= elapsed <= trade_window_ticks and follow_victim == enemy_id and follow_attacker in teammates:
                traded = True
                break

    for death in events:
        victim = _steam_id(death.get('steamid', death.get('user_steamid')))
        attacker = _steam_id(death.get('attacker_steamid'))
        if attacker != player_id:
            continue
        kill_tick = _number(death.get('tick'))
        if kill_tick < 0:
            continue
        if any(
            _steam_id(previous.get('steamid', previous.get('user_steamid'))) in teammates
            and _steam_id(previous.get('attacker_steamid')) == victim
            and 0 <= kill_tick - _number(previous.get('tick')) <= trade_window_ticks
            for previous in events
        ):
            trade_kills += 1

    return {
        'kills': kills,
        'headshot_kills': headshots,
        'assists': assists,
        'survived': not player_deaths,
        'traded': traded,
        'trade_kills': trade_kills,
    }
