"""End-to-end automatic advice checks. Only synthetic plans and isolated storage."""
import copy,json,os
from browser_fixtures import seed_existing_plan
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
HTML=(ROOT/'index.html').read_text(encoding='utf-8')
OUT=Path(os.environ.get('TESTFLOW_SCREENSHOTS','test-results/auto-advice'));OUT.mkdir(parents=True,exist_ok=True)
checks=[];errors=[];pages=[]
def check(name):checks.append(name);print('PASS: '+name,flush=True)
def attach(browser,width=1440,init=''):
    context=browser.new_context(viewport={'width':width,'height':1000},reduced_motion='reduce')
    context.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html; charset=utf-8',body=HTML))
    seed_existing_plan(context)
    if init:context.add_init_script(init)
    page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));workers=[];page.on('worker',lambda w:workers.append(w));page.goto('http://testflow.test/');pages.append(page)
    return page,workers

def storage(page,key):
    return page.evaluate("key => JSON.parse(localStorage.getItem(key))",key)
def saved(page):return storage(page,'testflow-studio-v1')['state']
def options(page):return storage(page,'testflow-studio-optimizer-v2')['options']
def ready(page):
    # The comparison is rendered in the background even when its page is hidden.
    expect(page.locator('#of-output .of-status')).to_contain_text('已比较',timeout=45000)
    expect(page.locator('#of-output .of-summary')).to_have_count(1)
def imported(page,plan):
    page.locator('[data-ui="library"]').click()
    page.locator('#file').set_input_files({'name':'synthetic.json','mimeType':'application/json','buffer':json.dumps(plan,ensure_ascii=False).encode()})
    page.locator('[data-ui="confirmLoad"]').click()
    expect(page.locator('#toast')).to_contain_text('已载入方案')
    expect(page.locator('#home-page')).to_be_visible()
def nav(page,name):
    page.locator('#globalNav [data-val="'+name+'"]').click()
    expect(page.locator('#'+name+'-page')).to_be_visible()
def open_detail(page,name):
    el=page.locator('[data-of-fold="'+name+'"]')
    if not el.evaluate('(el)=>el.open'):el.locator('summary').first.click()
def no_overflow(page):assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
def baseline_check(page):
    return page.evaluate("""()=>{const raw=JSON.parse(localStorage.getItem('testflow-studio-v1')).state;const o=JSON.parse(localStorage.getItem('testflow-studio-optimizer-v2')).options;const r=TestFlowOptimizer.search(raw,o);return {tested:r.tested,complete:r.complete,after:TestFlowOptimizer.apply(raw,r.recommendation||r.current)}}""")
def open_preview(page):
    page.locator('#advice [data-of="details"]').click()
    expect(page.locator('#opt-page')).to_be_visible()
    page.locator('[data-of="preview"]').click()
    expect(page.locator('#of-modal')).to_be_visible()
    expect(page.locator('#of-modal [data-of="apply"]')).to_be_disabled()
def edit_people(page,n):
    page.locator('#quick [data-val="count"]').click()
    page.locator('#editorForm [name="n"]').fill(str(n))
    page.locator('[data-ui="applyEdit"]').click()
    expect(page.locator('#mainModal')).to_be_hidden()
    assert int(saved(page)['n'])==n

with sync_playwright() as p:
    executable=os.environ.get('TESTFLOW_CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/lib/chromium/chromium').is_file() and Path('/usr/bin/chromium').is_file() else None)
    browser=p.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox'])
    try:
        page,workers=attach(browser);initial=saved(page);ready(page)
        expect(page.locator('#globalNav [data-val="home"]')).to_have_attribute('aria-current','page')
        expect(page.locator('#of-output .of-status')).to_contain_text('已比较 2 个方案')
        # The regular search and the non-binding one-unit capacity probe use separate workers.
        assert saved(page)==initial and len(workers)==2
        assert not options(page)['allowRotation'] and not options(page)['allowArrival'] and not options(page)['allowCapacity']
        check('Opening a valid plan runs both the approved search and a separate capacity probe without expanding permissions')
        expect(page.locator('#advice')).to_contain_text('30 米冲刺增设 1 个工位')
        expect(page.locator('#advice .of-message')).to_have_text('若 30 米冲刺增设 1 个工位，预计节省 2 分 15 秒')
        expect(page.locator('#of-output .of-summary')).to_contain_text('按现有容量，建议维持排程')
        expect(page.locator('[data-of="preview"]')).to_have_count(0)
        page.locator('#advice [data-of="inspect"]').click()
        expect(page.locator('#of-modal')).to_contain_text('从 1 增至 2')
        expect(page.locator('#of-modal [data-of="apply"]')).to_have_count(0)
        page.locator('#of-modal [data-of="include"]').wait_for()
        page.get_by_role('button',name='暂不增加',exact=True).click()
        assert saved(page)==initial and not options(page)['allowCapacity']
        check('A hypothetical opportunity requires capacity confirmation and cannot directly apply a change')
        count=len(workers);nav(page,'opt')
        expect(page.locator('#of-output .of-summary')).to_be_visible()
        expect(page.locator('#of-output [data-of="rerun"]')).to_have_text('重新比较')
        nav(page,'home')
        for axis in ['1','0']:
            page.locator('[data-ui="axis"][data-val="'+axis+'"]').click()
        page.locator('[data-ui="zoom"]').click()
        page.locator('[data-ui="setZoom"][data-val="2"]').click()
        page.locator('[data-ui="metric"][data-val="0"]').click()
        page.locator('[data-ui="setMetric"][data-val="0-people"]').click()
        expect(page.locator('[data-ui="metric"][data-val="0"]')).to_contain_text('测试人数')
        page.set_viewport_size({'width':1380,'height':950});page.wait_for_timeout(700)
        assert len(workers)==count and saved(page)==initial
        check('Detail page, views, zoom, metric choices and resize reuse the completed analysis without recalculation')
        sequential=copy.deepcopy(initial)
        sequential.update(n=10,mode='全员逐站完成',groups='',arrivalMode='all',arrivalLead=0,prep=0,close=0,buffer=0,breaks=[])
        sequential['stations']=[dict(initial['stations'][0],name='测试 A',cap=1,duration=60,reset=0,gap=0),dict(initial['stations'][0],name='测试 B',cap=1,duration=120,reset=0,gap=0)]
        imported(page,sequential);sequential=saved(page);ready(page)
        ids=[s['id'] for s in sequential['stations']]
        assert ids[0]==initial['stations'][0]['id'] and ids[1] and len(set(ids))==2
        check('Cloned stations with duplicate identifiers are isolated during import')
        expect(page.locator('#advice .of-message')).to_have_text('改为个人流水线，预计节省 9 分')
        baseline=baseline_check(page);expected=baseline['after']
        assert baseline['complete'] and baseline['tested']==2 and expected['mode']=='个人流水线' and saved(page)==sequential
        open_preview(page)
        page.get_by_role('button',name='保留当前方案',exact=True).click()
        assert saved(page)==sequential
        nav(page,'home');open_preview(page)
        page.locator('#of-reviewed').check()
        page.locator('#of-modal [data-of="apply"]').click()
        assert saved(page)==expected;ready(page)
        nav(page,'home')
        expect(page.locator('#advice')).to_contain_text('已应用调整')
        nav(page,'opt');page.locator('#of-output [data-of="undo"]').click()
        assert saved(page)==sequential;ready(page)
        check('Savings, comparison, explicit review and confirmation work from the results page; undo restores the entire plan')
        nav(page,'home');count=len(workers)
        page.locator('#quick [data-val="count"]').click()
        people=page.locator('#editorForm [name="n"]')
        for value in ['21','22','23','24','25']:people.fill(value)
        expect(people).to_be_focused()
        expect(page.locator('#estimate')).to_contain_text('1 时 15 分')
        assert saved(page)==sequential and len(workers)==count
        page.locator('[data-ui="applyEdit"]').click();ready(page)
        assert int(saved(page)['n'])==25 and len(workers)==count+1
        expect(page.locator('#of-output .of-status')).to_contain_text('已比较 2 个方案')
        check('Rapid schedule edits preview the final time without stealing focus and analyze only the committed plan')
        page.locator('#quick [data-val="count"]').click()
        people.fill('0');page.locator('[data-ui="applyEdit"]').click()
        expect(page.locator('#editError')).to_be_visible()
        expect(page.locator('#estimate')).to_be_empty()
        assert page.locator('#mainModal').evaluate("el => el.matches(':modal')")
        assert int(saved(page)['n'])==25 and len(workers)==count+1
        people.fill('26');page.locator('[data-ui="applyEdit"]').click();ready(page)
        assert int(saved(page)['n'])==26
        check('Invalid drafts cannot replace the plan or expose actions through the modal; correction resumes analysis')
        nav(page,'opt');open_detail(page,'limits')
        limit=page.locator('[data-of-num="totalLimit"]')
        count=len(workers)
        for value in ['18','12','6','0']:limit.fill(value)
        ready(page);expect(limit).to_be_focused()
        # No eligible recommendation triggers the separate capacity probe.
        assert len(workers)==count+2 and options(page)['totalLimit']==0
        expect(page.locator('#advice')).to_contain_text('暂未找到达标方案')
        expect(page.locator('[data-of="preview"]')).to_have_count(0)
        expect(page.locator('#of-output .of-summary')).to_contain_text('当前超出开场至收尾上限')
        expect(page.locator('[data-of-fold="pool"] summary')).to_contain_text('0 个符合条件')
        limit.fill('');page.locator('[data-of-set="goal"]').select_option('wait');ready(page)
        expect(page.locator('#advice')).to_contain_text('人均少等 25 分')
        expect(page.locator('#of-output .of-summary')).to_contain_text('人均少等 25 分')
        check('Rapid optimization inputs are debounced; goal and limit edits refresh the summary and details without losing focus')
        page.locator('[data-of-toggle="allowCapacity"]').check()
        page.locator('[data-of-num="cap0"]').fill('2');page.locator('[data-of-num="cap1"]').fill('2')
        open_detail(page,'manual')
        target=page.locator('[data-of-num="target0"]')
        target.fill('2');target.focus()
        ready(page);expect(target).to_have_value('2');expect(target).to_be_focused()
        before=saved(page);page.locator('#of-trial').click()
        manual=page.locator('.of-switch [data-of="manual"]')
        expect(manual).to_have_attribute('aria-pressed','true',timeout=20000)
        page.wait_for_timeout(900);expect(manual).to_have_attribute('aria-pressed','true')
        expect(page.locator('#of-output .of-summary')).to_contain_text('测试 A工位数由 1 调为 2')
        assert saved(page)==before
        check('Automatic completion does not reset manual drafts, steal focus, overwrite manual results or apply trial parameters')
        page.locator('#optimizer-resource').select_option('shared');count=len(workers);page.wait_for_timeout(800)
        expect(page.locator('#of-progress')).to_have_text('已暂停方案优化')
        expect(page.locator('#advice .of-message')).to_have_text('有共享资源尚未登记，已暂停优化')
        expect(page.locator('[data-of="preview"]')).to_have_count(0)
        expect(page.locator('#of-trial')).to_be_disabled()
        assert len(workers)==count
        page.locator('#optimizer-resource').select_option('independent');ready(page)
        check('Known shared resources stop unsupported automatic recommendations; valid resource changes resume analysis')
        open_detail(page,'criteria');minimum=page.locator('[data-of-num="minSeconds"]')
        minimum.fill('-1')
        expect(page.locator('#of-progress')).to_have_text('请检查优化条件')
        expect(page.locator('[data-of="preview"]')).to_have_count(0)
        nav(page,'home');expect(page.locator('#advice')).to_contain_text('请核对优化条件')
        nav(page,'opt');expect(page.locator('#of-trial')).to_be_disabled()
        minimum.fill('60');ready(page)
        check('Invalid optimization drafts cannot expose old advice and recover automatically when corrected')
        nav(page,'home');page.locator('#advice [data-of="hide"]').click()
        expect(page.locator('#advice')).to_be_hidden()
        nav(page,'opt');page.locator('[data-of-set="goal"]').select_option('time');ready(page)
        nav(page,'home');expect(page.locator('#advice')).to_be_hidden()
        page.reload();ready(page);expect(page.locator('#advice')).to_be_hidden()
        edit_people(page,27);ready(page);expect(page.locator('#advice')).to_be_visible()
        check('Dismissal survives automatic results, preference changes and reload; only actual plan changes reset it')
        nav(page,'opt');page.locator('[data-of-toggle="allowCapacity"]').uncheck()
        page.locator('[data-of-toggle="allowRotation"]').check();page.locator('[data-of-toggle="allowArrival"]').check()
        large=copy.deepcopy(initial);large.update(n=500,stations=[dict(initial['stations'][0],id='large-'+str(i),name='S'+str(i),duration=30+i,cap=5) for i in range(20)])
        imported(page,large);nav(page,'opt');page.locator('[data-of="pause"]').click()
        expect(page.locator('#of-progress')).to_have_text('已暂停分析');count=len(workers)
        nav(page,'home');page.wait_for_timeout(900)
        expect(page.locator('#advice')).to_contain_text('方案分析已暂停')
        assert len(workers)==count
        edit_people(page,499);ready(page)
        check('Large automatic analyses can be paused; views do not restart them, and subsequent plan edits do')
        no_worker,_=attach(browser,init='window.Worker=undefined');ready(no_worker)
        broken_worker,_=attach(browser,init="window.Worker=function(){throw new Error('fixture constructor failure')}");ready(broken_worker)
        for fallback in [no_worker,broken_worker]:
            expect(fallback.locator('#advice')).to_contain_text('预计节省 2 分 15 秒')
            assert saved(fallback)==initial
        check('Automatic analysis works when Worker is unavailable or construction fails')
        for width in [320,390,768,1280]:
            mobile,_=attach(browser,width);ready(mobile);no_overflow(mobile)
            imported(mobile,sequential);ready(mobile);no_overflow(mobile)
            expect(mobile.locator('#advice .of-message')).to_have_text('改为个人流水线，预计节省 9 分')
            change=mobile.locator('#advice .of-message>span').bounding_box()
            gain=mobile.locator('#advice .of-message>strong').bounding_box()
            assert gain['y']>change['y']+2 or gain['x']>change['x'], (width,change,gain)
            mobile.locator('#advice').screenshot(path=str(OUT/f'automatic-advice-{width}.png'))
            open_preview(mobile);no_overflow(mobile)
            box=mobile.locator('#of-modal').bounding_box();assert box['width']<=width
            mobile.screenshot(path=str(OUT/f'automatic-confirmation-{width}.png'));mobile.close()
        check('Advice and explicit confirmation retain responsive layouts at 320, 390, 768 and 1280 pixels')
        sample,_=attach(browser,390)
        longer=copy.deepcopy(sequential)
        longer.update(n=61)
        longer['stations'][0]['duration']=65
        imported(sample,longer);ready(sample);no_overflow(sample)
        expect(sample.locator('#advice .of-message')).to_have_text('改为个人流水线，预计节省 1 小时 5 分')
        check('Automatic advice presents the action before the projected benefit and uses natural hour units')
        assert not errors,errors
        print(json.dumps({'automaticAdviceBrowserChecks':len(checks),'checks':checks,'pageErrors':errors},ensure_ascii=False),flush=True)
    except Exception:
        print(json.dumps({'checksBeforeFailure':checks,'pageErrors':errors},ensure_ascii=False),flush=True)
        for i,page in enumerate(pages):
            try:
                if not page.is_closed():
                    page.screenshot(path=str(OUT/f'auto-failure-{i}.png'),full_page=True)
                    (OUT/f'auto-failure-{i}.txt').write_text(page.locator('body').inner_text(),encoding='utf-8')
            except Exception:pass
        raise
    finally:browser.close()
