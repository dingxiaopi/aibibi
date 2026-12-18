"""config/plan-tiers.json places every registered plan in one comparison tier."""
import json
import unittest
from pathlib import Path

from scripts.export_public import included

ROOT = Path(__file__).resolve().parents[1]
TIERS = ROOT / 'config' / 'plan-tiers.json'
REGISTRY = ROOT / 'config' / 'app-store.json'


class PlanTiersTest(unittest.TestCase):
    def setUp(self):
        self.tiers = json.loads(TIERS.read_text(encoding='utf-8'))
        self.registry = json.loads(REGISTRY.read_text(encoding='utf-8'))

    def test_tiers_are_unique_with_one_default(self):
        ids = [t['id'] for t in self.tiers['tiers']]
        self.assertEqual(ids, ['entry', 'main', 'top'])
        self.assertTrue(all(t['name'] and t['summary'] for t in self.tiers['tiers']))
        self.assertEqual([t['id'] for t in self.tiers['tiers'] if t.get('default')], ['main'])

    def test_every_registered_plan_is_placed_once_in_a_known_tier(self):
        ids = {t['id'] for t in self.tiers['tiers']}
        placed = [(p['app'], p['plan']) for p in self.tiers['plans']]
        registered = {(p['app'], p['id']) for p in self.registry['plans']}
        self.assertEqual(len(placed), len(set(placed)), 'a plan is placed twice')
        self.assertTrue(all(p['tier'] in ids for p in self.tiers['plans']))
        self.assertEqual(set(placed) - registered, set(), 'placed plans missing from config/app-store.json')
        self.assertEqual(registered - set(placed), set(), 'registered plans missing from config/plan-tiers.json')

    def test_tier_config_is_part_of_the_public_export(self):
        self.assertTrue(included(Path('config/plan-tiers.json')))


if __name__ == '__main__':
    unittest.main()
