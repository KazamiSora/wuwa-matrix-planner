import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import generate_s3_1


class S31SourceTests(unittest.TestCase):
    def test_committed_season_matches_independent_generator(self):
        actual = generate_s3_1.build()
        self.assertEqual(actual, json.loads((ROOT / 'config/seasons/s3-1.json').read_text(encoding='utf-8')))
        self.assertEqual(actual['scoring']['sourceData'], 'data/s3_1_hp_source.json')
        self.assertEqual(actual['scoring']['basedOnSeason'], 's3-phase1')

    def test_all_workbook_hp_cells_and_the_first_extrapolated_round(self):
        source = generate_s3_1.read('data/s3_1_hp_source.json')
        waves = generate_s3_1.build()['scoring']['waves']
        self.assertEqual([w['maxHp'] for w in waves[:50]], [v for row in source['roundHp'] for v in row])
        self.assertEqual([w['fullPoints'] for w in waves[:50]], [v for row in source['roundPoints'] for v in row])
        for i,w in enumerate(waves[:50], 2):
            self.assertEqual((w['hpSourceCell'], w['sourceCell']), (f'C{i}', f'E{i}'))
        for w in waves[50:]:
            chest = w['position'] == 5
            points = (w['maxHp'] * (11 if chest else 10) + 4800) // 9600
            self.assertEqual(w['fullPoints'], points + (1000 if chest else 0))
        self.assertEqual(waves[24]['maxHp'], 34900241)  # 34,900,240.5 rounds up.
        self.assertEqual(waves[50]['maxHp'], 65147116)
        self.assertEqual(waves[-1]['maxHp'], 180317909)
        self.assertTrue(all(w['inferred'] == (w['round'] >= 4) for w in waves))

    def test_rejects_an_hp_source_for_another_season_or_lineup(self):
        original = generate_s3_1.read
        for change in ({'roundPoints': [[0]*5]*10}, {'roundPoints': []}, {'seasonId':'s2-phase3'}, {'towerId':16}, {'bossOrder':['燎照之骑']*5}):
            def read(name):
                data = original(name)
                return {**data, **change} if name == 'data/s3_1_hp_source.json' else data
            with self.subTest(change=change), patch.object(generate_s3_1, 'read', read), self.assertRaises(ValueError):
                generate_s3_1.build()
