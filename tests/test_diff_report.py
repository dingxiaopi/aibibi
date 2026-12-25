import copy
import json
import tempfile
import unittest
from pathlib import Path

from collector.diff_report import diff, markdown, write

OLD = '2026-12-01T00:00:00+00:00'
NEW = '2026-12-08T00:00:00+00:00'


def row(plan='plus-month', region='us', status='ok', price=19.99, at=OLD, **fields):
    entry = {'app': 'chatgpt', 'plan': plan, 'region': region, 'status': status, 'channel': 'ios',
             'source_url': 'https://apps.apple.com/', 'observed_at': at, 'attempted_at': at}
    if status == 'ok':
        entry.update(price=price, currency=fields.pop('currency', 'USD'), display_price=f'${price}')
    return {**entry, **fields}


def snapshot(prices, at=OLD, **fields):
    return {'collected_at': at,
            'apps': [{'id': 'chatgpt', 'name': 'ChatGPT'}],
            'plans': [{'app': 'chatgpt', 'id': p, 'label': p.title(), 'period': 'month'}
                      for p in ('plus-month', 'go-month', 'pro-month')],
            'regions': [{'code': c, 'name': c.upper()} for c in ('us', 'ph', 'tr', 'jp')],
            'prices': prices, 'failures': [], 'unavailable': [], 'unmatched': {}, **fields}


class DiffReportTests(unittest.TestCase):
    def setUp(self):
        self.previous = snapshot([row(), row(region='ph', price=10), row(region='tr', price=5),
                                  row(plan='go-month', price=8), row(region='jp', price=20)])

    def current(self, changes=(), **fields):
        prices = [{**copy.deepcopy(r), 'observed_at': NEW, 'attempted_at': NEW} for r in self.previous['prices']]
        for index, value in changes:
            prices[index] = value
        return snapshot(prices, NEW, **fields)

    def test_unchanged_snapshot_has_no_anomalies(self):
        report = diff(self.previous, self.current())
        self.assertFalse(report['anomalous'])
        self.assertEqual(report['anomalies'], 0)
        self.assertTrue(all(not rows for rows in report['sections'].values()))

    def test_a_missing_previous_snapshot_is_a_baseline(self):
        report = diff({}, self.current())
        self.assertTrue(report['baseline'])
        self.assertFalse(report['anomalous'])
        self.assertIn('基线', markdown(report))

    def test_a_jumping_exchange_rate_is_an_anomaly_of_its_own(self):
        self.previous['fx'] = {'rates': {'USD': 1, 'CNY': 7.0, 'TRY': 40.0, 'JPY': 150.0}}
        report = diff(self.previous, self.current(fx={'rates': {'USD': 1, 'CNY': 7.1, 'TRY': 4.0, 'EUR': 0.9}}))
        self.assertEqual([(m['currency'], m['pct']) for m in report['sections']['rate_moves']], [('TRY', -90.0)])
        self.assertTrue(report['anomalous'])
        self.assertFalse(report['sections']['price_moves'], 'list prices did not change')
        self.assertIn('TRY：1 美元 = 40.0 → 4.0（-90.0%）', markdown(report))

    def test_price_moves_use_local_prices_and_a_configurable_threshold(self):
        current = self.current([(0, row(price=24.99, at=NEW)), (1, row(region='ph', price=10.5, at=NEW))])
        report = diff(self.previous, current, threshold=0.2)
        moves = report['sections']['price_moves']
        self.assertEqual([(m['region'], m['pct']) for m in moves], [('us', 25.0)])
        self.assertEqual((moves[0]['from_observed_at'], moves[0]['observed_at']), (OLD, NEW))
        self.assertTrue(report['anomalous'])
        report = diff(self.previous, current, threshold=0.04)
        self.assertEqual([m['region'] for m in report['sections']['price_moves']], ['ph', 'us'])
        with self.assertRaises(ValueError):
            diff(self.previous, current, threshold=0)

    def test_exchange_rate_movement_alone_is_not_a_price_move(self):
        current = self.current([(0, {**row(at=NEW), 'cny': 999, 'usd': 999})])
        self.assertEqual(diff(self.previous, current)['sections']['price_moves'], [])

    def test_disappeared_missing_and_review_plans_are_listed_with_reasons(self):
        review = row(region='tr', status='review', at=NEW,
                     candidates=[{'display_price': '₺1'}, {'display_price': '₺2'}])
        current = self.current([(1, row(region='ph', status='missing', at=NEW)), (2, review)],
                               unavailable=[{'app': 'chatgpt', 'region': 'jp', 'checked_at': NEW}])
        current['prices'] = [p for p in current['prices'] if p['region'] != 'jp']
        report = diff(self.previous, current)
        gone = {(d['region'], d['now']) for d in report['sections']['disappeared']}
        self.assertEqual(gone, {('ph', 'missing'), ('jp', 'unavailable')})
        # Previously priced, now ambiguous: listed as a new review, never as a guessed price.
        newly = report['sections']['new_missing']
        self.assertEqual([(n['region'], n['now'], n['candidates']) for n in newly], [('tr', 'review', ['₺1', '₺2'])])
        self.assertTrue(report['anomalous'])

    def test_failed_pages_are_new_failures_not_disappearances(self):
        stale = {**self.previous['prices'][1], 'stale': True, 'attempted_at': NEW, 'error': 'timeout'}
        current = self.current([(1, stale)], failures=[{'app': 'chatgpt', 'region': 'ph', 'channel': 'ios',
                                                       'attempted_at': NEW, 'error': 'timeout'}])
        report = diff(self.previous, current)
        self.assertEqual([(f['region'], f['error']) for f in report['sections']['new_failures']], [('ph', 'timeout')])
        self.assertEqual(report['sections']['disappeared'], [])
        self.assertEqual(report['sections']['price_moves'], [])
        recovered = diff(current, self.current())
        self.assertEqual([r['region'] for r in recovered['sections']['recovered']], ['ph'])
        self.assertFalse(recovered['anomalous'])

    def test_new_plans_regions_and_items_are_informational(self):
        current = self.current(unmatched={'chatgpt': {'ChatGPT Business': ['us']}})
        current['prices'].append(row(plan='pro-month', price=200, at=NEW))
        report = diff(self.previous, current)
        self.assertEqual([(a['plan'], a['was']) for a in report['sections']['appeared']], [('pro-month', 'absent')])
        self.assertEqual(report['sections']['new_items'][0]['name'], 'ChatGPT Business')
        self.assertFalse(report['anomalous'])

    def test_removed_plans_and_currency_changes_are_anomalies(self):
        current = self.current([(0, row(price=19.99, currency='EUR', at=NEW))])
        current['plans'] = [p for p in current['plans'] if p['id'] != 'go-month']
        current['prices'] = [p for p in current['prices'] if p['plan'] != 'go-month']
        report = diff(self.previous, current)
        self.assertEqual([p['plan'] for p in report['sections']['plans_removed']], ['go-month'])
        self.assertEqual(report['sections']['disappeared'], [])  # listed once, as a removed plan
        self.assertEqual(report['sections']['currency_changes'][0]['to_currency'], 'EUR')
        self.assertEqual(report['anomalies'], 2)

    def test_writes_json_and_markdown(self):
        report = diff(self.previous, self.current([(0, row(price=29.99, at=NEW))]))
        with tempfile.TemporaryDirectory() as tmp:
            write(report, tmp)
            self.assertEqual(json.loads((Path(tmp) / 'diff.json').read_text())['anomalies'], 1)
            text = (Path(tmp) / 'diff.md').read_text()
        self.assertIn('涨跌超过阈值的价格（1）', text)
        self.assertIn('$19.99 → $29.99（+50.0%', text)


if __name__ == '__main__':
    unittest.main()
