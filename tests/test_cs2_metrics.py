import unittest

from tools.cs2_metrics import player_round_metrics


class Cs2RoundMetricTests(unittest.TestCase):
    def test_round_metrics_cover_kast_headshots_and_both_trade_directions(self):
        player = '76561198000000001'
        teammate = '76561198000000002'
        enemy = '76561198000000003'
        second_enemy = '76561198000000004'
        events = [
            {'tick': 100, 'steamid': player, 'attacker_steamid': enemy},
            {'tick': 220, 'steamid': enemy, 'attacker_steamid': teammate},
            {'tick': 500, 'steamid': teammate, 'attacker_steamid': second_enemy},
            {'tick': 620, 'steamid': second_enemy, 'attacker_steamid': player, 'headshot': True},
            {'tick': 700, 'steamid': enemy, 'attacker_steamid': teammate, 'assister_steamid': player},
        ]
        self.assertEqual(player_round_metrics(events, player, [teammate]), {
            'kills': 1,
            'headshot_kills': 1,
            'assists': 1,
            'survived': False,
            'traded': True,
            'trade_kills': 1,
        })

    def test_player_without_a_death_survives_the_round(self):
        player = '76561198000000001'
        self.assertEqual(player_round_metrics([], player, []), {
            'kills': 0,
            'headshot_kills': 0,
            'assists': 0,
            'survived': True,
            'traded': False,
            'trade_kills': 0,
        })


if __name__ == '__main__':
    unittest.main()
