from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
import io
import json
from pathlib import Path
import re
import tempfile
import unittest

from collector import freshness

NOW = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)


def row(app, days_ago, **changes):
    return {'app': app, 'plan': 'p', 'region': 'us', 'status': 'ok',
            'observed_at': (NOW - timedelta(days=days_ago)).isoformat(), **changes}


SNAPSHOT = {
    'collected_at': NOW.isoformat(),
    'apps': [{'id': i} for i in ('old', 'soon', 'new', 'none')],
    'prices': [row('old', 8), row('soon', 6), row('soon', 9), row('new', 1),
               row('none', 0, status='missing'), row('old', 0, channel='web')],
}


class FreshnessTest(unittest.TestCase):
    def test_state_follows_the_newest_successful_store_read(self):
        rows = freshness.assess(freshness.from_snapshot(SNAPSHOT), NOW, 2)
        self.assertEqual([(r['app'], r['state']) for r in rows],
                         [('none', 'never'), ('old', 'expired'), ('soon', 'due'), ('new', 'ok')])

    def test_a_site_response_is_judged_the_same_way(self):
        newest = freshness.from_apps({'apps': [{'id': 'a', 'observed_at': '2026-12-09T12:00:00Z'},
                                               {'id': 'b', 'observed_at': None}]})
        self.assertEqual({r['app']: r['state'] for r in freshness.assess(newest, NOW, 2)}, {'a': 'ok', 'b': 'never'})

    def test_exit_code_and_command_name_the_due_apps(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'snapshot.json'
            path.write_text(json.dumps(SNAPSHOT))
            out = io.StringIO()
            with redirect_stdout(out):
                self.assertEqual(freshness.main(['--snapshot', str(path)], NOW), 1)
            self.assertIn('--apps none,old,soon', out.getvalue())
            path.write_text(json.dumps({**SNAPSHOT, 'apps': [{'id': 'new'}]}))
            with redirect_stdout(io.StringIO()):
                self.assertEqual(freshness.main(['--snapshot', str(path)], NOW), 0)

    def test_the_limit_matches_the_site(self):
        source = (Path(__file__).parents[1] / 'cloudflare/shared/app-prices.ts').read_text()
        self.assertEqual(int(re.search(r'STALE_DAYS = (\d+)', source)[1]), freshness.STALE_DAYS)

    def test_only_a_plain_site_origin_is_read(self):
        for bad in ('file:///etc/passwd', 'https://u:p@example.com', 'https://example.com/x'):
            with self.assertRaises(ValueError):
                freshness.fetch_apps(bad)


if __name__ == '__main__':
    unittest.main()
