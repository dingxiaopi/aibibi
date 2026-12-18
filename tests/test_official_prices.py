import json
import tempfile
import unittest
from pathlib import Path

from collector.official_prices import (APPS, CONFIG, PLANS, RECHECK_LIMIT, RECHECK_PAUSE, REGIONS, collect,
                                       load_config, match_plan, parse_add_ons, refresh, unmatched)

APP = APPS[0]
US = REGIONS[0]
FX = {'rates': {**{r['currency']: 2.0 for r in REGIONS}, 'CNY': 7.0, 'USD': 1.0}}
NOT_LISTED = ('<?xml version="1.0"?><plist version="1.0"><dict><key>metrics</key><dict>'
              '<key>dialogId</key><string>itemNotAvailable</string></dict></dict></plist>')


def page(items, region=US, app=APP):
    add_ons = [{'name': name, 'price': shown,
                'buyParams': f"productType=A&price={milli}&offerName={offer}&appAdamId={app_id or app['app_store_id']}"}
               for name, shown, milli, offer, app_id in items]
    return f"<html>{region['storefront']}<script>{{\"addOns\":{json.dumps(add_ons)},\"x\":1}}</script></html>"


ITEMS = [
    ('ChatGPT Plus', '$19.99', 19990, 'oai_chatgpt_plus_1999_1m', None),
    ('ChatGPT Plus', '$200.00', 200000, 'oai_chatgpt_plus_20000_1y', None),
    ('ChatGPT Go', '$8.00', 8000, 'oai_chatgpt_go_1000_1m', None),
    ('Other App Item', '$1.00', 1000, 'x_1m', '999'),
]
URL = 'https://apps.apple.com/us/app/chatgpt/id6448311069'


def store(regions_down=(), not_listed=(), flaky=None):
    """Fake App Store: ChatGPT sells ITEMS everywhere, other apps sell nothing recognisable."""
    def fake(url, headers):
        region = next(r for r in REGIONS if f"/{r['code']}/" in url)
        app = next(a for a in APPS if a['app_store_id'] in url)
        if flaky is not None and flaky.pop((app['id'], region['code']), None):
            raise OSError('reset')
        if region['code'] in regions_down:
            raise OSError('timeout')
        if (app['id'], region['code']) in not_listed:
            return url, NOT_LISTED
        return url, page(ITEMS if app is APP else [('Unknown', '$1', 1000, 'u', None)], region, app)
    return fake


def by_key(rows):
    return {(r['app'], r['plan'], r['region']): r for r in rows}


class ConfigTests(unittest.TestCase):
    def test_scope_is_the_registered_ai_apps_on_the_app_store_only(self):
        self.assertEqual([a['id'] for a in APPS], ['chatgpt', 'claude', 'gemini', 'grok', 'perplexity',
                                                   'copilot', 'poe', 'mistral', 'characterai'])
        self.assertTrue(all(set(p) == {'app', 'id', 'label', 'period', 'name', 'offer'} for p in PLANS))
        self.assertGreaterEqual(len(REGIONS), 40)
        self.assertEqual({r['area'] for r in REGIONS}, {'americas', 'europe', 'asia', 'africa', 'oceania'})

    def test_only_the_us_and_canada_are_tax_exclusive_and_only_canada_has_a_rate_range(self):
        taxed = {r['code']: r['tax'] for r in REGIONS if 'tax' in r}
        self.assertEqual(set(taxed), {'us', 'ca'})
        self.assertNotIn('min', taxed['us'])
        self.assertEqual((taxed['ca']['min'], taxed['ca']['max']), (0.05, 0.15))

    def test_invalid_config_is_rejected(self):
        data = json.loads(CONFIG.read_text())
        broken = [
            {**data, 'regions': data['regions'] + [data['regions'][0]]},
            {**data, 'plans': data['plans'] + [{**data['plans'][0], 'app': 'cursor'}]},
            {**data, 'plans': [{**data['plans'][0], 'name': '('}]},
            {**data, 'apps': [{**data['apps'][0], 'featured': 'pro-month'}] + data['apps'][1:]},
        ]
        tax = {'included': False, 'note': 'n', 'source': 'https://example.test/'}
        for bad in ({**tax, 'included': True}, {**tax, 'source': 'http://x'}, {**tax, 'min': 0.1},
                    {**tax, 'min': 0.2, 'max': 0.1}, {**tax, 'min': 0, 'max': 1}):
            broken.append({**data, 'regions': [{**data['regions'][0], 'tax': bad}] + data['regions'][1:]})
        for value in broken:
            with self.subTest(), tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / 'app-store.json'
                path.write_text(json.dumps(value))
                with self.assertRaises(Exception):
                    load_config(path)


class ParseTests(unittest.TestCase):
    def test_parses_only_this_apps_items_with_milli_prices(self):
        items = parse_add_ons(page(ITEMS), APP, US, URL)
        self.assertEqual([i['price'] for i in items], [19.99, 200.0, 8.0])

    def test_rejects_redirected_storefront(self):
        with self.assertRaises(ValueError):
            parse_add_ons(page(ITEMS), APP, US, 'https://apps.apple.com/cn/iphone/today')

    def test_monthly_and_yearly_plans_are_separated(self):
        items = parse_add_ons(page(ITEMS), APP, US, URL)
        plans = {p['id']: p for p in PLANS if p['app'] == 'chatgpt'}
        self.assertEqual(match_plan(plans['plus-month'], items)[1]['price'], 19.99)
        self.assertEqual(match_plan(plans['plus-year'], items)[1]['price'], 200.0)
        self.assertEqual(match_plan(plans['pro200-month'], items)[0], 'missing')

    def test_conflicting_candidates_need_review_instead_of_a_guess(self):
        items = [{'name': 'ChatGPT Plus', 'display_price': '', 'price': p, 'offer': o}
                 for p, o in ((19.99, 'a_1m'), (24.99, 'b_1m'))]
        plan = next(p for p in PLANS if p['id'] == 'plus-month')
        self.assertEqual(match_plan(plan, items)[0], 'review')

    def test_unknown_items_are_reported_but_credits_are_not(self):
        chatgpt = [p for p in PLANS if p['app'] == 'chatgpt']
        items = [{'name': n} for n in ('ChatGPT Plus', '100 Credits', '2 TB', '100 Go', 'ChatGPT Business')]
        self.assertEqual(unmatched(chatgpt, items), {'ChatGPT Business'})

    def test_claude_max_and_ultra_are_their_own_plans(self):
        claude = {p['id']: p for p in PLANS if p['app'] == 'claude'}
        items = [{'name': n, 'display_price': '', 'price': v, 'offer': 'claude_monthly'}
                 for n, v in (('Claude Max - Monthly', 124.99), ('Claude Ultra - Monthly', 249.99))]
        self.assertEqual(match_plan(claude['max-month'], items)[1]['price'], 124.99)
        self.assertEqual(match_plan(claude['ultra-month'], items)[1]['price'], 249.99)
        self.assertEqual(unmatched(list(claude.values()), items), set())


def app_items(app_id, rows):
    """Fixed in-app purchase lists shaped like the public product pages (names and offerNames as listed)."""
    app = next(a for a in APPS if a['id'] == app_id)
    region = next(r for r in REGIONS if r['code'] == 'jp')
    items = [(name, shown, milli, offer, None) for name, shown, milli, offer in rows]
    url = f"https://apps.apple.com/jp/app/{app['slug']}/id{app['app_store_id']}"
    return parse_add_ons(page(items, region, app), app, region, url)


def matched(app_id, items):
    plans = [p for p in PLANS if p['app'] == app_id]
    return {p['id']: (lambda r: r[1]['price'] if r[1] else r[0])(match_plan(p, items)) for p in plans}


class NewAppPlanTests(unittest.TestCase):
    OFFICE = 'com.microsoft.office.officemobile.'

    def test_copilot_tracks_microsoft_365_premium_personal_and_family(self):
        items = app_items('copilot', [
            ('Microsoft 365 Personal', '¥2,100', 2100000, self.OFFICE + 'personal.monthly'),
            ('Microsoft 365 Personal', '¥2,100', 2100000, self.OFFICE + 'personal.monthly.group3'),
            ('Microsoft 365 Personal', '¥1,500', 1500000, self.OFFICE + 'solo.monthly'),
            ('Microsoft 365 Personal', '¥21,000', 21000000, self.OFFICE + 'personal'),
            ('Microsoft 365 Family', '¥2,700', 2700000, self.OFFICE + 'home.monthly'),
            ('Microsoft 365 Premium Monthly', '¥3,200', 3200000, self.OFFICE + 'Premium.monthly'),
            ('Microsoft 365 Premium Monthly', '¥3,200', 3200000, self.OFFICE + 'Premium.monthly.group1'),
            ('Microsoft 365 Premium Annual', '¥32,000', 32000000, self.OFFICE + 'Premium.group1'),
            ('Microsoft 365 Basic', '¥260', 260000, self.OFFICE + 'onedrive.100gb.monthly'),
        ])
        self.assertEqual(matched('copilot', items), {'premium-month': 3200.0, 'premium-year': 32000.0,
                                                     'personal-month': 2100.0, 'family-month': 2700.0})
        self.assertEqual(unmatched([p for p in PLANS if p['app'] == 'copilot'], items), set())

    def test_copilot_subscription_groups_that_disagree_need_review(self):
        items = app_items('copilot', [
            ('Microsoft 365 Personal', 'R$ 50,90', 50900, self.OFFICE + 'personal.monthly'),
            ('Microsoft 365 Personal', 'R$ 59,90', 59900, self.OFFICE + 'personal.monthly.group3'),
        ])
        self.assertEqual(matched('copilot', items)['personal-month'], 'review')
        self.assertEqual(matched('copilot', items)['premium-month'], 'missing')

    def test_poe_plus_ignores_the_legacy_subscription_without_reporting_it(self):
        poe = 'com.quora.app.poe.'
        items = app_items('poe', [
            ('Poe Monthly Subscription', '₺799,99', 799990, poe + 'monthly_subscription'),
            ('Poe Yearly Subscription', '₺7.999,99', 7999990, poe + 'annual_subscription'),
            ('Poe Monthly Subscription - Basic', '₺249,99', 249990, poe + 'monthly_subscription.basic'),
            ('Poe Monthly Subscription - Plus', '₺999,99', 999990, poe + 'monthly_subscription.plus'),
            ('Poe Annual Subscription - Basic', '₺2.499,99', 2499990, poe + 'annual_subscription.basic'),
            ('Poe Annual Subscription - Plus', '₺9.999,99', 9999990, poe + 'annual_subscription.plus'),
        ])
        self.assertEqual(matched('poe', items), {'basic-month': 249.99, 'basic-year': 2499.99,
                                                 'plus-month': 999.99, 'plus-year': 9999.99})
        self.assertEqual(unmatched([p for p in PLANS if p['app'] == 'poe'], items), set())

    def test_mistral_vibe_pro_monthly_and_yearly(self):
        items = app_items('mistral', [('Vibe Pro', '¥2,500', 2500000, 'ai.mistral.chat.pro.mensual'),
                                      ('Vibe Pro', '¥25,000', 25000000, 'ai.mistral.chat.pro.yearly')])
        self.assertEqual(matched('mistral', items), {'pro-month': 2500.0, 'pro-year': 25000.0})

    def test_character_ai_skips_weekly_lite_and_charm_packs(self):
        items = app_items('characterai', [
            ('Character.AI+', '¥1,500', 1500000, 'character.ai_plus_999'),
            ('Character.AI+', '¥15,000', 15000000, 'character.ai_plus_9499'),
            ('Character.AI Lite', '¥800', 800000, 'character.ai_lite_monthly'),
            ('Character.AI Lite', '¥400', 400000, 'character.ai_lite_weekly'),
            ('Charms Starter Pack', '¥150', 150000, 'charms_099'),
            ('Charms Extra Large Pack', '¥4,000', 4000000, 'charms_2499'),
        ])
        self.assertEqual(matched('characterai', items), {'plus-month': 1500.0, 'plus-year': 15000.0,
                                                         'lite-month': 800.0})
        self.assertEqual(unmatched([p for p in PLANS if p['app'] == 'characterai'], items), set())


class CollectTests(unittest.TestCase):
    def test_failed_page_is_recorded_and_other_regions_continue(self):
        result = collect(fetch_page=store(regions_down={'tr'}), fx=FX, pause=lambda s: None)
        self.assertTrue(any(f['app'] == 'chatgpt' and f['region'] == 'tr' and f['error'] == 'timeout'
                            for f in result['failures']))
        plus_us = by_key(result['prices'])['chatgpt', 'plus-month', 'us']
        self.assertEqual((plus_us['cny'], plus_us['usd'], plus_us['display_price']), (139.93, 19.99, '$19.99'))
        self.assertFalse(any(p['region'] == 'tr' for p in result['prices']))

    def test_not_listed_storefront_is_unavailable_not_a_failure(self):
        result = collect(fetch_page=store(not_listed={('chatgpt', 'cn')}), fx=FX, pause=lambda s: None)
        self.assertEqual([(u['app'], u['region']) for u in result['unavailable']], [('chatgpt', 'cn')])
        self.assertFalse(any(f['region'] == 'cn' and f['app'] == 'chatgpt' for f in result['failures']))
        self.assertFalse(any(p['region'] == 'cn' and p['app'] == 'chatgpt' for p in result['prices']))

    def test_a_transient_error_is_retried_once(self):
        flaky = {('chatgpt', 'us'): True}
        result = collect(fetch_page=store(flaky=flaky), fx=FX, pause=lambda s: None, apps=[APP], regions=[US])
        self.assertEqual(result['failures'], [])
        self.assertEqual(by_key(result['prices'])['chatgpt', 'plus-month', 'us']['status'], 'ok')

    def test_retries_back_off_exponentially(self):
        pauses = []
        calls = {'n': 0}

        def failing(url, headers):
            calls['n'] += 1
            raise OSError('reset')
        result = collect(fetch_page=failing, fx=FX, pause=pauses.append, apps=[APP], regions=[US])
        self.assertEqual([f['error'] for f in result['failures']], ['reset'])
        # Three attempts with 3 s and 6 s pauses, then one more attempt after the cooldown.
        self.assertEqual(pauses, [3, 6, RECHECK_PAUSE])
        self.assertEqual(calls['n'], 4)

    def test_failed_pages_are_read_again_after_the_pass(self):
        fake = store()
        down = {('chatgpt', 'tr'): 3}

        def flaky(url, headers):
            app = next(a for a in APPS if a['app_store_id'] in url)
            region = next(r for r in REGIONS if f"/{r['code']}/" in url)
            if down.get((app['id'], region['code'])):
                down[app['id'], region['code']] -= 1
                raise OSError('timeout')
            return fake(url, headers)
        tr = next(r for r in REGIONS if r['code'] == 'tr')
        pauses = []
        result = collect(fetch_page=flaky, fx=FX, pause=pauses.append, apps=[APP], regions=[US, tr])
        self.assertEqual(result['failures'], [])
        self.assertEqual(by_key(result['prices'])['chatgpt', 'plus-month', 'tr']['status'], 'ok')
        self.assertIn(RECHECK_PAUSE, pauses)

    def test_a_widespread_outage_is_not_read_twice(self):
        calls = []

        def failing(url, headers):
            calls.append(url)
            raise OSError('down')
        regions = REGIONS[:RECHECK_LIMIT // len(APPS) + 1]
        result = collect(fetch_page=failing, fx=FX, pause=lambda s: None, regions=regions)
        self.assertGreater(len(result['failures']), RECHECK_LIMIT)
        self.assertEqual(len(calls), 3 * len(result['failures']))

    def test_unknown_in_app_items_are_listed_per_app(self):
        result = collect(fetch_page=store(), fx=FX, pause=lambda s: None, regions=[US])
        others = [a['id'] for a in APPS if a is not APP]
        self.assertEqual(result['unmatched'], {app: {'Unknown': ['us']} for app in others})


class RefreshTests(unittest.TestCase):
    OLD = '2026-11-01T00:00:00+00:00'

    def old_row(self, **fields):
        return {'app': 'chatgpt', 'plan': 'plus-month', 'region': 'us', 'channel': 'ios', 'status': 'ok',
                'price': 19.99, 'currency': 'USD', 'observed_at': self.OLD, **fields}

    def test_retired_apps_plans_and_web_rows_are_dropped(self):
        previous = {'prices': [self.old_row(app='cursor', plan='pro-month'), self.old_row(plan='max20-month'),
                               self.old_row(channel='web'), self.old_row(region='zz'), self.old_row(region='jp')],
                    'failures': [{'app': 'cursor', 'region': 'jp', 'channel': 'ios', 'error': 'x'}],
                    'unmatched': {'cursor': {'X': ['us']}}}
        result = refresh(previous, apps=[APP], regions=[US], fetch_page=store(), fx=FX, pause=lambda s: None)
        old = [r for r in result['prices'] if r['observed_at'] == self.OLD]
        self.assertEqual([(r['app'], r['plan'], r['region']) for r in old], [('chatgpt', 'plus-month', 'jp')])
        self.assertEqual(result['failures'], [])
        self.assertNotIn('cursor', result['unmatched'])
        self.assertFalse(any('channels' in p for p in result['plans']))

    def test_failed_page_keeps_old_prices_as_stale_with_original_time(self):
        previous = {'prices': [self.old_row()]}
        result = refresh(previous, apps=[APP], regions=[US], fetch_page=store(regions_down={'us'}),
                         fx=FX, pause=lambda s: None)
        row = by_key(result['prices'])['chatgpt', 'plus-month', 'us']
        self.assertEqual((row['stale'], row['observed_at'], row['error']), (True, self.OLD, 'timeout'))

    def test_unavailable_page_drops_old_prices_and_replaces_old_markers(self):
        previous = {'prices': [self.old_row()],
                    'unavailable': [{'app': 'chatgpt', 'region': 'us', 'checked_at': self.OLD},
                                    {'app': 'chatgpt', 'region': 'cn', 'checked_at': self.OLD}]}
        result = refresh(previous, apps=[APP], regions=[US], fetch_page=store(not_listed={('chatgpt', 'us')}),
                         fx=FX, pause=lambda s: None)
        self.assertFalse(any(r['region'] == 'us' for r in result['prices']))
        self.assertEqual(sorted((u['region'], u['checked_at'] == self.OLD) for u in result['unavailable']),
                         [('cn', True), ('us', False)])


if __name__ == '__main__':
    unittest.main()
