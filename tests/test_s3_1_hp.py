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

    def test_rejects_an_hp_source_for_another_season_or_lineup(self):
        original = generate_s3_1.read
        for change in ({'seasonId':'s2-phase3'}, {'towerId':16}, {'bossOrder':['燎照之骑']*5}):
            def read(name):
                data = original(name)
                return {**data, **change} if name == 'data/s3_1_hp_source.json' else data
            with self.subTest(change=change), patch.object(generate_s3_1, 'read', read), self.assertRaises(ValueError):
                generate_s3_1.build()
