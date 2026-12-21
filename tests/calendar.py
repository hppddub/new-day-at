"""Run with python3 tests/calendar.py after installing playwright and Chrome."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome")
    print("Chrome", browser.version)
    page = browser.new_page(viewport={"width": 1000, "height": 900})
    page.on("pageerror", lambda err: errors.append(str(err)))
    js = page.evaluate
    mouse = page.mouse
    page.set_content("""
    <style>
      body {margin:0}
      [role=row] {display:flex}
      [role=gridcell] {position:relative;width:120px;height:1440px}
      [data-eventchip] {position:absolute;width:100px;background:blue;cursor:pointer}
      #scroll {overflow:auto;height:800px}
    </style>
    <div style="height:800px;display:flow-root"><div style="position:absolute"><div><div>1am</div><div>2am</div><div>3am</div><div>4am</div></div></div>
    <div id="scroll"><div role="row"></div></div></div>
    <script>
    const row = document.querySelector('[role=row]'), root = document.documentElement;
    const cells = row.children, actions = [];
    function setup(n=3) {
      root.dataset.dayStart = 4;
      row.innerHTML = Array.from({length:n}, (_,i) =>
        '<div role="gridcell" data-column-index="'+i+'" data-datekey="'+i+'"><div></div></div>').join('');
      actions.length = 0;
    }
    function chip(i, start, end, id='a', movable=true) {
      const c = document.createElement('div');
      c.dataset.eventchip = '';
      c.dataset.eventid = id;
      c.dataset.keyboardactiontype = '';
      c.style.top = start*60-1+'px';
      c.style.height = (end-start)*60-2+'px';
      c.innerHTML = '<div></div><div>Night shift</div><div></div>';
      if (movable) c.dataset.dragsourceType = c.lastChild.dataset.dragsourceType = 'event';
      cells[i].firstChild.append(c);
      return c;
    }
    document.addEventListener('mouseup', e => {
      if (!e.isTrusted) actions.push([e.target.closest('[data-eventid]')?.dataset.eventid, e.clientX, e.clientY]);
    });
    setup(); chip(1,1,2);
    </script>""")
    for script in json.loads((ROOT / "manifest.json").read_text())["content_scripts"]:
        if script.get("world") == "MAIN":
            for filename in script["js"]:
                page.add_script_tag(path=str(ROOT / filename))

    def point(selector=".dsa-box", edge=False):
        box = page.locator(selector).first
        box.scroll_into_view_if_needed(timeout=1500)
        rect = box.bounding_box()
        return rect["x"]+30, rect["y"]+rect["height"]*(0.96 if edge else 0.5)

    def cursor(x, y):
        return js('([x,y]) => getComputedStyle(document.elementFromPoint(x,y)).cursor', [x,y])

    def start(edge=False):
        x,y = point(edge=edge)
        mouse.move(x,y)
        mouse.down()
        mouse.move(x,y+2)
        assert not js("document.querySelector('.dsa-ghost') !== null")
        mouse.move(x,y+30)
        assert cursor(x,y+30) == "ns-resize", cursor(x,y+30)
        assert js("!!document.querySelector('.dsa-ghost')")
        return x,y+30

    x,y = start()
    mouse.up()
    assert cursor(x,y) != "ns-resize"
    assert js("actions.length === 1 && actions[0][0] === 'a'")
    assert not errors, errors
    print("Move passed")

    def reset(code="chip(1,1,2)"):
        js("setup();"+code+";void 0")
        assert not errors, errors

    def clean():
        assert js("""!document.querySelector('.dsa-dragging,.dsa-ghost')
                     && actions.length === 0"""), js("actions")

    reset()
    x,y = start(True)
    mouse.up()
    assert cursor(x,y) != "ns-resize"
    assert js("actions.length === 1 && actions[0][2] === 148"), js("actions")
    for interrupt in ["escape", "window.dispatchEvent(new Event('blur'))",
                      "root.dataset.dayStart=0", "root.dataset.dayStart=6",
                      "cells[1].firstChild.firstChild.remove()", "setup(1)", "cells[0].dataset.datekey=99",
                      "row.style.height='0';cells[0].style.height='100px'"]:
        reset()
        x,y = start()
        if interrupt == "escape":
            page.keyboard.press("Escape")
        else:
            js(interrupt)
        mouse.up()
        clean()
        js("row.style.height=''")
    print("Resize and cancellations passed")

    reset("chip(1,1,2,'locked',false)")
    x,y = point()
    assert cursor(x,y) != "ns-resize"
    mouse.move(x,y)
    mouse.down()
    mouse.move(x,y+20)
    assert cursor(x,y+20) != "ns-resize"
    mouse.up()
    js("() => new Promise(resolve => setTimeout(resolve, 0))")
    clean()
    reset()
    x,y = point()
    assert cursor(x,y) == "pointer"
    mouse.click(x,y,button="right")
    clean()
    page.keyboard.down("Control")
    mouse.click(x,y)
    page.keyboard.up("Control")
    clean()
    mouse.click(x,y)
    page.wait_for_function("actions.length === 1", timeout=1000)
    clean_cursor = "!!document.querySelector('.dsa-dragging')"
    assert not js(clean_cursor)
    print("Read-only, right-click, control-click and ordinary click passed")

    count = "document.querySelectorAll('.dsa-box').length"
    for hour in range(1,9):
        reset(f"root.dataset.dayStart={hour}; chip(1,0,{hour});chip(1,{hour},{hour+1},'b')")
        assert js(count) == 1
        assert js("cells[0].querySelector('.dsa-box').offsetTop") == 1439
        reset(f"root.dataset.dayStart={hour}; chip(0,23,24);chip(1,0,{hour+0.5})")
        assert js(count) == 2
        assert js("cells[1].querySelector('.dsa-box').offsetTop") == hour*60-1
        reset(f"root.dataset.dayStart={hour};chip(0,23,24);chip(1,0,{hour})")
        assert js(count) == 1
        assert js("cells[0].querySelector('.dsa-box').offsetHeight") == (hour+1)*60-2
    for invalid in ["0","-1","9","4.5","abc",""]:
        js(f"root.dataset.dayStart='{invalid}'")
        assert js(count) == 0
        assert not js("document.querySelector('.dsa-moved,.dsa-extra,.dsa-lane') !== null")
    print("All day starts, midnight boundaries, invalid settings passed")

    reset("chip(0,1,2);chip(1,1,2,'b')")
    assert js("root.style.getPropertyValue('--dsa-crop')") == "0px"
    reset("setup(1);chip(0,23,24).children[1].innerText='Night shift\\n11pm – 3am'")
    assert js("document.querySelector('.dsa-box').offsetHeight") == 238
    reset("chip(1,1,2);chip(1,1.5,2.5,'b').style.left='30px'")
    assert js(count) == 2
    assert js("document.querySelector('[data-id=b]').offsetLeft") == 30
    js("document.querySelector('.dsa-box').remove()")
    assert js(count) == 2
    js("cells[2].replaceChildren()")
    assert js(count) == 0
    js("cells[2].append(document.createElement('div'))")
    assert js(count) == 2
    print("First/last column, overlap, redraw and incomplete grid passed")

    reset("for(let i=0;i<200;i++)chip(1,1,2,'id'+i)")
    assert js(count) == 200
    js("row.className='repaint'")
    assert js(count) == 200
    assert not errors, errors
    print("Dense grid passed")

    reset()
    assert js("getComputedStyle(document.querySelector('.dsa-box'),'::after').cursor") == "ns-resize"
    x,y = start()
    js("window.preview = document.querySelector('.dsa-ghost').firstChild")
    mouse.move(x,y+1)
    assert js("window.preview === document.querySelector('.dsa-ghost').firstChild")
    mouse.move(x+120,y)
    mouse.up()
    assert js("actions.length === 1 && actions[0][1] === 300"), js("actions")
    reset("chip(0,23,24);chip(1,0,5)")
    assert js("[...document.querySelectorAll('.dsa-box')].map(c=>c.classList.contains('dsa-resizable'))") == [False, True]
    reset("setup(1); chip(0,23,24).children[1].innerText='Work\\n23:00 – 02:30'")
    assert js("document.querySelector('.dsa-box').offsetHeight") == 208
    assert not js("!!document.querySelector('.dsa-resizable')")
    reset("chip(1,1,2,'x] \"#y')")
    assert js(count) == 1
    reset("chip(1,1,2);cells[1].querySelector('[data-eventchip]').children[1].innerText='<em>literal</em>'")
    assert js("document.querySelector('.dsa-box').innerText.includes('<em>literal</em>')")
    print("Handle boundaries, cross-column drag, preview reuse, 24-hour clock and unusual text passed")

    reset("chip(1,1,2)")
    x,y = point()
    mouse.move(x+80,y)
    mouse.down()
    mouse.move(x+80,y+35)
    assert js("!!document.querySelector('.dsa-ghost')")
    mouse.up()
    assert js("actions.length === 1 && actions[0][0] === undefined && actions[0][1] === 180"), js("actions")
    reset("chip(0,12,13)")
    x,y = point("[data-eventchip]")
    mouse.move(x,y)
    mouse.down()
    mouse.move(x,y+20)
    mouse.up()
    clean()
    print("After-midnight creation and daytime pass-through passed")

    # Calendar starts the drag in the source day before tracking its destination.
    js("""window.moves = [];
      document.addEventListener('mousemove', e => {
        if (!e.isTrusted) moves.push([e.clientX,e.clientY])
      })""")
    for source, destination in [(1,2),(2,1)]:
        reset(f"moves.length=0;chip({source},0.5,1.5)")
        x,y = point()
        mouse.move(x,y)
        mouse.down()
        mouse.move(x+120*(destination-source),y)
        mouse.up()
        assert js("actions") == [["a",destination*120+60,720]], js("actions")
        assert js("moves[0][0]") == source*120+60
        assert js("moves.at(-1)") == [destination*120+60,720]
    print("Same-time moves in both directions passed")

    # A calendar redraw can replace the underlying chips during an otherwise valid drag.
    for source,destination in [(1,2),(2,1)]:
        for grab in (0.2,0.5,0.8):
            for redraw in ("none", "replace", "staged"):
                reset(f"setup(5);chip({source},22,24);chip({source+1},0,2)")
                x,_ = point()
                rect = page.locator(".dsa-box").bounding_box()
                y = rect["y"] + grab * rect["height"]
                mouse.move(x,y)
                mouse.down()
                mouse.move(x+120*(destination-source),y,steps=3)
                assert js("!!document.querySelector('.dsa-ghost')")
                if redraw == "staged":
                    js("document.querySelectorAll('[data-eventchip]').forEach(c=>c.remove())")
                    js(f"chip({source},22,24);void 0")
                    js(f"chip({source+1},0,2);void 0")
                elif redraw == "replace":
                    js("document.querySelectorAll('[data-eventchip]').forEach(c=>c.replaceWith(c.cloneNode(true)))")
                mouse.up()
                assert js("actions.map(a=>a.slice(0,2))") == [["a",destination*120+60]], (source,grab,redraw,js("actions"))
                js(f"document.querySelectorAll('[data-eventchip]').forEach(c=>c.remove());chip({destination},22,24);chip({destination+1},0,2);void 0")
                assert js(f"cells[{destination}].querySelector('.dsa-box').offsetHeight") == 238
                assert js("!document.querySelector('.dsa-ghost')")
    for mutation in ["chip(1,22,24)", "cells[1].querySelector('[data-eventchip]').style.top='1259px'",
                     "delete cells[1].querySelector('[data-eventchip]').dataset.dragsourceType"]:
        reset("chip(1,22,24);chip(2,0,2)")
        x,y = start()
        mouse.move(x-120,y)
        js(mutation+";void 0")
        mouse.up()
        clean()
    print("Overnight moves, staged redraws and changed-event cancellation passed")

    reset("delete chip(0,23,24).dataset.keyboardactiontype")
    x,y = point(".dsa-resizable", edge=True)
    mouse.move(x,y)
    mouse.down()
    mouse.move(x,y+30)
    assert js("document.querySelector('.dsa-ghost').offsetHeight") == 88
    mouse.up()
    assert js("actions") == [["a",60,1468]], js("actions")
    print("11pm draft extended to 12:30am passed")

    # Simulate a quick editor appearing before or after the native draft.
    for column, left, width, expected in [(1,30,350,112),(6,480,350,238),
                                          (1,200,350,200),(4,10,980,10)]:
        reset("setup(7);chip(1,2,3,'guide')")
        _, y = point()
        mouse.click((column-1)*120+40, y-110)
        assert js("actions.length") == 1
        popup = f"""window.panel=document.createElement('div');
          panel.role='dialog'; panel.innerHTML='<input><button>Save</button>';
          panel.style.cssText='position:fixed;top:0;height:800px;left:{left}px;width:{width}px;background:white;z-index:10';
          document.body.append(panel)"""
        draft = f"delete chip({column},0.5,1.5,'draft').dataset.keyboardactiontype"
        for step in ([popup,draft] if column == 1 else [draft,popup]):
            js(step)
        page.wait_for_function("x => panel.getBoundingClientRect().left === x", arg=expected, timeout=1200)
        if expected == 112:
            page.set_viewport_size({"width":420,"height":900})
            page.wait_for_function("panel.getBoundingClientRect().left === 30", timeout=1200)
            page.set_viewport_size({"width":1000,"height":900})
            page.wait_for_function("panel.getBoundingClientRect().left === 112", timeout=1200)
            js("cells[1].querySelector('[data-eventchip][data-eventid=draft]').remove()")
            page.wait_for_function("!panel.classList.contains('dsa-editor')", timeout=1200)
            assert js("panel.getBoundingClientRect().left") == 30
        if width == 980:
            assert js("panel.contains(document.elementFromPoint(390, document.querySelector('[data-id=draft]').getBoundingClientRect().top+5))")
        js("panel.remove()")
    print("Draft editor on either side, existing gap and narrow viewport passed")

    # Classic scrollbars can reserve layout space even when the mouse isn't scrolling.
    js("document.getElementById('scroll').style.scrollbarGutter='stable'")
    for scale in (1, 1.25, 1.5, 2):
        session = page.context.new_cdp_session(page)
        session.send("Emulation.setDeviceMetricsOverride", dict(
            width=1000, height=900, deviceScaleFactor=scale, mobile=False))
        reset("chip(1,1,2);row.style.direction='rtl';cells[1].style.width='115.5px'")
        x,y = start()
        mouse.up()
        assert js("actions.length === 1 && actions[0][0] === 'a'")
        session.detach()
    js("row.style.direction=''")
    print("RTL, fractional column widths and 1x / 1.25x / 1.5x / 2x display scales passed")

    reset()
    x,y = start()
    mouse.move(x, 5)
    top = js("document.getElementById('scroll').scrollTop")
    page.wait_for_function("top => document.getElementById('scroll').scrollTop < top", arg=top, timeout=1500)
    page.keyboard.press("Escape")
    mouse.up()
    clean()
    reset()
    js("row.parentElement.append(row.cloneNode(true))")
    assert js(count) == 0
    js("row.nextElementSibling.remove()")
    assert js(count) == 1
    print("Edge autoscroll, cancellation and multiple-grid recovery passed")

    page.goto("about:blank")
    page.set_content((ROOT / "popup.html").read_text())
    js("""window.chrome.storage = {sync: {
      get: async defaults => defaults, set: data => window.saved = data
    }, onChanged:{addListener: fn => window.changed = fn}}""")
    page.add_script_tag(path=str(ROOT / "popup.js"))
    assert js("Array.from(document.querySelectorAll('option'), o=>Number(o.value))") == list(range(9))
    assert page.locator("#hour").input_value() == "4"
    page.select_option("#hour", "8")
    assert js("window.saved") == {"hour":8}
    page.add_script_tag(path=str(ROOT / "settings.js"))
    assert js("document.documentElement.dataset.dayStart") == "4"
    js("changed({hour:{newValue:0}})")
    assert js("document.documentElement.dataset.dayStart") == "0"
    print("Popup and storage bridge passed")
    assert not errors, errors
    browser.close()
