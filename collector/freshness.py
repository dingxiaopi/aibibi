"""When each app's prices leave the rankings, so a manual collection is not forgotten.

Reads a snapshot file or a site's public /api/apps; it never visits the
App Store and changes nothing. The exit code is 1 when an app is due, so a
reminder of any kind can be built on it.

    python3 -m collector.freshness
    python3 -m collector.freshness --url https://example.com --days 3
"""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from .official_prices import OUTPUT

# Same limit as STALE_DAYS in cloudflare/shared/app-prices.ts.
STALE_DAYS = 7


def moment(stamp):
    try:
        value = datetime.fromisoformat((stamp or '').replace('Z', '+00:00'))
    except (TypeError, ValueError):
        return None
    return value if value.tzinfo else None


def from_snapshot(snapshot):
    """The newest successful observation of each app; None when it has none."""
    newest = {app['id']: None for app in snapshot['apps']}
    for row in snapshot['prices']:
        if row.get('status') != 'ok' or row.get('channel', 'ios') != 'ios' or row['app'] not in newest:
            continue
        at = moment(row.get('observed_at') or snapshot.get('collected_at'))
        if at and (newest[row['app']] is None or at > newest[row['app']]):
            newest[row['app']] = at
    return newest


def from_apps(response):
    """The same from a site's /api/apps."""
    return {app['id']: moment(app.get('observed_at')) for app in response['apps']}


def assess(newest, now, days):
    """Each app's state: expired, due (within `days`), ok or never read; soonest first."""
    rows = []
    for app, at in newest.items():
        expires = at + timedelta(days=STALE_DAYS) if at else None
        state = 'never' if not at else 'expired' if expires < now else \
            'due' if expires - now <= timedelta(days=days) else 'ok'
        rows.append({'app': app, 'observed_at': at, 'expires_at': expires, 'state': state})
    first = datetime.min.replace(tzinfo=timezone.utc)
    return sorted(rows, key=lambda r: (r['expires_at'] or first, r['app']))


def fetch_apps(site):
    url = urlsplit(site)
    if url.scheme not in ('http', 'https') or not url.hostname or url.username or url.path not in ('', '/'):
        raise ValueError('--url must be a site origin')
    request = Request(site.rstrip('/') + '/api/apps', headers={'User-Agent': 'aibibi-freshness/1.0'})
    with urlopen(request, timeout=30) as response:
        return json.loads(response.read())


NAMES = {'expired': '已过期', 'due': '快过期', 'ok': '有效', 'never': '没有价格'}


def main(argv=None, now=None):
    parser = argparse.ArgumentParser(description='列出每款应用的价格什么时候退出排行')
    parser.add_argument('--snapshot', type=Path, default=OUTPUT, help='价格快照文件，默认是仓库自带的快照')
    parser.add_argument('--url', help='改为检查一个网站的公开接口，如 https://example.com')
    parser.add_argument('--days', type=float, default=2, help='提前几天提醒，默认 2')
    args = parser.parse_args(argv)
    newest = from_apps(fetch_apps(args.url)) if args.url else from_snapshot(json.loads(args.snapshot.read_text()))
    rows = assess(newest, now or datetime.now(timezone.utc), args.days)
    for row in rows:
        seen = row['observed_at'].astimezone(timezone.utc).strftime('%Y-%m-%d %H:%M UTC') if row['observed_at'] else '—'
        until = row['expires_at'].astimezone(timezone.utc).strftime('%Y-%m-%d %H:%M UTC') if row['expires_at'] else '—'
        print(f"{NAMES[row['state']]}\t{row['app']}\t最后看到 {seen}\t有效至 {until}")
    due = [row['app'] for row in rows if row['state'] != 'ok']
    if due:
        print(f"\n需要采集：python3 -m collector.official_prices --apps {','.join(due)}")
    return 1 if due else 0


if __name__ == '__main__':
    sys.exit(main())
