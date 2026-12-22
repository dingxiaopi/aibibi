import copy
import io
import json
import os
from pathlib import Path
import sys
import tempfile
from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from collector.official_actions import (assess, failed_regions, held, known_gaps, main, publish, repeated_gaps, run,
                                       scope_for)
from collector.official_prices import APPS, REGIONS


class OfficialActionsTests(unittest.TestCase):
    def setUp(self):
        self.started = datetime.now(timezone.utc).replace(microsecond=0)
        self.scope = {('chatgpt', 'us'), ('chatgpt', 'ph')}
        self.rows = [{'app': a, 'region': r, 'status': 'ok',
                      'observed_at': self.started.isoformat()} for a, r in sorted(self.scope)]

    def test_retained_unrelated_and_failed_prices_do_not_pass(self):
        old = (self.started - timedelta(days=1)).isoformat()
        result = {'prices': [{**r, 'observed_at': old} for r in self.rows], 'failures': []}
        result['prices'].append({**self.rows[0], 'app': 'gemini'})
        self.assertFalse(assess(result, self.scope, self.started)['accepted'])
        result['prices'] = copy.deepcopy(self.rows)
        result['failures'] = [{'app': 'chatgpt', 'region': 'ph', 'error': '403'}]
        report = assess(result, self.scope, self.started)
        self.assertFalse(report['accepted'])
        self.assertEqual(report['successful_sources'], 1)

    def test_each_app_must_pass_its_own_threshold(self):
        scope = {('claude', str(i)) for i in range(10)} | self.scope
        rows = [{**self.rows[0], 'app': 'claude', 'region': str(i)} for i in range(10)]
        report = assess({'prices': rows, 'failures': []}, scope, self.started)
        self.assertFalse(report['accepted'])  # 10/12 overall cannot conceal 0/2 chatgpt
        report = assess({'prices': self.rows, 'failures': []}, self.scope, self.started)
        self.assertTrue(report['accepted'])

    def test_a_fresh_not_listed_answer_counts_as_checked(self):
        result = {'prices': self.rows[:1], 'failures': [],
                  'unavailable': [{'app': 'chatgpt', 'region': 'us', 'checked_at': self.started.isoformat()}]}
        self.assertTrue(assess(result, self.scope, self.started)['accepted'])
        old = (self.started - timedelta(days=1)).isoformat()
        result['unavailable'][0]['checked_at'] = old
        self.assertFalse(assess(result, self.scope, self.started)['accepted'])

    def test_stale_missing_invalid_and_future_observations_are_not_fresh(self):
        for fields in [{'stale': True}, {'status': 'missing'}, {'observed_at': 'invalid'},
                       {'observed_at': (self.started + timedelta(hours=1)).isoformat()}]:
            with self.subTest(fields=fields):
                report = assess({'prices': [{**r, **fields} for r in self.rows], 'failures': []}, self.scope, self.started)
                self.assertFalse(report['accepted'])

    def test_scope_covers_every_app_and_region_and_run_refreshes_once(self):
        self.assertEqual(len(scope_for(REGIONS)), len(APPS) * len(REGIONS))
        with patch('collector.official_actions.refresh', return_value={'done': True}) as refresh:
            self.assertEqual(run({'old': True}, REGIONS[:2]), {'done': True})
        self.assertEqual(refresh.call_args.args[0], {'old': True})
        self.assertEqual(refresh.call_args.kwargs['regions'], REGIONS[:2])

    def test_publish_sends_the_snapshot_to_the_collector_endpoint_only(self):
        token = 't' * 32
        for target in ['http://site.test', 'https://user@site.test', 'https://site.test/api', '']:
            with self.subTest(target=target), self.assertRaises(ValueError):
                publish({}, target, token)
        with self.assertRaises(ValueError):
            publish({}, 'https://site.test', 'short')
        response = io.BytesIO(b'{"ok": true, "changed": true}')
        with patch('collector.official_actions.urlopen', return_value=response) as urlopen:
            self.assertEqual(publish({'collected_at': '2026-11-11'}, 'https://site.test/', token),
                             {'ok': True, 'changed': True})
        request = urlopen.call_args.args[0]
        self.assertEqual((request.full_url, request.get_method()), ('https://site.test/api/collector/official', 'PUT'))
        self.assertEqual(request.get_header('Authorization'), f'Bearer {token}')
        self.assertEqual(json.loads(request.data), {'collected_at': '2026-11-11'})
        refused = HTTPError('https://site.test', 409, 'Conflict', {}, io.BytesIO('快照早于线上版本'.encode()))
        with patch('collector.official_actions.urlopen', side_effect=refused), \
                self.assertRaisesRegex(RuntimeError, '409 快照早于线上版本'):
            publish({}, 'https://site.test', token)


    def test_hold_only_when_enabled_accepted_and_anomalous(self):
        report = {'accepted': True, 'diff': {'anomalous': True}}
        self.assertTrue(held(report, True))
        self.assertFalse(held(report, False))  # default: publish as before
        self.assertFalse(held({**report, 'accepted': False}, True))
        self.assertFalse(held({'accepted': True, 'diff': {'anomalous': False}}, True))

    def test_failed_keyword_selects_the_regions_that_failed_last_time(self):
        previous = {'failures': [{'app': 'chatgpt', 'region': 'tr'}, {'app': 'claude', 'region': 'zz'},
                                 {'app': 'claude', 'region': 'ph', 'channel': 'web'}]}
        self.assertEqual(failed_regions(previous), {'tr'})


def candidate(previous, started):
    """The previous snapshot re-observed now, with the US Plus price raised by half."""
    stamp = started.isoformat()
    prices = [{**p, 'observed_at': stamp, 'attempted_at': stamp, 'stale': False} for p in previous['prices']]
    for p in prices:
        if (p['app'], p['plan'], p['region']) == ('chatgpt', 'plus-month', 'us'):
            p.update(price=p['price'] * 1.5, display_price='raised')
    return {**previous, 'collected_at': stamp, 'prices': prices}


class ActionsMainTests(unittest.TestCase):
    def collect(self, env, previous):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / 'previous.json').write_text(json.dumps(previous))
            out = tmp / 'github-output'
            started = datetime.now(timezone.utc).replace(microsecond=0)
            argv = ['official_actions', '--mode', 'collect', '--regions', 'us',
                    '--previous', str(tmp / 'previous.json'), '--output-dir', str(tmp / 'out')]
            fake = lambda prev, regions, **kw: candidate(prev, started)
            with patch.object(sys, 'argv', argv), patch.dict(os.environ, {**env, 'GITHUB_OUTPUT': str(out)}), \
                    patch('collector.official_actions.run', side_effect=fake), \
                    patch('collector.official_actions.fx_rates', return_value={}), \
                    patch('sys.stdout', new=io.StringIO()):
                code = main()
            report = json.loads((tmp / 'out/report.json').read_text())
            return code, report, out.read_text(), (tmp / 'out/diff.md').read_text()

    def setUp(self):
        # Fixed fixture: each app's featured plan priced in the US, a week ago.
        old = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(timespec='seconds')
        self.previous = {
            'schema_version': 2, 'collected_at': old,
            'apps': [{'id': a['id'], 'name': a['name']} for a in APPS],
            'plans': [{'app': a['id'], 'id': a['featured'], 'label': a['featured'], 'period': 'month'} for a in APPS],
            'regions': [{'code': 'us', 'name': '美国', 'currency': 'USD'}],
            'prices': [{'app': a['id'], 'plan': a['featured'], 'region': 'us', 'status': 'ok', 'channel': 'ios',
                        'price': 20.0, 'currency': 'USD', 'display_price': '$20.00', 'observed_at': old,
                        'source_url': 'https://apps.apple.com/us/app/x/id1'} for a in APPS],
            'failures': [], 'unavailable': [], 'unmatched': {},
        }

    def test_collect_writes_the_difference_report_and_publishes_by_default(self):
        env = {'OFFICIAL_HOLD_ON_ANOMALY': '', 'OFFICIAL_DIFF_THRESHOLD': ''}
        code, report, output, text = self.collect(env, self.previous)
        self.assertEqual(code, 0)
        self.assertTrue(report['accepted'])
        self.assertTrue(report['diff']['anomalous'])
        self.assertEqual(report['diff']['counts']['price_moves'], 1)
        self.assertFalse(report['held'])
        self.assertIn('held=false', output)
        self.assertIn('+50.0%', text)

    def test_collect_holds_an_anomalous_run_when_asked(self):
        env = {'OFFICIAL_HOLD_ON_ANOMALY': 'true', 'OFFICIAL_DIFF_THRESHOLD': '0.6'}
        code, report, output, _ = self.collect(env, self.previous)
        self.assertEqual((code, report['held'], report['diff']['threshold']), (0, False, 0.6))
        env['OFFICIAL_DIFF_THRESHOLD'] = '0.3'
        code, report, output, _ = self.collect(env, self.previous)
        self.assertEqual((code, report['held']), (0, True))
        self.assertIn('held=true', output)


NO_LIST = '页面没有应用内购买列表'


class KnownGapTests(unittest.TestCase):
    def setUp(self):
        self.started = datetime.now(timezone.utc).replace(microsecond=0)
        self.stamp = self.started.isoformat()
        self.scope = {(a, r) for a in ('chatgpt', 'poe') for r in ('us', 'ph')}
        self.previous = {
            'failures': [{'app': 'poe', 'region': 'ph', 'channel': 'ios', 'error': NO_LIST},
                         {'app': 'claude', 'region': 'ph', 'channel': 'web', 'error': 'web'}],
            'prices': [{'app': 'chatgpt', 'region': 'ph', 'plan': p, 'status': 'missing', 'channel': 'ios'}
                       for p in ('plus-month', 'pro-month')]
                      + [{'app': 'poe', 'region': 'us', 'plan': 'x', 'status': 'ok', 'channel': 'ios'},
                         {'app': 'poe', 'region': 'us', 'plan': 'y', 'status': 'missing', 'channel': 'ios'}],
        }

    def result(self, failures=(), ph_status='missing'):
        prices = [{'app': a, 'region': 'us', 'plan': 'x', 'status': 'ok', 'observed_at': self.stamp}
                  for a in ('chatgpt', 'poe')]
        prices += [{'app': 'chatgpt', 'region': 'ph', 'plan': p, 'status': ph_status, 'observed_at': self.stamp}
                   for p in ('plus-month', 'pro-month')]
        return {'prices': prices, 'failures': list(failures), 'unavailable': []}

    def test_known_gaps_are_failed_pages_and_pages_where_every_plan_was_missing(self):
        self.assertEqual(known_gaps(self.previous), {('poe', 'ph'): NO_LIST, ('chatgpt', 'ph'): 'missing'})
        self.assertEqual(known_gaps({}), {})

    def test_only_the_same_page_failing_for_the_same_reason_is_excused(self):
        gaps = known_gaps(self.previous)
        again = self.result([{'app': 'poe', 'region': 'ph', 'error': NO_LIST}])
        self.assertEqual(repeated_gaps(again, self.scope, gaps, self.started), {('poe', 'ph'), ('chatgpt', 'ph')})
        other = self.result([{'app': 'poe', 'region': 'ph', 'error': 'HTTP Error 403: Forbidden'}], ph_status='ok')
        self.assertEqual(repeated_gaps(other, self.scope, gaps, self.started), set())
        moved = self.result([{'app': 'poe', 'region': 'us', 'error': NO_LIST}])
        self.assertEqual(repeated_gaps(moved, self.scope, gaps, self.started), {('chatgpt', 'ph')})
        self.assertEqual(repeated_gaps(again, {('poe', 'us')}, gaps, self.started), set())

    def test_excused_pages_leave_the_gate_but_new_failures_still_fail_it(self):
        failure = {'app': 'poe', 'region': 'ph', 'error': NO_LIST}
        result = self.result([failure], ph_status='ok')
        self.assertFalse(assess(result, self.scope, self.started)['accepted'])
        report = assess(result, self.scope, self.started, {('poe', 'ph')})
        self.assertTrue(report['accepted'])
        self.assertEqual(report['known_failures'], [{'app': 'poe', 'region': 'ph'}])
        self.assertEqual((report['successful_sources'], report['requested_sources']), (3, 3))
        broken = self.result([failure, {'app': 'chatgpt', 'region': 'us', 'error': 'timed out'}], ph_status='ok')
        broken['prices'] = [r for r in broken['prices'] if (r['app'], r['region']) != ('chatgpt', 'us')]
        self.assertFalse(assess(broken, self.scope, self.started, {('poe', 'ph')})['accepted'])


class ProbeMainTests(unittest.TestCase):
    """Probe us,ph against a previous snapshot that already records Poe without an in-app list in ph."""

    def setUp(self):
        old = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(timespec='seconds')
        rows = [{'app': a['id'], 'plan': a['featured'], 'region': r, 'status': 'ok', 'channel': 'ios',
                 'price': 20.0, 'currency': 'USD', 'display_price': '$20.00', 'observed_at': old,
                 'source_url': 'https://apps.apple.com/x'} for a in APPS for r in ('us', 'ph')
                if (a['id'], r) != ('poe', 'ph')]
        self.previous = {
            'schema_version': 2, 'collected_at': old,
            'apps': [{'id': a['id'], 'name': a['name']} for a in APPS],
            'plans': [{'app': a['id'], 'id': a['featured'], 'label': a['featured'], 'period': 'month'} for a in APPS],
            'regions': [{'code': 'us', 'name': '美国', 'currency': 'USD'}, {'code': 'ph', 'name': '菲律宾', 'currency': 'USD'}],
            'prices': rows, 'unavailable': [], 'unmatched': {},
            'failures': [{'app': 'poe', 'region': 'ph', 'channel': 'ios', 'error': NO_LIST,
                          'attempted_at': old, 'source_url': 'https://apps.apple.com/ph/app/x'}],
        }

    def probe(self, failures, mode='probe'):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / 'previous.json').write_text(json.dumps(self.previous))

            def fake(prev, regions, **kw):
                # Taken during the run: a time from before main() started counts as not refreshed.
                stamp = datetime.now(timezone.utc).isoformat(timespec='seconds')
                broken = {(f['app'], f['region']) for f in failures}
                prices = [{**p, 'observed_at': stamp, 'stale': False} for p in prev['prices']
                          if (p['app'], p['region']) not in broken]
                return {**prev, 'collected_at': stamp, 'prices': prices,
                        'failures': [{**f, 'channel': 'ios', 'attempted_at': stamp} for f in failures]}

            argv = ['official_actions', '--mode', mode, '--regions', 'us,ph',
                    '--previous', str(tmp / 'previous.json'), '--output-dir', str(tmp / 'out')]
            stdout = io.StringIO()
            with patch.object(sys, 'argv', argv), patch.dict(os.environ, {'GITHUB_OUTPUT': '', 'GITHUB_STEP_SUMMARY': ''}), \
                    patch('collector.official_actions.run', side_effect=fake), \
                    patch('collector.official_actions.fx_rates', return_value={'rates': {'USD': 1, 'CNY': 7}}), \
                    patch('sys.stdout', new=stdout):
                code = main()
            self.snapshot = json.loads((tmp / 'out/snapshot.json').read_text())
            return code, json.loads((tmp / 'out/report.json').read_text()), stdout.getvalue()

    def test_probe_passes_when_poe_ph_fails_as_already_recorded(self):
        code, report, summary = self.probe([{'app': 'poe', 'region': 'ph', 'error': NO_LIST}])
        self.assertEqual(code, 0)
        self.assertEqual(report['known_failures'], [{'app': 'poe', 'region': 'ph'}])
        self.assertIn('poe/ph', summary)

    def test_probe_still_fails_on_a_new_reason_or_a_new_page(self):
        code, report, _ = self.probe([{'app': 'poe', 'region': 'ph', 'error': 'HTTP Error 403: Forbidden'}])
        self.assertEqual(code, 1)
        self.assertNotIn('known_failures', report)
        code, _, _ = self.probe([{'app': 'poe', 'region': 'ph', 'error': NO_LIST},
                                 {'app': 'chatgpt', 'region': 'ph', 'error': NO_LIST}])
        self.assertEqual(code, 1)

    def test_collect_updates_passing_apps_and_keeps_the_failed_one(self):
        # Exchange rates moved since the previous snapshot; the old price and time must not.
        code, report, summary = self.probe([{'app': 'poe', 'region': 'us', 'error': 'timed out'}], mode='collect')
        self.assertEqual((code, report['accepted'], report['kept_apps']), (0, True, ['poe']))
        self.assertNotIn('known_failures', report)  # only a probe excuses recorded gaps
        self.assertIn('previous observations kept: poe', summary)
        old = self.previous['prices'][0]['observed_at']
        poe = [p for p in self.snapshot['prices'] if p['app'] == 'poe']
        self.assertEqual([(p['region'], p['observed_at'], p['price'], p['cny']) for p in poe], [('us', old, 20.0, 140.0)])
        self.assertFalse(poe[0].get('stale'))
        others = [p for p in self.snapshot['prices'] if p['app'] != 'poe']
        self.assertEqual(len(others), 2 * (len(APPS) - 1))
        self.assertTrue(all(p['observed_at'] > old for p in others))
        self.assertEqual([(f['app'], f['region'], f['error']) for f in self.snapshot['failures']], [('poe', 'ph', NO_LIST)])

    def test_collect_fails_when_no_app_passes(self):
        broken = [{'app': a['id'], 'region': 'us', 'error': 'timed out'} for a in APPS]
        code, report, _ = self.probe(broken, mode='collect')
        self.assertEqual((code, report['accepted']), (1, False))
        self.assertNotIn('kept_apps', report)


if __name__ == '__main__':
    unittest.main()
