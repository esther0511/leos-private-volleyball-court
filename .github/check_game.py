"""Run the court checks from the repository root."""
import argparse
from functools import partial
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
from threading import Thread


class InlineScripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.active = False
        self.module = False

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            attrs = dict(attrs)
            kind = attrs.get("type", "").lower()
            self.active = "src" not in attrs and kind in (
                "", "text/javascript", "application/javascript", "module"
            )
            self.module = kind == "module"

    def handle_endtag(self, tag):
        if tag == "script":
            self.active = False

    def handle_data(self, data):
        if self.active:
            self.scripts.append((self.getpos()[0], self.module, data))


def syntax():
    files = subprocess.check_output(["git", "ls-files", "-z"], text=True).split("\0")
    for name in filter(None, files):
        path = Path(name)
        if path.suffix in (".js", ".mjs"):
            subprocess.run(["node", "--check", path], check=True)
        elif path.suffix == ".html":
            parser = InlineScripts()
            parser.feed(path.read_text(encoding="utf-8"))
            parser.close()
            for line, module, code in parser.scripts:
                print(f"Checking {name} inline script at line {line}", flush=True)
                mode = "module" if module else "commonjs"
                subprocess.run(["node", "--input-type", mode, "--check"],
                               input=code, text=True, check=True)


def check_page(browser, base, dev):
    name = "dev.html" if dev else "index.html"
    with browser.new_context(viewport={"width": 960, "height": 640}) as context:
        page = context.new_page()
        # Seed a legacy string note only in this disposable browser context.
        context.add_init_script("""if (localStorage.getItem('vb-notes') === null)
            localStorage.setItem('vb-notes', JSON.stringify(['舊紙條']))""")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("requestfailed", lambda request: errors.append(
            f"{request.url}: {request.failure}") if request.resource_type == "script" else None)
        page.on("response", lambda resp: errors.append(f"{resp.status} {resp.url}")
                if resp.status >= 400 and resp.request.resource_type == "script" else None)
        page.on("console", lambda m: errors.append(m.text) if "Shader Error" in m.text else None)
        try:
            page.goto(base + name, wait_until="load", timeout=60000)
            frame = page.locator("#preview").element_handle().content_frame() if dev else page
            frame.wait_for_function("""() =>
                document.querySelector('#c')?.dataset.rendered === 'true' &&
                R.info.render.calls > 0 && typeof setWorldPreviewDay === 'function' &&
                typeof vbRoamStep === 'function' && typeof vbWeatherStep === 'function' &&
                typeof vbDriftStep === 'function' && !!window.VBBoatCabin && !!window.VBCatModel
            """)
            failed_programs = frame.evaluate("""() => {
                const gl = R.getContext();
                return R.info.programs.filter(p => !gl.getProgramParameter(p.program, gl.LINK_STATUS))
                    .map(p => p.name + ' ' + gl.getProgramInfoLog(p.program));
            }""")
            if failed_programs:
                raise RuntimeError("Unlinked scene materials: " + repr(failed_programs))
            first = frame.evaluate("R.info.render.frame")
            frame.wait_for_function("first => R.info.render.frame > first", arg=first)
            if frame.evaluate("VB_IS_DEV") != dev:
                raise RuntimeError("Unexpected save mode")
            if frame.evaluate("localStorage.getItem('vb-notes') !== JSON.stringify(['舊紙條'])"):
                raise RuntimeError("Startup changed the original notes")
            if dev:
                frame.evaluate("vbStore.setItem('vb-notes', JSON.stringify(['預覽紙條']))")
                if frame.evaluate("localStorage.getItem('vb-notes') !== JSON.stringify(['舊紙條'])"):
                    raise RuntimeError("Developer preview overwrote production notes")
            elif not frame.evaluate("notes.some(note => note.t === '舊紙條')"):
                raise RuntimeError("Legacy note did not load")
            if not dev:
                button = page.locator("#musicToggle")
                page.locator("#c").click(position={"x": 20, "y": 100})
                frame.wait_for_function("musicPlaying()")
                frame.evaluate("musicCtx.suspend()")
                page.locator("#c").click(position={"x": 20, "y": 100})
                frame.wait_for_function("musicPlaying()")
                frame.evaluate("setSfxVolume(37)")
                button.click()
                frame.wait_for_function("!musicOn && musicTimer === null && itemOutput.gain.value === 0")
                page.reload()
                frame.wait_for_function("!musicOn && getSfxVolumeLevel() === 0")
                button.click()
                frame.wait_for_function("musicPlaying() && Math.abs(itemOutput.gain.value - .37) < .001")
                frame.evaluate("setMusicVolume(0)")
                button.click()
                button.click()
                frame.wait_for_function("musicOn && !musicPlaying() && getSfxVolumeLevel() === .37")
            if dev:
                page.wait_for_function("""() => ['sceneState', 'itemsState', 'roamState']
                    .every(id => document.getElementById(id).textContent === '已載入')""")
                for kind in ["light", "medium", "storm", "rainbow", "cloud", "mist", "snow", "heavy", "blizzard", "aurora",
                             "meteor", "christmas", "auto"]:
                    page.select_option("#seasonChoice", kind)
                    page.click("#seasonApply")
                    frame.wait_for_function("() => !!window.islandSeason")
                    frame.evaluate("vbWeatherStep(0.5)")
                    visible = frame.evaluate("""() => sc.children.filter(o =>
                        ['christmasTree','snowman'].includes(o.userData.worldItem) && o.visible).length""")
                    if visible != (2 if kind == 'christmas' else 0) and kind != 'auto':
                        raise RuntimeError(f"Seasonal decorations during {kind}: {visible}")
                page.click("#testWeatherClear")
                page.select_option("#visitDay", "7")
                page.wait_for_function("() => document.querySelector('#machineTools').open")
            # Exercise the bag button with a fresh inventory and a previously collected one.
            if dev:
                frame.evaluate("""vbStore.setItem('vb-boat-cabin-v1', JSON.stringify({
                    bag:true, letter:true, log:true, deckUnpacked:true, unpackAnimationSeen:true, notes:['航海紀錄']
                }))""")
                frame.evaluate("location.reload()")
                frame.wait_for_function("window.VBBoatCabin?.getState().entries[0]?.text === '航海紀錄'")
                frame.evaluate("""() => {
                    setWorldPreviewDay(1);
                    setWorldPreviewDay(30);
                    const boat = VBBoatAccess.getObject();
                    if (!boat.arrival || ['letter','log'].some(k => boat.art.getObjectByName('deck-'+k).visible))
                        throw Error('Papers on incoming boat');
                    for (let i = 0; i < 240; i++) worldItemsStep(.05);
                    if (boat.arrival) throw Error('Boat did not dock');
                    boat.interact(boat);
                }""")
                frame.wait_for_timeout(1000)
                point = frame.evaluate("""() => {
                    const bag = VBBoatAccess.getObject().art.getObjectByName('deck-bag');
                    const hit = bag.children.find(m => m.userData.act);
                    const pos = hit.getWorldPosition(new T3.Vector3()).project(cam);
                    const rect = cv.getBoundingClientRect();
                    return {x:(pos.x+1)*rect.width/2, y:(1-pos.y)*rect.height/2};
                }""")
                frame.locator("#c").click(position=point, force=True)
                frame.wait_for_function("VBBoatCabin.getState().deckUnpacked")
                if not frame.evaluate("""['letter','log'].every(k =>
                    VBBoatAccess.getObject().art.getObjectByName('deck-'+k).visible)"""):
                    raise RuntimeError("Papers disappeared after clicking the physical bag")
                frame.evaluate("""() => {
                    worldExitSpecialView();
                    VBBoatCabin.openBackpack();
                    VBBoatCabin.openJournal();
                    if (document.querySelector('#vbBagButton,[data-cabin]') || VBBoatCabin.isOpen()) throw Error('Backpack accessible ashore');
                    VBBoatCabin.resetPreviewDeck();
                }""")
            frame.evaluate("""() => {
                VBBoatAccess.isSailing = () => true;
                VBBoatCabin.takeItem('bag');
                const paper = VBBoatAccess.getObject().art.getObjectByName('deck-letter');
                const journal = VBBoatAccess.getObject().art.getObjectByName('deck-log');
                const click = () => VBBoatCabin.openBackpack();
                if (paper.visible || journal.visible) throw Error('Papers visible before first opening');
                click();
                const start = paper.position.clone();
                vbDriftStep(.4);
                if (!paper.visible || !journal.visible || paper.position.equals(start) ||
                    !document.querySelector('#vbBoatCabin').hidden) throw Error('Hidden unpack animation');
                click();
                vbDriftStep(1.5);
                const state = VBBoatCabin.getState();
                if (!state.deckUnpacked || !paper.visible ||
                    !journal.visible || document.querySelector('#vbBoatCabin').hidden)
                    throw Error('Incorrect deck after unpacking');
                VBBoatCabin.hide();
                click();
                if (document.querySelector('#vbBoatCabin').hidden) throw Error('Unexpected replay');
                const tabs = () => [...document.querySelectorAll('#vbBoatCabin [role=tab]')].map(b=>b.textContent).join(',');
                if (tabs() !== '瓶子') throw Error('Backpack must only show bottles');
                for (let i=0; i<2; i++) {
                    if (!VBBoatCabin.takeItem('letter') || !VBBoatCabin.openBoatLetter()) throw Error('Letter inaccessible');
                    const panel = document.querySelector('#vbBoatCabin');
                    if (panel.querySelector('[data-title]').textContent !== '一封有點潮濕的信' ||
                        panel.textContent.includes('船上找到的信') ||
                        !panel.querySelector('.vb-paper')?.textContent.includes('給返航後的我') ||
                        panel.querySelectorAll('button').length !== 1 || tabs())
                        throw Error('Envelope should show only the original letter and close button');
                    panel.querySelector('[data-close]').click();
                    if (!panel.hidden || !paper.visible) throw Error('Closing the letter removed the envelope');
                    VBBoatCabin.takeItem('log');
                    VBBoatCabin.openJournal();
                    if (tabs() !== '日誌,紙張') throw Error('Incorrect journal panel');
                    document.querySelectorAll('#vbBoatCabin [role=tab]')[1].click();
                    if (!paper.visible || !journal.visible) throw Error('Reading removed a deck item');
                }
                VBBoatCabin.openBackpack();
            }""")
            if not dev:
                page.set_viewport_size({"width": 320, "height": 640})
                tabs = "#vbBoatCabin .vb-tabs"
                frame.wait_for_function("""sel => {
                    const buttons = [...document.querySelectorAll(sel + ' button')];
                    return buttons.length === 1 && buttons.every(b => {
                        const img = b.firstElementChild;
                        return img?.naturalWidth > 0 && img.alt === '' &&
                            b.scrollWidth <= b.clientWidth + 1;
                    });
                }""", arg=tabs)
                frame.get_by_role("tab", name="瓶子").click()
                if frame.get_by_role("tab", name="瓶子").get_attribute("aria-selected") != "true":
                    raise RuntimeError("Bottle tab did not open at mobile width")
        finally:
            if errors:
                raise RuntimeError(f"{name}: " + "\n".join(errors))
        print(f"{name}: startup OK")


def check_daylight_controls(browser, base):
    with browser.new_page() as page:
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "dev.html")
        frame = page.locator("#preview").element_handle().content_frame()
        frame.wait_for_function("!!window.islandSeason")
        colors = []
        for hour in ("5.5", "9.5", "12.5", "16.5", "18.8", "23"):
            page.select_option("#timeChoice", hour)
            page.click("#timeApply")
            frame.wait_for_function("h => Math.abs(Tm % 24 - h) < .1", arg=float(hour))
            before = frame.evaluate("R.info.render.frame")
            frame.wait_for_function("n => R.info.render.frame > n", arg=before)
            colors.append(frame.evaluate("sc.background.getHex()"))
        assert colors[2] != colors[5], "No visible change from noon to night"
        frame.wait_for_function("nightSource && nightMix === 1 && dayBus.gain.value === 0")
        stopped_at = frame.evaluate("musicStep")
        frame.wait_for_timeout(1000)
        assert frame.evaluate("musicStep") == stopped_at
        page.select_option("#timeChoice", "9.5")
        page.click("#timeApply")
        frame.wait_for_function("!nightSource && nightBus.gain.value === 0 && dayBus.gain.value === 1")
        assert frame.evaluate("musicStep") > stopped_at
        assert not errors, errors


def startup():
    from playwright.sync_api import sync_playwright

    handler = partial(SimpleHTTPRequestHandler, directory=Path.cwd())
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            executable = shutil.which("google-chrome") or shutil.which("chromium")
            browser = pw.chromium.launch(executable_path=executable, args=[
                "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"
            ])
            base = f"http://127.0.0.1:{server.server_port}/"
            for dev in (False, True):
                check_page(browser, base, dev)
            with browser.new_page() as page:
                page.goto(base + "dev.html")
                frame = page.locator("#preview").element_handle().content_frame()
                frame.wait_for_function("!!window.islandSeason")
                for kind, seconds in [("snow", 30), ("blizzard", 45), ("blizzard", 80), ("clear", 260)]:
                    frame.evaluate("""([kind, seconds]) => {
                        worldTestWeather(kind);
                        for(let i=0;i<seconds*4;i++) vbWeatherStep(.25);
                        const snowy=kind!=='clear';
                        const caps=trees.map(t=>t.g.children[1].children[0]);
                        const hills=horizonHills.map(h=>h.children[0]);
                        const slabs=[bx.children[0]];
                        sc.traverse(o=>{if(o.userData.winterTop)slabs.push(o.children[0]);});
                        if(slabs.length!==3 || [...caps,...hills,...slabs].some(m=>m.visible!==snowy))
                            throw Error('Incorrect snow geometry during '+kind);
                        if(kind==='blizzard' && seconds===45 && slabs[0].scale.x>.70)
                            throw Error('Snow piled up too quickly');
                        if(kind==='blizzard' && seconds===80 && slabs[0].scale.x<.99)
                            throw Error('Incomplete blizzard accumulation');
                        if(court.children[0].material.color.getHex()!==0x355c97 ||
                           court.children[1].material.color.getHex()!==0xe0a176)
                            throw Error('Court colors changed');
                    }""", [kind, seconds])
            check_daylight_controls(browser, base)
            with browser.new_page() as page:
                for name in ("index.html", "dev.html"):
                    page.goto(base + "previews/weather-30/" + name)
                    page.wait_for_url(base + "dev.html")
            browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("check", choices=["syntax", "startup"])
    if args.parse_args().check == "syntax":
        syntax()
    else:
        startup()
