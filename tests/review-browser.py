"""Review regressions through the built page over a real local HTTP origin."""
import copy
import hashlib
import json
import os
import subprocess
import threading
import traceback
import zipfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from browser_fixtures import seed_existing_plan

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
RESULT = ROOT / 'test-results' / 'review-browser.json'
SCREENSHOTS = (Path(os.environ['TESTFLOW_SCREENSHOTS']) / 'review-browser'
               if os.environ.get('TESTFLOW_SCREENSHOTS') else ROOT / 'output' / 'review-browser')
PLAN_KEY = 'testflow-studio-v1'
PREF_KEY = 'testflow-studio-optimizer-v2'
checks, failures, errors, workers = [], [], [], []
evidence = {}


def station(name='作业站', **extra):
    value = dict(name=name, enabled=True, kind='independent', cap=1,
                 duration=60, reset=0, gap=0, policy='full')
    value.update(extra)
    return value


def plan(**extra):
    value = dict(version=4, timeUnit='sec', format='sec', n=3,
                 mode='个人流水线', groups='', arrivalMode='all',
                 arrivalBatchSize='', arrivalLead=0, start='', prep=0,
                 close=0, buffer=0, breaks=[], stations=[station()])
    value.update(extra)
    return value


def saved(page):
    return page.evaluate('(key)=>JSON.parse(localStorage.getItem(key)).state', PLAN_KEY)


def prefs(page):
    return page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', PREF_KEY)


def upload(page, value, accepted=True):
    body = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False).encode('utf-8')
    page.locator('[data-ui="library"]').click()
    page.locator('#file').set_input_files(dict(name='review-fixture.json', mimeType='application/json', buffer=body))
    if accepted:
        page.locator('[data-ui="confirmLoad"]').click()
        expect(page.locator('#toast')).to_contain_text('已载入方案')
        expect(page.locator('#mainModal')).not_to_be_visible()
    else:
        expect(page.locator('#editError')).to_be_visible()
        expect(page.locator('#editError')).not_to_be_empty()
        expect(page.locator('[data-ui="confirmLoad"]')).to_have_count(0)
        page.locator('#mainModal .mhead [data-ui="close"]').click()


def open_detail(page, identifier):
    control = page.locator(f'[data-of-fold="{identifier}"]')
    if not control.evaluate('(el)=>el.open'):
        # Chromium queues the native toggle event after changing the open
        # attribute. Wait for it before a selection can redraw the panel.
        control.evaluate('''el => {
            el.addEventListener('toggle', () => {
                if (el.open) el.dataset.testOpened = 'true';
            }, {once: true});
        }''')
        control.locator('summary').first.click()
        expect(control).to_have_attribute('data-test-opened', 'true')
    expect(control).to_have_attribute('open', '')


def ready(page):
    # The comparison runs on the overview too, while its detailed panel is hidden.
    expect(page.locator('#of-output .of-status')).to_contain_text('已比较', timeout=45000)
    expect(page.locator('#of-output #of-progress')).to_have_count(0)


def navigate(page, section):
    page.locator(f'#globalNav [data-val="{section}"]').click()
    expect(page.locator(f'#{section}-page')).to_be_visible()


def optimizer(page):
    navigate(page, 'opt')
    expect(page.locator('#optimizer-resource')).to_be_visible()


def option(page, key, value):
    control = page.locator(f'[data-of-toggle="{key}"]')
    if control.is_checked() != value:
        control.click()
    assert control.is_checked() == value


def number(page, key, value):
    page.locator(f'[data-of-num="{key}"]').fill(str(value))


def comparison(page, label, container='#of-output'):
    rows = page.locator(container + ' table.of-table:not(.of-pool) tbody tr')
    return rows.filter(has=page.locator('th[scope="row"]').filter(has_text=label)).first.locator('td').nth(1)


def summary_metric(page, label):
    return page.locator('.of-overview > div').filter(has_text=label).locator('strong')


def download_json(page):
    open_export(page)
    with page.expect_download() as pending:
        page.locator('[data-ui="json"]').click()
    return json.loads(Path(pending.value.path()).read_text(encoding='utf-8'))


def open_settings(page):
    navigate(page, 'home')
    page.locator('[data-ui="config"][data-val="global"]').click()
    expect(page.locator('#editorForm')).to_be_visible()


def open_sites(page):
    page.locator('[data-ui="config"][data-val="global"]').click()
    page.locator('[data-draft="tab"][data-pos="sites"]').click()


def open_export(page):
    page.locator('#topActions [data-ui="library"]').click()
    page.locator('#mainModal [data-ui="export"][data-val="current"]').click()


def apply_settings(page):
    page.locator('[data-ui="applyEdit"]').click()
    expect(page.locator('#mainModal')).not_to_be_visible()


def blocked(page):
    expect(page.locator('#optimizer-resource')).to_have_value('shared')
    expect(page.locator('#of-progress')).to_have_text('已暂停方案优化')
    expect(page.locator('#of-output [data-of="rerun"]')).to_have_count(0)
    expect(page.locator('#of-output [data-of="preview"]')).to_have_count(0)
    expect(page.locator('#advice')).to_contain_text('已暂停优化')
    assert prefs(page)['resource'] == 'shared'


def capture(page, filename):
    page.evaluate('scrollTo(0,0)')
    page.screenshot(path=str(SCREENSHOTS / filename), full_page=True)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def main():
    subprocess.run([os.sys.executable, 'build.py'], cwd=ROOT, check=True, capture_output=True, text=True)
    SCREENSHOTS.mkdir(parents=True, exist_ok=True)
    RESULT.parent.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    evidence.update(origin='real localhost HTTP', indexSha256=hashlib.sha256((ROOT / 'index.html').read_bytes()).hexdigest())
    contexts = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=os.environ.get('TESTFLOW_CHROMIUM'))

        def attach(value=None, width=1440):
            context = browser.new_context(viewport=dict(width=width, height=1000), reduced_motion='reduce', accept_downloads=True)
            contexts.append(context)
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('worker', lambda worker: workers.append(worker.url))
            response = page.goto(origin, wait_until='domcontentloaded')
            assert response.status == 200
            if value is not None:
                upload(page, value)
            return page

        def run(name, action):
            try:
                action()
                checks.append(name)
                print('PASS: ' + name, flush=True)
            except Exception as error:
                failures.append(dict(name=name, error=str(error), traceback=traceback.format_exc()))
                print('FAIL: ' + name + ': ' + str(error), flush=True)
                traceback.print_exc()

        def empty_workbench():
            page = attach()
            expect(page.locator('[data-ui="blank"]:visible')).to_have_count(1)
            page.locator('[data-ui="library"]:visible').click()
            expect(page.locator('#mainModal')).to_be_visible()
            expect(page.locator('[data-ui="example"], [data-ui="demoStages"]')).to_have_count(0)
            expect(page.locator('#mainModal [data-ui="load"]')).to_have_count(0)
            page.locator('#mainModal .mhead [data-ui="close"]').click()
            page.locator('[data-ui="blank"]:visible').click()
            expect(page.locator('#editorForm input[name="planTitle"]')).to_be_visible()
            page.locator('#editorForm input[name="planTitle"]').fill('冬训测试')
            page.locator('#editorForm input[name="n"]').fill('8')
            create = page.locator('[data-ui="applyEdit"]')
            if create.is_enabled():
                create.click()
            expect(page.locator('#mainModal:modal')).to_be_visible()
            page.locator('[data-draft="tab"][data-pos="sites"]').click()
            expect(page.locator('#editorForm input[name^="stations."]')).to_have_count(0)
            expect(page.locator('#editorForm [data-draft="new"]:visible').first).to_be_visible()

        def create_save_and_share():
            page = attach()
            modal = page.locator('#mainModal')
            def click(cmd, val=None):
                modal.locator(f'[data-draft="{cmd}"]'+('' if val is None else f'[data-pos="{val}"]')).click(timeout=4500)

            def saved_copies():
                return page.evaluate("JSON.parse(localStorage.getItem('testflow-library-v1'))")
            page.locator('[data-ui="blank"]').click()
            modal.locator('[name="planTitle"]').fill('现场联测')
            modal.locator('[name="n"]').fill('3')
            click('tab','sites')
            click('bulkSwitch')
            modal.locator('#bulkNames').fill('身高体重\t30\t1\n纵跳\t60\t1\n等长力量\t60\t1')
            click('applyBulk')
            expect(modal.locator('#estimate')).to_contain_text('4 分 30 秒')
            click('expand',1)
            expect(modal.locator('[name="stations.1.name"]')).to_have_value('纵跳')
            expect(modal.locator('[name="stations.0.name"]')).to_have_count(0)
            click('backList')
            click('tab','resources')
            modal.locator('[data-device="add"]').click()
            modal.locator('#deviceName').fill('测力台')
            for i in [1,2]:
                modal.locator(f'[data-device-site="{i}"]').check()
            expect(modal.locator('#estimate')).to_contain_text('6 分 30 秒')
            modal.locator('[data-device="done"]').click()
            click('tab','global')
            click('scope','staged')
            click('newPhase')
            modal.locator('[name="newPhaseName"]').fill('运动表现')
            modal.locator('[name="newPhaseMode"]').select_option('分组轮转')
            click('cutHere')
            click('rotation','phases.1.independent')
            click('backList')
            expect(modal.locator('#estimate')).to_contain_text('7 分 30 秒')
            modal.locator('[data-ui="applyEdit"]').click()
            expect(modal).to_be_hidden()
            assert saved(page)['version'] == 5 and saved(page)['phases'][1]['rotation'] == 'independent'
            assert len(saved_copies()) == 1 and saved_copies()[0]['n'] == 3
            page.reload()
            open_settings(page)
            modal.locator('[name="n"]').fill('4')
            modal.locator('[data-ui="applyEdit"]').click()
            page.locator('[data-ui="archive"]').click()
            modal.locator('[data-ui="saveAs"]').click()
            expect(modal.locator('#archiveName')).to_have_value('现场联测 副本')
            modal.locator('[data-ui="saveArchive"]').click()
            assert [p['n'] for p in saved_copies()] == [4,3]
            assert [p['title'] for p in saved_copies()] == ['现场联测 副本','现场联测']
            page.locator('[data-ui="library"]').click()
            modal.locator('[data-ui="load"][data-val="1"]').click()
            modal.locator('[data-ui="confirmLoad"]').click()
            assert saved(page)['n'] == 3 and len(saved_copies()) == 2
            assert saved(page)['stations'][1]['equipment'] == '测力台'
            open_settings(page)
            modal.locator('[name="n"]').fill('6')
            modal.locator('[data-ui="applyEdit"]').click()
            page.locator('[data-ui="archive"]').click()
            modal.locator('[data-ui="saveArchive"]').click()
            assert [p['n'] for p in saved_copies()] == [6,4]

        def row_point(row, fraction=.5):
            row.scroll_into_view_if_needed()
            box = row.bounding_box()
            return box['x'] + box['width']/2, box['y'] + box['height']*fraction

        def drag_row(page, rows, i, j, fraction=.5, abort=None):
            x, y = row_point(rows.nth(j), fraction)
            page.mouse.move(*row_point(rows.nth(i)))
            page.mouse.down()
            page.mouse.move(x, y, steps=8)
            if abort == 'escape':
                page.keyboard.press('Escape')
            if abort == 'outside':
                page.mouse.move(2, y, steps=4)
            page.mouse.up()

        def station_drop():
            page = attach(plan(version=5, scheduleSchema=1, staffCount=3,
                stations=[station('甲', staff=2, equipment='测力台'), station('乙'), station('丙', equipment='测力台')],
                breaks=[dict(name='饮水', afterStage=1, duration=30)]))
            before = saved(page)
            a, b, c = before['stations']
            drag_row(page, page.locator('.siteRow .siteName'), 0, 2)
            assert saved(page)['stations'] == [b, c, a] and saved(page)['breaks'][0]['afterStage'] == 3
            page.locator('[data-ui="undoEdit"]').click()
            assert saved(page) == before
            open_sites(page)
            rows = page.locator('.stationSet .slimButton')
            for cancel in ('escape', 'outside'):
                drag_row(page, rows, 0, 2, abort=cancel)
                expect(rows.locator('.siteText b')).to_have_text(['甲', '乙', '丙'])
            rows.first.press('Alt+ArrowDown')
            expect(rows.locator('.siteText b')).to_have_text(['乙', '甲', '丙'])
            rows.nth(1).press('Alt+ArrowUp')
            expect(rows.locator('.siteText b')).to_have_text(['甲', '乙', '丙'])
            rows.first.click()
            expect(page.locator('[name="stations.0.name"]')).to_have_value('甲')
            page.locator('[data-draft="backList"]').click()
            drag_row(page, rows, 2, 0)
            expect(rows.locator('.siteText b')).to_have_text(['丙', '甲', '乙'])
            assert saved(page) == before
            page.reload()
            open_sites(page)
            expect(rows.locator('.siteText b')).to_have_text(['丙', '甲', '乙'])
            apply_settings(page)
            assert saved(page)['stations'] == [c, a, b] and saved(page)['breaks'][0]['afterStage'] == 2

        def phase_drop():
            page = attach(plan(version=5, scheduleSchema=1, stations=[station(name) for name in '甲乙丙丁'],
                phases=[dict(name='初测', count=2, mode='个人流水线'),
                        dict(name='复测', count=2, mode='分组轮转', groups=2, rotation='sync')],
                breaks=[dict(name='乙后', afterStage=2, duration=15), dict(name='轮转后', afterStage=4, duration=60)]))
            rows = page.locator('.stationSet .slimButton')
            open_sites(page)
            drag_row(page, rows, 2, 0, .25)  # Two fixed groups require both sites.
            expect(page.locator('#editError')).to_be_visible()
            expect(rows.locator('.siteText b')).to_have_text(list('甲乙丙丁'))
            drag_row(page, rows, 0, 2, .75)
            expect(rows.locator('.siteText b')).to_have_text(list('乙丙甲丁'))
            apply_settings(page)
            after = saved(page)
            assert [p['count'] for p in after['phases']] == [1, 3]
            assert [b['afterStage'] for b in after['breaks']] == [1, 4]
            open_sites(page)
            drag_row(page, rows, 0, 3, .75)  # Do not empty the first phase.
            expect(page.locator('#editError')).to_be_visible()
            expect(rows.locator('.siteText b')).to_have_text(list('乙丙甲丁'))
            rows.first.click()
            page.locator('#stationStage').select_option('1')
            expect(page.locator('#stationStage')).to_have_value('0')
            expect(page.locator('#editError')).to_be_visible()
            page.locator('[data-ui="discard"]').click()
            assert saved(page) == after

            # The global order can stay the same while a rotation gains a station.
            page = attach(plan(version=5, scheduleSchema=1, stations=[station(name) for name in '甲乙丙丁'],
                phases=[dict(name='轮转', count=2, mode='分组轮转', groups=2, rotation='sync'),
                        dict(name='末段', count=2, mode='个人流水线')],
                breaks=[dict(name='轮转后', afterStage=2, duration=60)]))
            open_sites(page)
            rows = page.locator('.stationSet .slimButton')
            drag_row(page, rows, 2, 1, .75)
            expect(rows.locator('.siteText b')).to_have_text(list('甲乙丙丁'))
            apply_settings(page)
            assert [p['count'] for p in saved(page)['phases']] == [3, 1]
            assert saved(page)['breaks'][0]['afterStage'] == 3

        def touch_drop():
            context = browser.new_context(viewport=dict(width=390, height=844), is_mobile=True,
                                          has_touch=True, reduced_motion='reduce')
            contexts.append(context)
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(origin)
            upload(page, plan(stations=[station('甲'), station('乙'), station('丙')]))
            open_sites(page)
            rows = page.locator('.stationSet .slimButton')
            x, y = row_point(rows.first.locator('.siteText > span'))
            _, end = row_point(rows.last)
            touch = context.new_cdp_session(page)
            def dispatch(kind, points):
                touch.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=points))
            dispatch('touchStart', [dict(x=x, y=y)])
            page.wait_for_timeout(400)  # Hold before moving on a touch screen.
            for i in range(1, 9):
                dispatch('touchMove', [dict(x=x, y=y+(end-y)*i/8)])
            dispatch('touchEnd', [])
            expect(rows.locator('.siteText b')).to_have_text(list('乙丙甲'))
            apply_settings(page)
            assert [s['name'] for s in saved(page)['stations']] == list('乙丙甲')

        def time_columns():
            page = attach(plan(stations=[station('纵跳', duration=90), station('短跑', duration=59.5),
                station('分组测试', kind='batch', cap=2, duration=3599), station('单腿纵跳', duration=105.25), station('长时测试', duration=3690.125)]))
            for width in [1100, 1440, 1920, 2560]:
                page.set_viewport_size(dict(width=width, height=1000))
                cells = page.locator('.sinfo > span')
                expect(cells).to_have_text(['1分 30秒/人','59.5秒/人','59分 59秒/批','1分 45.25秒/人','1时 1分 30.125秒/人'])
                geometry = cells.evaluate_all("""els=>els.map(el=>{
                   const bounds=el.getBoundingClientRect(),row=el.closest('.siteRow').getBoundingClientRect();
                   const parts=[...el.children].map(s=>s.getBoundingClientRect());
                   return [bounds.height/parseFloat(getComputedStyle(el).lineHeight),
                      parts.every(p=>p.width<=bounds.width+1&&p.top>=row.top-1&&p.bottom<=row.bottom+1),
                      Math.abs(bounds.left-document.querySelector('.stationCols span:nth-child(2)').getBoundingClientRect().left)]
                })""")
                assert all(ok and aligned<1 for lines,ok,aligned in geometry), (width, geometry)
                assert all(lines<1.1 for lines,ok,aligned in geometry[:4]), (width,geometry)

        def library_exports():
            import csv
            import io
            import re
            from openpyxl import load_workbook

            original = ('SavedPlan53', 'SavedStation53', 2)
            current = ('CurrentPlan87', 'CurrentStation87', 5)
            page = attach(plan(title=original[0], n=original[2], stations=[station(original[1])]))
            modal = page.locator('#mainModal')
            archive = page.locator('[data-ui="archive"]')
            expect(archive).to_have_text('保存方案')
            archive.click()
            modal.locator('[data-ui="saveArchive"]').click()
            open_settings(page)
            modal.locator('[name="planTitle"]').fill(current[0])
            modal.locator('[name="n"]').fill(str(current[2]))
            modal.locator('[data-draft="tab"][data-pos="sites"]').click()
            modal.locator('[data-draft="expand"][data-pos="0"]').click()
            modal.locator('[name="stations.0.name"]').fill(current[1])
            apply_settings(page)
            expect(archive).to_have_text('保存方案')

            def snapshot():
                return page.evaluate("""key => [key,'testflow-library-v1'].map(
                    k => JSON.parse(localStorage.getItem(k)))""", PLAN_KEY)

            before = snapshot()
            active, library = before
            assert active['title'] == current[0] and active['state']['n'] == current[2]
            assert len(library) == 1 and (library[0]['title'], library[0]['n']) == (original[0], original[2])
            for source, selected, other in [('0', original, current), ('current', current, original)]:
                title, site, count = selected
                # Both detail exports include the two-digit station number.
                expected_rows = [(i, '01 ' + site) for i in range(1, count + 1)]
                for kind in ['json', 'xlsx', 'csv', 'offline']:
                    page.locator('[data-ui="library"]').click()
                    modal.locator(f'[data-ui="export"][data-val="{source}"]').click()
                    with page.expect_download(timeout=10000) as event:
                        modal.locator(f'[data-ui="{kind}"]').click()
                    expect(modal).not_to_be_visible()
                    raw = Path(event.value.path()).read_bytes()
                    assert snapshot() == before, (source, kind, 'changed stored plans')
                    expect(page.locator('#planName')).to_contain_text(current[0])
                    contents = raw
                    if kind == 'xlsx':
                        # Check both the exported rows and the underlying package.
                        with zipfile.ZipFile(io.BytesIO(raw)) as package:
                            contents = b'\n'.join(package.read(name) for name in package.namelist())
                        book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
                        try:
                            rows = list(book['人员排程'].iter_rows(min_row=6, values_only=True))
                            assert [(r[0], r[4]) for r in rows] == expected_rows, (source, kind, 'station records')
                            assert sum(r[2] for r in book['到场安排'].iter_rows(min_row=6, values_only=True)) == count
                        finally:
                            book.close()
                    elif kind == 'csv':
                        records = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
                        tests = [r for r in records if r['记录类型'] == '测试']
                        assert sorted((int(r['人员']), r['站点或休息名称']) for r in tests) == expected_rows, (source, kind, 'station records')
                        assert sum(int(r['到场人数']) for r in records if r['记录类型'] == '到场安排') == count
                    else:
                        text = raw.decode('utf-8-sig')
                        if kind == 'offline':
                            text = re.search(r'<script\b[^>]*\bid="bundled-plan"[^>]*>(.*?)</script>', text, re.S)[1]
                        data = json.loads(text)
                        assert (data['title'], data['stations'][0]['name'], data['n']) == selected
                    for marker in other[:2]:
                        assert marker.encode() not in contents and marker not in event.value.suggested_filename, (source, kind, marker)

        def overview_spacing():
            import base64
            page = attach(plan(n=11, mode='全员逐站完成', stations=[
                station('短站', duration=45, reset=9), station('长站', duration=430, reset=4),
                station('接续', duration=171, reset=11)]))
            page.mouse.move(1, 1)
            expect(page.locator('#manage [data-val="break"], [data-ui="sort"]')).to_have_count(0)
            for width in [1100, 1440, 1920, 820, 390]:
                page.set_viewport_size(dict(width=width, height=1000))
                page.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
                sizes = page.locator('.statNum').evaluate_all("""els=>els.map(el=>{
                    const cs=getComputedStyle(el.querySelector('b')||el);
                    return [cs.fontSize, cs.fontWeight]
                })""")
                assert len(sizes)==4 and all(s==sizes[0] for s in sizes), (width,sizes)
                row = page.locator('.trackrow[data-row="1"]')
                bars = row.locator('.interval').evaluate_all("""els=>els.map(el=>{
                    let b=el.getBoundingClientRect();
                    return [+el.dataset.begin, +el.dataset.end, b.left, b.right]
                })""")
                assert len(bars)==11 and all(e-b==430 for b,e,_,_ in bars)
                assert all(y[0]-x[1]==4 and 0<=y[2]-x[3]<1 for x,y in zip(bars,bars[1:])), (width,bars)
                # Count painted runs across the row, independent of the true subpixel hit areas.
                pixels = base64.b64encode(row.screenshot()).decode("ascii")
                runs = page.evaluate("""async raw=>{
                    const img=new Image();
                    img.src='data:image/png;base64,'+raw;
                    await img.decode();
                    const c=document.createElement('canvas');
                    c.width=img.width; c.height=img.height;
                    const ctx=c.getContext('2d');
                    ctx.drawImage(img,0,0);
                    const a=ctx.getImageData(0,Math.floor(c.height/2),c.width,1).data;
                    let count=0, prev=false;
                    for(let i=0;i<a.length;i+=4){
                        const on=Math.max(a[i],a[i+1],a[i+2])-Math.min(a[i],a[i+1],a[i+2])>25;
                        if(on&&!prev)count++;
                        prev=on
                    }
                    return count
                }""",pixels)
                assert runs==len(bars), (width, runs)
            rest = attach(plan(stations=[station('甲'),station('乙')],
                               breaks=[dict(name='饮水', enabled=True, afterStage=1, duration=60)]))
            rest.locator('.legend [data-val="break"]').click()
            expect(rest.locator('#restSection')).to_be_visible()

        def local_profiles():
            page = attach(plan(title='临时测试甲', stations=[station('只在当前浏览器中')]))
            page.locator('[data-ui="archive"]').click()
            page.locator('#mainModal [data-ui="saveArchive"]').click()
            second = attach()
            second.locator('[data-ui="library"]').click()
            expect(second.locator('#mainModal [data-ui="load"]')).to_have_count(0)
            expect(second.locator('#welcome')).to_be_visible()
            same = page.context.new_page()
            same.goto(origin)
            same.locator('[data-ui="library"]').click()
            expect(same.locator('#mainModal [data-ui="load"]')).to_have_count(1)
            expect(same.locator('#mainModal')).to_contain_text('临时测试甲')

        def drag_selection():
            page = attach(plan(stations=[station('站点甲'), station('站点乙')]))
            ids = [s['id'] for s in saved(page)['stations']]
            assert all(ids) and len(set(ids)) == 2
            page.reload()
            assert [s['id'] for s in saved(page)['stations']] == ids
            open_settings(page)
            title = page.locator('#editorForm input[name="planTitle"]')
            bounds = title.bounding_box()
            modal = page.locator('#mainModal:modal')
            outside = modal.bounding_box()['x'] / 2
            y = bounds['y'] + bounds['height'] / 2
            page.mouse.move(bounds['x'] + bounds['width'] - 12, y)
            page.mouse.down()
            page.mouse.move(outside, y, steps=15)
            page.mouse.up()
            expect(modal).to_be_visible()
            title.fill('拖选后继续编辑')
            page.mouse.click(outside, y)
            expect(modal).to_be_visible()
            expect(title).to_have_value('拖选后继续编辑')
            assert [s['id'] for s in saved(page)['stations']] == ids

        def hidden_lead_cache():
            page = attach(plan(n=20, arrivalLead=300, stations=[station('A', duration=120), station('B', duration=120)]))
            optimizer(page)
            option(page, 'allowModes', False)
            option(page, 'allowArrival', True)
            page.locator('[data-of-set="goal"]').select_option('wait')
            ready(page)
            open_detail(page, 'all')
            expect(comparison(page, '人均在场时间')).to_have_text('9 分')
            expect(comparison(page, '峰值在场')).to_have_text('5 人')
            open_settings(page)
            page.locator('[data-draft="tab"][data-pos="arrival"]').click()
            page.locator('[data-draft="arrival"][data-pos="auto"]').click()
            page.locator('input[name="arrivalLeadmin"]').fill('10')
            page.locator('[data-draft="arrival"][data-pos="all"]').click()
            apply_settings(page)
            optimizer(page)
            ready(page)
            assert float(saved(page)['arrivalLead']) == 600
            open_detail(page, 'all')
            expect(comparison(page, '人均在场时间')).to_have_text('14 分')
            expect(comparison(page, '峰值在场')).to_have_text('7 人')
            page.locator('[data-of="preview"]').click()
            expect(comparison(page, '人均在场时间', '#of-modal')).to_have_text('14 分')
            expect(comparison(page, '峰值在场', '#of-modal')).to_have_text('7 人')
            page.locator('#of-modal [data-of="close"]').first.click()
            assert saved(page)['arrivalMode'] == 'all'
            evidence['hiddenLead'] = dict(beforeMeanOnsite=540, beforePeak=5, afterMeanOnsite=840, afterPeak=7)
            capture(page, 'hidden-lead-confirmation.png')

        def shared_sticky():
            page = attach(plan(n=20, stations=[station('A'), station('B')]))
            optimizer(page)
            page.locator('#optimizer-resource').select_option('shared')
            open_settings(page)
            page.locator('[name="n"]').fill('21')
            page.locator('[data-draft="mode"][data-pos="全员逐站完成"]').click()
            apply_settings(page)
            assert saved(page)['n'] == 21 and saved(page)['mode'] == '全员逐站完成'
            optimizer(page)
            blocked(page)
            option(page, 'allowCapacity', True)
            open_detail(page, 'manual')
            expect(page.locator('#of-trial')).to_be_disabled()
            page.reload()
            optimizer(page)
            blocked(page)
            open_detail(page, 'manual')
            expect(page.locator('#of-trial')).to_be_disabled()

        def automatic_groups_manual():
            fixture = plan(n=20, mode='分组轮转', groups='', stations=[station('A', duration=120), station('B', duration=120)])
            page = attach(fixture)
            optimizer(page)
            option(page, 'allowModes', False)
            option(page, 'allowCapacity', True)
            page.locator('[data-of-num="cap0"]').fill('2')
            page.locator('[data-of-num="cap1"]').fill('2')
            open_detail(page, 'manual')
            page.locator('[data-of-num="target0"]').fill('2')
            page.locator('[data-of-num="target1"]').fill('2')
            page.locator('#of-trial').click()
            expect(page.locator('[data-of="manual"][aria-pressed="true"]')).to_have_text('手动方案', timeout=30000)
            expect(comparison(page, '开场至收尾')).to_have_text('20 分')
            assert saved(page)['groups'] == ''
            page.locator('[data-of="preview"]').click()
            expect(page.locator('[data-of="apply"]')).to_be_disabled()
            page.locator('#of-reviewed').check()
            page.locator('[data-of="apply"]').click()
            assert [s['cap'] for s in saved(page)['stations']] == [2, 2]
            open_settings(page)
            page.locator('[data-ui="format"][data-val="mixed"]').click()
            apply_settings(page)
            optimizer(page)
            expect(page.locator('#opt-page [data-of="undo"]')).to_be_visible()
            page.locator('#opt-page [data-of="undo"]').click()
            assert saved(page)['groups'] == '' and [s['cap'] for s in saved(page)['stations']] == [1, 1]
            assert saved(page)['format'] == 'mixed'

        def waves_and_limit():
            page = attach(plan(n=6, mode='分组轮转', groups=2, stations=[station('A'), station('B')]))
            optimizer(page)
            option(page, 'allowModes', False)
            open_detail(page, 'limits')
            number(page, 'arrivalsLimit', 1)
            ready(page)
            open_detail(page, 'all')
            expect(summary_metric(page, '到场波次')).to_have_text('1 波')
            expect(page.locator('[data-of-fold="pool"] summary')).to_contain_text('1 个符合条件')
            assert prefs(page)['options']['arrivalsLimit'] == 1
            navigate(page, 'arrivals')
            expect(page.locator('#arrivals-page .schedule-caption')).to_contain_text('1 个到场波次 · 2 个接待组')
            expect(page.locator('.arrival-table tbody tr')).to_have_count(2)
            expect(page.locator('.arrival-table tbody tr td:nth-child(2)')).to_have_text(['第 1 波', '第 1 波'])
            expect(page.locator('.arrival-table tbody tr td:nth-child(3)')).to_have_text(['1', '2'])

        def shared_undo():
            page = attach(plan(n=20, mode='分组轮转', groups=2, stations=[station('A', duration=120), station('B', duration=120)]))
            optimizer(page)
            option(page, 'allowModes', False)
            option(page, 'allowCapacity', True)
            page.locator('[data-of-num="cap0"]').fill('2')
            page.locator('[data-of-num="cap1"]').fill('2')
            ready(page)
            page.locator('[data-of="preview"]').click()
            page.locator('#of-reviewed').check()
            page.locator('[data-of="apply"]').click()
            assert [s['cap'] for s in saved(page)['stations']] == [2, 2]
            page.locator('#optimizer-resource').select_option('shared')
            page.locator('#opt-page [data-of="undo"]').click()
            assert [s['cap'] for s in saved(page)['stations']] == [1, 1]
            blocked(page)
            open_detail(page, 'manual')
            expect(page.locator('#of-trial')).to_be_disabled()
            assert prefs(page)['resource'] == 'shared'

        def onsite_limit():
            page = attach(plan())
            optimizer(page)
            option(page, 'allowModes', False)
            open_detail(page, 'limits')
            number(page, 'onsiteLimit', 2)
            ready(page)
            open_detail(page, 'all')
            expect(summary_metric(page, '峰值在场人数')).to_have_text('3 人')
            expect(page.locator('.of-summary')).to_contain_text('当前超出峰值在场人数上限')
            expect(page.locator('#advice')).to_contain_text('峰值在场人数超出上限')
            expect(page.locator('[data-of-fold="pool"] summary')).to_contain_text('0 个符合条件')
            expect(page.locator('[data-of="preview"]')).to_have_count(0)
            number(page, 'onsiteLimit', '1.5')
            expect(page.locator('#of-progress')).to_have_text('请检查优化条件')
            expect(page.locator('#of-error')).not_to_be_empty()
            expect(page.locator('[data-of-num="onsiteLimit"]')).to_have_attribute('aria-invalid', 'true')
            expect(page.locator('[data-of="preview"]')).to_have_count(0)
            number(page, 'onsiteLimit', 3)
            ready(page)
            expect(page.locator('[data-of-fold="pool"] summary')).to_contain_text('1 个符合条件')
            expect(page.locator('.of-summary')).not_to_contain_text('超出')
            assert prefs(page)['options']['onsiteLimit'] == 3

        def secondary_benefit():
            fixture = plan(n=20, arrivalLead=300, stations=[station('A', duration=120), station('B', duration=120)])
            page = attach(fixture)
            optimizer(page)
            option(page, 'allowModes', False)
            option(page, 'allowArrival', True)
            ready(page)
            expect(page.locator('#advice')).to_contain_text('人均少等')
            expect(page.locator('#of-output .of-add')).to_contain_text('辅助方案可人均少等')
            expect(page.locator('#of-output .of-add')).to_contain_text('到场波次增加 19 波')
            page.locator('#of-output [data-of="secondary"]').click()
            open_detail(page, 'all')
            expect(comparison(page, '人均累计等待')).to_have_text('0 秒')
            expect(comparison(page, '到场')).to_contain_text('20')
            expect(page.locator('[data-of="preview"]')).to_be_visible()
            assert saved(page)['arrivalMode'] == 'all'
            capture(page, 'secondary-benefit.png')

        def fixed_notice_stress():
            page = attach(plan(arrivalMode='auto'))
            optimizer(page)
            option(page, 'allowModes', False)
            ready(page)
            original = saved(page)
            open_detail(page, 'stress')
            page.locator('[data-of-num="percent"]').fill('50')
            page.locator('[data-of-set="policy"]').select_option('fixed')
            expect(page.locator('[data-of-fold="stress"]')).to_have_attribute('open', '')
            expect(page.locator('[data-of-num="percent"]')).to_have_value('50')
            page.locator('[data-of="stress"]').click()
            expect(page.locator('[data-of-set="policy"]')).to_have_value('fixed')
            expect(comparison(page, '人均累计等待', '#of-stress-result')).to_have_text('30 秒')
            expect(comparison(page, '人均在场时间', '#of-stress-result')).to_have_text('2 分')
            page.locator('[data-of-set="policy"]').select_option('replan')
            expect(page.locator('#of-stress-result table')).to_have_count(0)
            expect(page.locator('[data-of-fold="stress"]')).to_have_attribute('open', '')
            expect(page.locator('[data-of-num="percent"]')).to_have_value('50')
            page.locator('[data-of="stress"]').click()
            expect(page.locator('[data-of-set="policy"]')).to_have_value('replan')
            expect(comparison(page, '人均累计等待', '#of-stress-result')).to_have_text('0 秒')
            assert saved(page) == original
            evidence['stress'] = dict(percent=50, fixedMeanWait=30, replanMeanWait=0)
            capture(page, 'stress-notice-policy.png')

        def coverage_window():
            page = attach(plan(n=1, arrivalMode='auto', arrivalLead=300, stations=[station(duration=10)]))
            for slot, key, value in [(0, 'coverageDuration', '5 分 10 秒'), (1, 'earliestArrival', '-00:05:00')]:
                metric = page.locator(f'[data-ui="metric"][data-val="{slot}"]')
                metric.click()
                page.locator(f'[data-ui="setMetric"][data-val="{slot}-{key}"]').click()
                expect(metric.locator('.statNum')).to_have_attribute('title', value)
            optimizer(page)
            ready(page)
            open_detail(page, 'all')
            expect(summary_metric(page, '场地覆盖')).to_have_text('5 分 10 秒')
            evidence['coverage'] = dict(openingToClose=10, firstArrival=-300, coverageSeconds=310)

        def backup_context():
            page = attach(plan(n=20, stations=[station('A'), station('B')]))
            optimizer(page)
            option(page, 'allowCapacity', True)
            page.locator('[data-of-num="cap0"]').fill('3')
            page.locator('[data-of-num="cap1"]').fill('2')
            page.locator('[data-of-set="goal"]').select_option('wait')
            open_detail(page, 'limits')
            number(page, 'onsiteLimit', 7)
            page.locator('#optimizer-resource').select_option('shared')
            shared_backup = download_json(page)
            assert shared_backup['optimizerContext']['version'] == 1
            assert shared_backup['optimizerContext']['resource'] == 'shared'
            assert shared_backup['optimizerContext']['options']['onsiteLimit'] == 7
            destination = attach(shared_backup)
            optimizer(destination)
            expect(destination.locator('#optimizer-resource')).to_have_value('shared')
            blocked(destination)
            expect(destination.locator('[data-of-set="goal"]')).to_have_value('wait')
            expect(destination.locator('[data-of-num="cap0"]')).to_have_value('3')
            expect(destination.locator('[data-of-num="onsiteLimit"]')).to_have_value('7')
            page.locator('#optimizer-resource').select_option('independent')
            independent_backup = download_json(page)
            assert independent_backup['optimizerContext']['resource'] == 'independent'
            upload(destination, independent_backup)
            optimizer(destination)
            expect(destination.locator('#optimizer-resource')).to_have_value('shared')
            blocked(destination)
            unconfirmed_backup = copy.deepcopy(independent_backup)
            unconfirmed_backup['optimizerContext']['resource'] = 'unconfirmed'
            upload(destination, unconfirmed_backup)
            optimizer(destination)
            expect(destination.locator('#optimizer-resource')).to_have_value('shared')
            destination = attach(independent_backup)
            optimizer(destination)
            expect(destination.locator('#optimizer-resource')).to_have_value('unconfirmed')
            before_plan, before_preferences = saved(destination), prefs(destination)
            invalid = copy.deepcopy(independent_backup)
            invalid['n'] = 17
            invalid['optimizerContext']['options']['onsiteLimit'] = 1.5
            upload(destination, invalid, accepted=False)
            assert saved(destination) == before_plan and prefs(destination) == before_preferences
            invalid = copy.deepcopy(independent_backup)
            invalid['n'] = 18
            invalid['optimizerContext']['options']['capacityRanges'][0]['inputIndex'] = 19
            upload(destination, invalid, accepted=False)
            assert saved(destination) == before_plan and prefs(destination) == before_preferences
            invalid = copy.deepcopy(independent_backup)
            invalid['n'] = 19
            invalid['optimizerContext']['options'] = []
            upload(destination, invalid, accepted=False)
            assert saved(destination) == before_plan and prefs(destination) == before_preferences
            upload(destination, b'{', accepted=False)
            assert saved(destination) == before_plan and prefs(destination) == before_preferences
            destination.locator('[data-of-set="goal"]').select_option('peak')
            old = plan(version=3, n=4)
            del old['arrivalMode']
            upload(destination, old)
            assert saved(destination)['version'] == 4 and saved(destination)['arrivalMode'] == 'all'
            assert prefs(destination)['options']['goal'] == 'peak'
            evidence['backup'] = dict(sharedPreserved=True, existingSharedCannotBeClearedByImport=True, independentRequiresRecheck=True, invalidImportsAtomic=4, legacyVersion=3)

        def invalid_input_and_reload():
            page = attach(plan())
            ready(page)
            previous = saved(page)
            open_settings(page)
            page.locator('[name="n"]').fill('0')
            page.locator('[data-ui="applyEdit"]').click()
            expect(page.locator('#editError')).to_be_visible()
            expect(page.locator('#estimate')).to_be_empty()
            expect(page.locator('#mainModal:modal')).to_be_visible()
            assert saved(page) == previous
            # Invalid edits stay in a modal draft. The active plan remains valid.
            page.reload()
            assert saved(page) == previous
            page.locator('[data-ui="library"]').click()
            page.locator('[data-ui="restoreDraft"]').click()
            expect(page.locator('[name="n"]')).to_have_value('0')
            expect(page.locator('#editError')).to_be_visible()
            page.locator('[name="n"]').fill('4')
            expect(page.locator('#editError')).to_be_hidden()
            apply_settings(page)
            ready(page)
            assert saved(page)['n'] == 4
            assert download_json(page)['n'] == 4
            page.locator('[data-ui="library"]').click()
            expect(page.locator('[data-ui="restoreDraft"]')).to_have_count(0)

        def responsive_widths():
            widths = [360, 390, 768, 1100, 1440]
            snapshots = []
            fixture = plan(n=20, arrivalLead=300, stations=[station('A', duration=120), station('B', duration=120)])
            for width in widths:
                page = attach(fixture, width=width)
                optimizer(page)
                option(page, 'allowArrival', True)
                ready(page)
                size = page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')
                assert size['scroll'] <= size['width'], size
                snapshots.append(size)
                capture(page, f'width-{width}.png')
            evidence['responsive'] = snapshots

        def offline_file():
            context = browser.new_context(viewport=dict(width=1440, height=1000), accept_downloads=True)
            contexts.append(context)
            seed_existing_plan(context)
            page = context.new_page()
            external = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('worker', lambda worker: workers.append(worker.url))
            page.on('request', lambda request: external.append(request.url) if request.url.startswith(('http://', 'https://')) else None)
            page.goto((ROOT / 'index.html').as_uri(), wait_until='domcontentloaded')
            ready(page)
            backup = download_json(page)
            assert backup['optimizerContext']['version'] == 1
            assert backup['n'] == 24 and len(backup['stations']) == 5
            open_export(page)
            with page.expect_download() as pending:
                page.locator('[data-ui="xlsx"]').click()
            with zipfile.ZipFile(pending.value.path()) as workbook:
                assert workbook.testzip() is None
                sheets = [name for name in workbook.namelist() if name.startswith('xl/worksheets/sheet') and name.endswith('.xml')]
                assert len(sheets) == 4
            open_export(page)
            with page.expect_download() as pending:
                page.locator('[data-ui="csv"]').click()
            csv = Path(pending.value.path()).read_text(encoding='utf-8-sig')
            assert '到场波次' in csv and len(csv.splitlines()) > 120
            assert external == [], external
            evidence['offline'] = dict(scheme='file', automaticAnalysisReady=True, jsonContext=True, xlsxSheets=4, csvRows=len(csv.splitlines()), externalRequests=external)
            capture(page, 'offline-file.png')

        run('Empty home creates a fresh draft without presets and requires a station', empty_workbench)
        run('Create, preview and save a staged plan with one device, then copy, reopen and update', create_save_and_share)
        run('Overview undo, draft recovery, station identity, breaks and drag cancellation', station_drop)
        run('Phase moves protect fixed groups, the last active site and rotation-end breaks', phase_drop)
        run('Touch drag reorders the station list at 390px', touch_drop)
        run('Station durations and units stay together across desktop widths', time_columns)
        run('My plans exports current and saved versions separately in all four formats', library_exports)
        run('Uniform overview digits and visible subpixel gaps at five widths, rest shortcut', overview_spacing)
        run('Local plans are separate across browser profiles and shared by tabs in one profile', local_profiles)
        run('Migrated station IDs survive reload and dragging out of a dialog keeps edits open', drag_selection)
        run('Hidden lead changes invalidate cached candidates and confirmation uses 840 seconds / 7 people', hidden_lead_cache)
        run('Shared resources remain blocked after participant/mode edits and reload', shared_sticky)
        run('Automatic group count supports manual joint capacity trials, confirmation and undo', automatic_groups_manual)
        run('A shared-resource declaration made after application survives undo and keeps analysis blocked', shared_undo)
        run('Two reception groups at one instant count as one arrival wave and satisfy limit one', waves_and_limit)
        run('Onsite limit checks candidates, rejects fractions and restores valid analysis', onsite_limit)
        run('Meaningful secondary benefits and their arrival cost appear directly and open a full comparison', secondary_benefit)
        run('Fixed-notice duration stress reports 30 seconds waiting while replanning reports zero', fixed_notice_stress)
        run('Early attendance displays a 310-second coverage window for a 10-second task', coverage_window)
        run('JSON restores optimization context, preserves shared blocks, rechecks independence and rejects invalid imports atomically', backup_context)
        run('Invalid drafts block application, survive reload without changing the active plan and export after repair', invalid_input_and_reload)
        run('Real HTTP page has no document overflow at 360 / 390 / 768 / 1100 / 1440 pixels', responsive_widths)
        run('Offline file startup analyzes automatically and exports JSON context, XLSX and CSV without external requests', offline_file)
        if errors:
            failures.append(dict(name='No browser page errors', error=errors))
        if not workers:
            failures.append(dict(name='Real Worker creation', error='No worker was created'))
        evidence['workersCreated'] = len(workers)
        for context in contexts:
            context.close()
        browser.close()
    server.shutdown()
    server.server_close()
    report = dict(reviewBrowserChecks=len(checks), failed=len(failures), checks=checks, failures=failures, pageErrors=errors, evidence=evidence)
    RESULT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(dict(reviewBrowserChecks=len(checks), failed=len(failures), pageErrors=errors, workersCreated=len(workers), result=str(RESULT)), ensure_ascii=False), flush=True)
    return 1 if failures else 0


if __name__ == '__main__':
    raise SystemExit(main())
