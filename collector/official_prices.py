#!/usr/bin/env python3
"""Collect App Store subscription prices for the configured AI apps. Python stdlib only.

Reads the public App Store product page of each app in each storefront, takes the
embedded in-app purchase list ("addOns"), and matches it to known plans. A plan
that is missing or ambiguous is recorded as such; no price is ever guessed.
Apps, plans and regions are configured in config/app-store.json.

    python3 -m collector.official_prices            # writes cloudflare/shared/official-prices.json
    python3 -m collector.official_prices --dry-run  # prints a summary only
"""
import argparse
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'config/app-store.json'
OUTPUT = ROOT / 'cloudflare/shared/official-prices.json'
FX_URL = 'https://open.er-api.com/v6/latest/USD'
USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)'
SOURCE = 'App Store 公开商品页的应用内购买价格'
RETRY_PAUSE = 3
# Attempts per page; the pause doubles after each failure (3 s, then 6 s).
ATTEMPTS = 3
# Pages that still fail are read once more after the pass, after this cooldown,
# as long as there are few enough of them to fit the run's time budget.
RECHECK_PAUSE = 30
RECHECK_LIMIT = 40


def valid_tax(tax):
    """Optional rule for a tax-exclusive storefront: a note, an https source and an optional rate range."""
    if tax is None:
        return True
    if not isinstance(tax, dict) or tax.get('included') is not False:
        return False
    if not isinstance(tax.get('note'), str) or not str(tax.get('source', '')).startswith('https://'):
        return False
    low, high = tax.get('min'), tax.get('max')
    if low is None and high is None:
        return True
    return all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (low, high)) and 0 <= low <= high < 1


def load_config(path=CONFIG):
    """Apps, plans (name/offer are regexes on the item name and offerName), excluded items and storefronts."""
    data = json.loads(Path(path).read_text())
    apps, regions = {a['id'] for a in data['apps']}, set()
    for region in data['regions']:
        if region['code'] in regions or not region['storefront'].isdigit() or not valid_tax(region.get('tax')):
            raise ValueError(f"地区配置无效：{region['code']}")
        regions.add(region['code'])
    plans = set()
    for plan in data['plans']:
        key = (plan['app'], plan['id'])
        if plan['app'] not in apps or key in plans or plan['period'] not in ('month', 'year'):
            raise ValueError(f'套餐配置无效：{plan["app"]}/{plan["id"]}')
        re.compile(plan['name']), re.compile(plan['offer'])
        plans.add(key)
    for app in data['apps']:
        if (app['id'], app.get('featured')) not in plans:
            raise ValueError(f"主推套餐配置无效：{app['id']}")
    return data['apps'], data['plans'], data['not_plans'], data['regions']


APPS, PLANS, NOT_PLANS, REGIONS = load_config()


class NotAvailable(Exception):
    """The App Store says this app is not offered in this storefront."""


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def fetch(url, headers=None, timeout=25):
    request = Request(url, headers={'User-Agent': USER_AGENT, 'Accept-Language': 'en-US', **(headers or {})})
    with urlopen(request, timeout=timeout) as response:
        return response.geturl(), response.read().decode('utf-8', 'replace')


def store_url(app, region):
    return f"https://apps.apple.com/{region['code']}/app/{app['slug']}/id{app['app_store_id']}"


def parse_add_ons(html, app, region, final_url):
    """Return [{name, display_price, price, offer}] for this app, or raise if the page is not the expected one."""
    if '<string>itemNotAvailable</string>' in html:
        raise NotAvailable('该地区 App Store 未上架')
    if f"apps.apple.com/{region['code']}/app/" not in final_url or region['storefront'] not in html:
        raise ValueError('App Store 返回了其他地区或页面')
    start = html.find('"addOns":')
    if start < 0:
        raise ValueError('页面没有应用内购买列表')
    items, _ = json.JSONDecoder().raw_decode(html, start + len('"addOns":'))
    result = []
    for item in items:
        params = dict(parse_qsl(str(item.get('buyParams', ''))))
        if params.get('appAdamId') != app['app_store_id']:
            continue
        milli = params.get('price', '')
        if not milli.isdigit() or int(milli) <= 0:
            continue
        result.append({'name': str(item.get('name', '')).strip(), 'display_price': str(item.get('price', '')).strip(),
                       'price': int(milli) / 1000, 'offer': params.get('offerName', '')})
    if not result:
        raise ValueError('应用内购买列表为空或不属于该应用')
    return result


def match_plan(plan, items):
    """One price per plan: identical duplicates are fine, differing candidates need review."""
    found = [i for i in items if re.search(plan['name'], i['name']) and re.search(plan['offer'], i['offer'])]
    if not found:
        return 'missing', None, []
    prices = {i['price'] for i in found}
    if len(prices) > 1:
        return 'review', None, found
    return 'ok', found[0], found


def fx_rates():
    _, body = fetch(FX_URL)
    data = json.loads(body)
    if data.get('result') != 'success':
        raise ValueError('汇率接口返回失败')
    needed = {'CNY'} | {r['currency'] for r in REGIONS}
    rates = {k: float(v) for k, v in data['rates'].items() if k in needed}
    missing = needed - set(rates)
    if missing:
        raise ValueError('汇率缺少币种：' + ','.join(sorted(missing)))
    return {'source': 'open.er-api.com', 'base': 'USD', 'updated_at': data.get('time_last_update_utc'), 'rates': rates}


def convert(price, currency, fx, to):
    return round(price / fx['rates'][currency] * fx['rates'][to], 2)


def unmatched(plans, items):
    """Item names no plan or NOT_PLANS pattern covers, e.g. a renamed or newly launched tier."""
    return {i['name'] for i in items
            if not any(re.search(p['name'], i['name']) for p in plans)
            and not any(re.search(x, i['name']) for x in NOT_PLANS)}


def backoff(attempt):
    """Pause before retry number attempt + 1: RETRY_PAUSE, doubled after every further failure."""
    return RETRY_PAUSE * 2 ** attempt


def read_page(fetch_page, app, region, pause, attempts=ATTEMPTS):
    """Transient errors are retried with exponential backoff; an explicit "not available" answer is final."""
    url = store_url(app, region)
    for attempt in range(attempts):
        try:
            final_url, html = fetch_page(url, {'x-apple-store-front': region['storefront'] + ',29'})
            return parse_add_ons(html, app, region, final_url)
        except NotAvailable:
            raise
        except Exception:
            if attempt + 1 == attempts:
                raise
            pause(backoff(attempt))


def collect(fetch_page=fetch, fx=None, pause=time.sleep, progress=None, apps=None, regions=None):
    """Fresh observations only: prices, failed pages, unlisted storefronts and unknown in-app items.

    Pages that fail every attempt are re-read once at the end of the pass, so a short
    outage of one storefront does not cost it a whole run.
    """
    fx = fx or fx_rates()
    prices, failures, unavailable, unknown = [], [], [], {}
    stamp = now()

    def check(app, region, attempts=ATTEMPTS):
        """Record one page; return the failure entry when it could not be read."""
        plans = [p for p in PLANS if p['app'] == app['id']]
        url = store_url(app, region)
        key = {'app': app['id'], 'region': region['code']}
        try:
            items = read_page(fetch_page, app, region, pause, attempts)
        except NotAvailable:
            unavailable.append({**key, 'source_url': url, 'checked_at': stamp})
            if progress:
                progress(app['id'], region['code'], 'unavailable')
            pause(1)
            return None
        except Exception as error:  # one failed page must not drop the other regions
            if progress:
                progress(app['id'], region['code'], 'failed')
            return {**key, 'channel': 'ios', 'source_url': url, 'attempted_at': stamp, 'error': str(error)[:200]}
        for name in unmatched(plans, items):
            unknown.setdefault(app['id'], {}).setdefault(name, []).append(region['code'])
        for plan in plans:
            status, item, candidates = match_plan(plan, items)
            row = {**key, 'plan': plan['id'], 'status': status, 'source_url': url,
                   'channel': 'ios', 'tax': 'unknown', 'observed_at': stamp, 'attempted_at': stamp, 'stale': False}
            if item:
                row.update({'price': item['price'], 'currency': region['currency'], 'display_price': item['display_price'],
                            'cny': convert(item['price'], region['currency'], fx, 'CNY'),
                            'usd': convert(item['price'], region['currency'], fx, 'USD'), 'offer': item['offer']})
            elif candidates:
                row['candidates'] = [{'name': c['name'], 'display_price': c['display_price'], 'offer': c['offer']} for c in candidates]
            prices.append(row)
        if progress:
            progress(app['id'], region['code'], 'ok')
        pause(1)
        return None

    failed = []
    for app in APPS if apps is None else apps:
        for region in REGIONS if regions is None else regions:
            failure = check(app, region)
            if failure:
                failed.append((app, region, failure))
    # Second chance for the failed pages: one attempt each, after a cooldown.
    if failed and len(failed) <= RECHECK_LIMIT:
        pause(RECHECK_PAUSE)
        failed = [(app, region, check(app, region, attempts=1)) for app, region, _ in failed]
    failures.extend(f for _, _, f in failed if f)
    return {'collected_at': stamp, 'fx': fx, 'prices': prices, 'failures': failures,
            'unavailable': unavailable, 'unmatched': unknown}


def refresh(previous=None, apps=None, regions=None, fetch_page=fetch, fx=None, pause=time.sleep, progress=None):
    """Re-check the requested app/region pages and merge them into the previous snapshot.

    Pages that were not requested keep their old observations. A page that failed keeps
    its old prices, marked stale, with their original observation time. A page the store
    now reports as unavailable drops its prices.
    """
    previous = previous or {}
    apps = APPS if apps is None else apps
    regions = REGIONS if regions is None else regions
    fx = fx or fx_rates()
    result = collect(fetch_page, fx, pause, progress, apps, regions)
    stamp = result['collected_at']
    checked = {(a['id'], r['code']) for a in apps for r in regions}
    failed = {(f['app'], f['region']): f for f in result['failures']}
    known_plans = {(p['app'], p['id']) for p in PLANS}
    known_pages = {(a['id'], r['code']) for a in APPS for r in REGIONS}
    prices = []
    # Retired apps, plans, regions and the former web channel are not carried over.
    for old in previous.get('prices', []):
        key = (old['app'], old['region'])
        if ((old['app'], old['plan']) not in known_plans or key not in known_pages
                or old.get('channel', 'ios') != 'ios'):
            continue
        row = {**old, 'channel': 'ios', 'tax': old.get('tax', 'unknown'),
               'observed_at': old.get('observed_at', previous.get('collected_at'))}
        if key not in checked:
            prices.append(row)
        elif key in failed:
            prices.append({**row, 'stale': True, 'attempted_at': stamp, 'error': failed[key]['error']})
    prices.extend(result['prices'])
    for row in prices:
        if row.get('price') is not None:
            row.update(cny=convert(row['price'], row['currency'], fx, 'CNY'),
                       usd=convert(row['price'], row['currency'], fx, 'USD'))

    def kept(entries):
        return [e for e in entries if (e['app'], e['region']) in known_pages - checked
                and e.get('channel', 'ios') == 'ios']

    unknown = {**{a: v for a, v in previous.get('unmatched', {}).items() if a not in {x['id'] for x in apps}},
               **result['unmatched']}
    return {
        'schema_version': 2, 'collected_at': stamp, 'source': SOURCE, 'fx': fx,
        'apps': [{k: a[k] for k in ('id', 'name', 'provider', 'app_store_id', 'slug', 'featured')} for a in APPS],
        'plans': [{k: p[k] for k in ('app', 'id', 'label', 'period')} for p in PLANS],
        'regions': [{k: r[k] for k in ('code', 'name', 'currency', 'area')} for r in REGIONS],
        'prices': prices,
        'failures': kept(previous.get('failures', [])) + result['failures'],
        'unavailable': kept(previous.get('unavailable', [])) + result['unavailable'],
        'unmatched': {a: v for a, v in unknown.items() if a in {x['id'] for x in APPS}},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--output', type=Path, default=OUTPUT)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--apps', help='例如 chatgpt,gemini')
    parser.add_argument('--regions', help='例如 us,ph')
    args = parser.parse_args()

    def selected(items, names, key):
        if names is None:
            return items
        wanted = set(names.split(','))
        if not wanted or wanted - {item[key] for item in items}:
            parser.error('未知的应用或地区：' + names)
        return [item for item in items if item[key] in wanted]

    previous = json.loads(args.output.read_text()) if args.output.exists() else None
    result = refresh(previous, selected(APPS, args.apps, 'id'), selected(REGIONS, args.regions, 'code'),
                     progress=lambda app, region, status: print(f'{app}/{region}: {status}', file=sys.stderr, flush=True))
    ok = sum(p['status'] == 'ok' and not p.get('stale') for p in result['prices'])
    stale = sum(bool(p.get('stale')) for p in result['prices'])
    print(f"{ok}/{len(result['prices'])} 条非失败报价，保留 {stale} 条旧记录，"
          f"{len(result['unavailable'])} 个页面未上架，{len(result['failures'])} 个页面失败", file=sys.stderr)
    for app, names in result['unmatched'].items():
        for name, regions in sorted(names.items()):
            print(f'注意：{app} 出现未收录的内购项目「{name}」（{",".join(regions)}），可能是新套餐，需更新 config/app-store.json', file=sys.stderr)
    if not result['prices']:
        sys.exit('没有取得任何价格，保留原文件不变')
    if not args.dry_run:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        temp = args.output.with_suffix('.tmp')
        temp.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        temp.replace(args.output)
        print(f'已写入 {args.output}', file=sys.stderr)


if __name__ == '__main__':
    main()
