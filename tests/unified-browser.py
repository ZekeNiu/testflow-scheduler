"""Unified optimizer end-to-end regression, using synthetic plans only.
Replaces obsolete separate-tab expectations, while preserving their coverage.
"""
import copy, json, os, traceback, zipfile
from pathlib import Path
from browser_fixtures import bundled_plan_html, seed_existing_plan
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
HTML=(ROOT/'index.html').read_text(encoding='utf-8')
OUT=Path(os.environ.get('TESTFLOW_SCREENSHOTS','test-results/unified'));OUT.mkdir(parents=True,exist_ok=True)
checks=[];errors=[];pages=[]

def check(name):
    checks.append(name);print('PASS: '+name,flush=True)
def attach(browser,width=1440,worker=True,storage=True):
    context=browser.new_context(viewport={'width':width,'height':1000},reduced_motion='reduce',accept_downloads=True)
    html=HTML if storage else bundled_plan_html(HTML)
    context.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html; charset=utf-8',body=html))
    if storage:seed_existing_plan(context)
    if not worker:context.add_init_script('window.Worker=undefined')
    if not storage:context.add_init_script("Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new Error('storage unavailable fixture')}})")
    page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://testflow.test/');pages.append(page)
    return page

def saved(page):
    return page.evaluate("JSON.parse(localStorage.getItem('testflow-studio-v1')).state")

def nav(page, key):
    item=page.locator(f'#globalNav [data-val="{key}"]')
    item.click()
    expect(item).to_have_attribute('aria-current','page')
    expect(page.locator(f'#{key}-page')).to_be_visible()

def ui(page, key, value=None):
    button=page.locator(f'[data-ui="{key}"]'+('' if value is None else f'[data-val="{value}"]'))
    button.click()

def import_plan(page,plan):
    before=saved(page)
    ui(page,'library')
    page.locator('#file').set_input_files({'name':'fixture.json','mimeType':'application/json','buffer':json.dumps(plan,ensure_ascii=False).encode()})
    expect(page.locator('#saveOld')).to_be_checked()
    assert saved(page)==before
    ui(page,'confirmLoad')
    expect(page.locator('#toast')).to_contain_text('已载入方案')
    assert saved(page)==plan
    nav(page,'opt')

def open_detail(page,key):
    el=page.locator(f'[data-of-fold="{key}"]')
    if not el.evaluate('el=>el.open'):
        el.locator('summary').click()
    expect(el).to_have_attribute('open','')

def generate(page, count=None):
    # A change launches a debounced search. Wait for its result, not a timer.
    expect(page.locator('#of-output .of-summary')).to_be_visible(timeout=45000)
    expect(page.locator('[data-of="pause"]')).to_have_count(0)
    if count is not None:
        expect(page.locator('.of-status span')).to_have_text(f'已比较 {count} 个方案')
        expect(page.locator('.of-pool tbody tr')).to_have_count(count)

def manual(page):
    generate(page)
    open_detail(page,'manual')
    page.locator('#of-trial').click()
    expect(page.locator('[data-of="manual"]')).to_have_attribute('aria-pressed','true',timeout=20000)
    expect(page.locator('#of-trial')).to_have_text('比较手动方案')
    expect(page.locator('#of-output .of-table').first).to_contain_text('手动方案')

def number(page,key):
    return page.locator(f'[data-of-num="{key}"]')

def num(page,key,value):
    if key.endswith('Limit'):
        open_detail(page,'limits')
    elif key in ('maxCandidates','minSeconds'):
        open_detail(page,'criteria')
    elif key.startswith('target'):
        open_detail(page,'manual')
    number(page,key).fill(str(value))

def option(page,key,value):
    page.locator(f'[data-of-toggle="{key}"]').set_checked(value)

def cap(page,index,value):num(page,f'cap{index}',value)
def target(page,index,value):num(page,f'target{index}',value)

def confirm(page):
    page.locator('[data-of="preview"]').click()
    expect(page.locator('#of-modal')).to_be_visible()
    expect(page.locator('#of-modal tbody tr')).to_have_count(10)
    expect(page.locator('[data-of="apply"]')).to_be_disabled()
    page.locator('#of-reviewed').check()
    page.locator('[data-of="apply"]').click()
    expect(page.locator('#of-modal')).to_be_hidden()

def people(page,n):
    nav(page,'home')
    ui(page,'config','count')
    page.locator('#editorForm input[name=n]').fill(str(n))
    ui(page,'applyEdit')
    expect(page.locator('#mainModal')).to_be_hidden()
    assert saved(page)['n']==n

def select_metric(page):
    ui(page,'metric',0)
    ui(page,'setMetric','0-people')
    expect(page.locator('.statLabel').first).to_have_text('测试人数')

def download_file(page,fmt):
    ui(page,'library')
    ui(page,'export','current')
    with page.expect_download() as download:
        ui(page,fmt)
    return Path(download.value.path())

def assert_no_overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')

with sync_playwright() as pw:
    executable=os.environ.get('TESTFLOW_CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').is_file() and Path('/usr/lib/chromium/chromium').is_file() else None)
    browser=pw.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox'])
    try:
        page=attach(browser);initial=saved(page)
        expect(page.locator('#globalNav button')).to_have_count(4)
        expect(page.locator('#globalNav [data-val=opt]')).to_have_count(1)
        expect(page.locator('#globalNav [data-val=capacity]')).to_have_count(0)
        expect(page.locator('.operations-table th')).to_have_count(9)
        expect(page.locator('.operations-table .diagnostic-badge')).to_have_count(0)
        expect(page.locator('#advice .of-advice')).to_have_count(1)
        expect(page.locator('#advice')).to_contain_text('30 米冲刺增设 1 个工位')
        page.locator('#globalNav [data-val=home]').focus()
        for key in ['details','arrivals','opt']:
            page.keyboard.press('Tab')
            expect(page.locator(f'#globalNav [data-val="{key}"]')).to_be_focused()
        page.keyboard.press('Enter')
        expect(page.locator('#globalNav [data-val=opt]')).to_have_attribute('aria-current','page')
        check('Single optimization view, factual station table, one automatic suggestion and keyboard navigation')
        workers=[];page.on('worker',lambda w:workers.append(w))
        page.locator('#of-output [data-of="rerun"]').click()
        generate(page,2)
        expect(page.locator('[data-of-fold=limits] summary')).to_contain_text('不限')
        assert saved(page)==initial and workers
        open_detail(page,'all')
        expect(page.locator('.of-overview>div')).to_have_count(10)
        check('Default fixed-capacity worker comparison, complete metrics and no plan mutation')
        option(page,'allowRotation',True);option(page,'allowArrival',True);generate(page,14)
        expect(page.locator('.of-summary .of-note')).to_contain_text('增加')
        expected=page.evaluate("""()=>{const p=JSON.parse(localStorage.getItem('testflow-studio-v1')).state,o=JSON.parse(localStorage.getItem('testflow-studio-optimizer-v2')).options;return TestFlowOptimizer.apply(p,TestFlowOptimizer.search(p,o).recommendation)}""")
        page.locator('[data-of="preview"]').click()
        expect(page.locator('[data-of="apply"]')).to_be_disabled()
        assert saved(page)==initial
        page.get_by_role('button',name='保留当前方案',exact=True).click()
        assert saved(page)==initial
        confirm(page);assert saved(page)==expected
        assert saved(page)['stations']==initial['stations'] and saved(page)['breaks']==initial['breaks']
        nav(page,'home');expect(page.locator('.operations-table th')).to_have_count(9)
        nav(page,'opt');page.locator('#opt-page [data-of=undo]').click();assert saved(page)==initial
        check('Preview cancellation, explicit protocol confirmation, application consistency, cross-view undo')
        joint=dict(initial,n=20,mode='分组轮转',groups=2,arrivalMode='all',arrivalLead=0,prep=0,close=0,buffer=0,breaks=[],stations=[dict(initial['stations'][0],id='joint-A',name='A',cap=1,duration=120,reset=0,gap=0),dict(initial['stations'][0],id='joint-B',name='B',cap=1,duration=120,reset=0,gap=0)])
        import_plan(page,joint)
        for k in ['allowModes','allowRotation','allowArrival']:option(page,k,False)
        option(page,'allowCapacity',True)
        expect(number(page,'cap0')).to_have_value('1');expect(number(page,'cap1')).to_have_value('1')
        cap(page,0,2);cap(page,1,2);generate(page,4)
        expect(page.locator('.of-summary')).to_contain_text('A工位数由 1 调为 2')
        expect(page.locator('.of-summary')).to_contain_text('B工位数由 1 调为 2')
        confirm(page);assert [s['cap'] for s in saved(page)['stations']]==[2,2]
        page.locator('#opt-page [data-of=undo]').click();assert saved(page)==joint
        check('Joint bottleneck improvement, conservative capacity defaults and atomic multi-station undo')
        cap(page,0,2);cap(page,1,2);open_detail(page,'manual')
        expect(number(page,'target0')).to_have_attribute('max','2')
        target(page,0,2);target(page,1,2);manual(page);assert saved(page)==joint
        expect(page.locator('#of-output .of-table tbody tr').first).to_contain_text('20 分')
        num(page,'totalLimit',19);manual(page)
        expect(page.locator('.of-summary')).to_contain_text('该方案超出开场至收尾上限')
        expect(page.locator('[data-of=preview]')).to_have_count(0)
        page.locator('#of-output [data-of=rerun]').click();generate(page,4)
        expect(page.locator('[data-of-fold=pool] summary')).to_contain_text('0 个符合条件')
        expect(page.locator('.of-pool tbody small')).to_have_count(4)
        expect(page.locator('[data-of=preview]')).to_have_count(0)
        num(page,'totalLimit',20);manual(page);expect(page.locator('[data-of=preview]')).to_be_visible()
        check('Manual vectors and automatic search share resource bounds, upper-limit checks and application restrictions')
        target(page,0,'');nav(page,'home');ui(page,'axis',1);nav(page,'opt')
        expect(number(page,'target0')).to_have_value('');page.locator('#of-trial').click()
        expect(page.locator('#of-trial-error')).to_contain_text('整数')
        expect(page.locator('[data-of=manual]')).to_have_count(0)
        target(page,0,3);page.locator('#of-trial').click();expect(page.locator('#of-trial-error')).to_contain_text('超过')
        target(page,0,2);manual(page)
        check('Invalid manual drafts persist across views and cannot exceed available resources')
        open_detail(page,'stress');num(page,'percent',10);page.locator('[data-of=stress]').click()
        expect(page.locator('#of-stress-result')).to_contain_text('调整后超出开场至收尾上限',timeout=20000)
        expect(page.locator('#of-stress-result tbody tr').first.locator('td').nth(1)).to_have_text('22 分')
        assert saved(page)==joint
        num(page,'percent',15);expect(page.locator('#of-stress-result')).to_be_empty()
        check('Duration scenario compares both plans, invalidates edited results and never changes nominal parameters')
        page.locator('#optimizer-resource').select_option('shared')
        expect(page.locator('#of-progress')).to_have_text('已暂停方案优化')
        expect(page.locator('#of-trial')).to_be_disabled()
        expect(page.locator('#of-output [data-of=rerun]')).to_have_count(0)
        expect(page.locator('[data-of=preview]')).to_have_count(0);assert saved(page)==joint
        page.locator('#optimizer-resource').select_option('independent');num(page,'totalLimit','')
        check('Known shared resources block unsupported recommendations rather than implying feasibility')
        num(page,'maxCandidates',1);generate(page)
        expect(page.locator('.of-status')).to_contain_text('已比较 1 个方案，共 4 个组合，仅显示已计算结果')
        num(page,'maxCandidates',600);num(page,'minSeconds',-1)
        expect(number(page,'minSeconds')).to_have_attribute('aria-invalid','true')
        nav(page,'arrivals');nav(page,'opt')
        expect(page.locator('#of-progress')).to_have_text('请检查优化条件')
        expect(page.locator('#of-trial')).to_be_disabled()
        num(page,'minSeconds',60);expect(page.locator('#of-trial')).to_be_enabled()
        check('Bounded-search honesty and persistent invalid preference drafts')
        generate(page,4);people(page,21);nav(page,'opt')
        expect(number(page,'cap0')).to_have_value('2')
        expect(number(page,'cap1')).to_have_value('2')
        generate(page,4)
        assert saved(page)['n']==21
        expect(page.locator('#of-output .of-table tbody tr').first).to_contain_text('44 分')
        replacement=copy.deepcopy(joint)
        for index,site in enumerate(replacement['stations']):site['id']=f'other-{index}'
        import_plan(page,replacement);generate(page,1)
        expect(number(page,'cap0')).to_have_value('1')
        expect(number(page,'cap1')).to_have_value('1')
        expect(page.locator('[data-of=preview]')).to_have_count(0)
        check('Editing headcount recalculates with retained station limits, replacing stations resets them')
        import_plan(page,joint);cap(page,0,2);cap(page,1,2);generate(page,4);confirm(page)
        people(page,21);expect(page.locator('[data-of=undo]')).to_have_count(0)
        check('Undo cannot overwrite subsequent actual plan edits')
        import_plan(page,joint);num(page,'meanLimit',9999);cap(page,0,2);cap(page,1,2);generate(page,4)
        expect(page.locator('.of-summary')).not_to_contain_text('上限')
        nav(page,'home');expect(page.locator('#advice')).to_contain_text('预计节省')
        page.locator('[data-of=hide]').click();expect(page.locator('#advice')).to_be_hidden()
        nav(page,'opt');num(page,'meanLimit',0);generate(page,4)
        nav(page,'home');expect(page.locator('#advice')).to_be_hidden()
        page.reload();nav(page,'opt');generate(page)
        expect(number(page,'meanLimit')).to_have_value('0')
        nav(page,'home');expect(page.locator('#advice')).to_be_hidden()
        assert saved(page)==joint
        check('Single advisory dismissal survives preferences, trials, tab changes and real localStorage reload')
        people(page,22);expect(page.locator('#advice')).to_be_visible()
        nav(page,'opt');num(page,'meanLimit','')
        import_plan(page,initial)
        for k in ['allowModes','allowRotation','allowArrival']:option(page,k,True)
        rest=dict(initial,breaks=[{'name':'统一休息','enabled':True,'afterStage':2,'duration':300}]);import_plan(page,rest);generate(page,4)
        expect(page.locator('#of-output')).to_contain_text('已保留统一休息的位置和时长')
        check('Overall-rest semantics remain protected across organizational alternatives')
        large=dict(initial,n=500,stations=[dict(initial['stations'][0],id='large-'+str(i),name='站点'+str(i),duration=30+i,cap=5) for i in range(20)])
        import_plan(page,large);page.locator('[data-of=pause]').click()
        expect(page.locator('#of-progress')).to_contain_text('已暂停分析')
        page.wait_for_timeout(500)
        expect(page.locator('#of-output .of-summary')).to_have_count(0)
        assert saved(page)==large
        check('Large calculations remain cancellable without stale result application')
        import_plan(page,initial)
        exported=json.loads(download_file(page,'json').read_text(encoding='utf-8'))
        assert all(exported[k]==v for k,v in initial.items());assert len(exported['metricCards'])==4
        csv=download_file(page,'csv').read_text(encoding='utf-8-sig')
        assert '身高体重' in csv and len(csv.splitlines())>initial['n']*len(initial['stations'])
        with zipfile.ZipFile(download_file(page,'xlsx')) as book:
            assert 'xl/workbook.xml' in book.namelist();assert len([n for n in book.namelist() if n.startswith('xl/worksheets/sheet') and n.endswith('.xml')])==4
        check('JSON save, complete CSV export and styled four-sheet XLSX export are preserved')
        for view in ['details','arrivals','home']:
            nav(page,view)
            expect(page.locator(f'#{view}-page')).not_to_be_empty()
        ui(page,'axis',1);expect(page.locator('.interval[data-record]')).to_have_count(50)
        ui(page,'axis',0);expect(page.locator('.axisBtn[data-val="0"]')).to_have_attribute('aria-pressed','true')
        assert saved(page)==initial
        task=page.locator('.interval[data-span]').first
        task.focus();page.keyboard.press('Enter');expect(page.locator('#mainModal')).to_contain_text('站点状态')
        expect(page.locator('#mainModal .snapshotRow').first).to_be_visible()
        page.keyboard.press('Escape')
        check('All existing result views and keyboard station snapshots remain functional')
        nav(page,'opt');generate(page,14);open_detail(page,'all');page.evaluate('scrollTo(0,0)')
        header_boxes=page.evaluate('''()=>Array.from(document.querySelectorAll('#of-output .of-scroll table')).filter(t=>t.getBoundingClientRect().height>0).map(t=>({table:t.getBoundingClientRect().top,header:t.querySelector('th').getBoundingClientRect().top,headerEnd:t.querySelector('th').getBoundingClientRect().bottom,firstRow:t.querySelector('tbody tr').getBoundingClientRect().top}))''')
        assert header_boxes and all(abs(x['table']-x['header'])<3 and x['firstRow']>=x['headerEnd']-2 for x in header_boxes),header_boxes
        check('Fitting comparison tables keep the header above the first row without a nested-scroll offset')
        page.screenshot(path=str(OUT/'optimizer-desktop.png'),full_page=True)
        assert_no_overflow(page)
        for width in [320,390,768,1024,1280]:
            mobile=attach(browser,width);nav(mobile,'opt');generate(mobile,2);assert_no_overflow(mobile)
            option(mobile,'allowCapacity',True);first=saved(mobile)['stations'][0]['cap'];cap(mobile,0,first+1);target(mobile,0,first+1);manual(mobile);assert_no_overflow(mobile)
            mobile.evaluate('scrollTo(0,0)');mobile.screenshot(path=str(OUT/f'unified-{width}.png'),full_page=True)
            mobile.locator('[data-of=preview]').click();expect(mobile.locator('#of-modal')).to_be_visible();box=mobile.locator('#of-modal').bounding_box();assert box['width']<=width and box['height']<=1000
            mobile.screenshot(path=str(OUT/f'confirmation-{width}.png'));mobile.close();check(f'Automatic/manual/confirmation layout without page overflow at {width}px')
        fallback=attach(browser,worker=False);nav(fallback,'opt');generate(fallback,2)
        nostorage=attach(browser,worker=False,storage=False);nav(nostorage,'opt');generate(nostorage,2)
        check('No-worker fallback and unavailable-storage operation remain usable')
        extra=attach(browser);extra_initial=saved(extra)
        expect(extra.locator('[data-of=hide]')).to_be_visible()
        extra.locator('[data-of=hide]').focus();extra.keyboard.press('Enter')
        expect(extra.locator('#advice')).to_be_hidden()
        select_metric(extra)
        ui(extra,'zoom');ui(extra,'setZoom',2)
        extra.set_viewport_size({'width':1380,'height':900})
        expect(extra.locator('#advice')).to_be_hidden()
        ui(extra,'config','count')
        extra.locator('#editorForm input[name=n]').fill('0');ui(extra,'applyEdit')
        expect(extra.locator('#editError')).to_be_visible()
        assert saved(extra)==extra_initial
        extra.locator('#editorForm input[name=n]').fill(str(extra_initial['n']));ui(extra,'applyEdit')
        expect(extra.locator('#advice')).to_be_hidden()
        people(extra,extra_initial['n']+1);expect(extra.locator('#advice')).to_be_visible()
        people(extra,extra_initial['n']);expect(extra.locator('#advice')).to_be_visible()
        check('Keyboard dismissal survives view preferences and invalid repair, while valid changes reset it')
        hostile=copy.deepcopy(joint);hostile.update(mode='个人流水线',groups='',n=4)
        hostile['stations']=[dict(joint['stations'][0],name='停用站',enabled=False),dict(joint['stations'][0],id='target-B',name='同名站点'),dict(joint['stations'][0],id='target-C',name='<img src=x onerror=window.pwned=1>')]
        import_plan(extra,hostile);option(extra,'allowCapacity',True)
        expect(number(extra,'cap0')).to_have_count(0)
        cap(extra,2,2);target(extra,2,2);manual(extra)
        expect(extra.locator('.of-summary')).to_contain_text('<img src=x')
        expect(extra.locator('#of-output img')).to_have_count(0);assert not extra.evaluate('Boolean(window.pwned)')
        confirm(extra);assert [s['cap'] for s in saved(extra)['stations']]==[1,1,2]
        extra.locator('#opt-page [data-of=undo]').click();assert saved(extra)==hostile
        batch=copy.deepcopy(joint);batch.update(mode='个人流水线',groups='',n=12,stations=[dict(joint['stations'][0],name='整批站',kind='batch',cap=2,duration=60)])
        import_plan(extra,batch);cap(extra,0,3);target(extra,0,3);manual(extra)
        expect(extra.locator('.of-summary')).to_contain_text('每批人数由 2 调为 3')
        check('Escaped station names, disabled indices, atomic targeting and batch-versus-workstation wording')
        migration=attach(browser);migration_initial=saved(migration)
        old_options={'version':1,'options':{'meanLimit':600,'goal':'wait'}}
        migration.evaluate("o=>{localStorage.removeItem('testflow-studio-optimizer-v2');localStorage.removeItem('testflow-optimizer-preferences-v2');localStorage.setItem('testflow-optimizer-preferences-v1',JSON.stringify(o))}",old_options)
        old_value=migration.evaluate("localStorage.getItem('testflow-optimizer-preferences-v1')")
        migration.reload();nav(migration,'opt')
        expect(number(migration,'meanLimit')).to_have_value('10')
        expect(migration.locator('[data-of-set=goal]')).to_have_value('wait')
        assert migration.evaluate("localStorage.getItem('testflow-optimizer-preferences-v1')")==old_value
        assert saved(migration)==migration_initial
        check('Old optimization preferences migrate read-only without changing legacy keys or the saved plan')
        import tempfile
        with tempfile.TemporaryDirectory(prefix='testflow-unified-profile-') as profile:
            launch={'executable_path':executable,'headless':True,'args':['--no-sandbox'],'viewport':{'width':1440,'height':1000},'reduced_motion':'reduce'}
            context=pw.chromium.launch_persistent_context(profile,**launch)
            context.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html; charset=utf-8',body=HTML))
            seed_existing_plan(context)
            disk=context.new_page();disk.goto('http://testflow.test/');disk_initial=saved(disk)
            select_metric(disk);disk.locator('[data-of=hide]').click()
            nav(disk,'opt');num(disk,'meanLimit',10);context.close()
            context=pw.chromium.launch_persistent_context(profile,**launch)
            context.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html; charset=utf-8',body=HTML))
            disk=context.new_page();disk.goto('http://testflow.test/')
            expect(disk.locator('.statLabel').first).to_have_text('测试人数')
            nav(disk,'opt');generate(disk,2);expect(number(disk,'meanLimit')).to_have_value('10')
            nav(disk,'home');expect(disk.locator('#advice')).to_be_hidden()
            assert saved(disk)==disk_initial;context.close()
        check('Browser restart with the same real disk profile preserves plan, metrics, dismissal and optimizer preferences')
        assert not errors,errors
        print(json.dumps({'unifiedBrowserChecks':len(checks),'storageMode':'real','checks':checks,'pageErrors':errors},ensure_ascii=False),flush=True)
    except Exception:
        print(json.dumps({'checksBeforeFailure':checks,'pageErrors':errors},ensure_ascii=False),flush=True)
        for i,p in enumerate(pages):
            try:
                if not p.is_closed():
                    p.screenshot(path=str(OUT/f'failure-{i}.png'),full_page=True)
                    (OUT/f'failure-{i}.txt').write_text(p.locator('body').inner_text(),encoding='utf-8')
            except Exception:pass
        raise
    finally:browser.close()
