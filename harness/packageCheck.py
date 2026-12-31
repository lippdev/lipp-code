"""Verify the actual release ZIP with synthetic sidebar data in Chromium.

Usage: py -3.12 harness/packageCheck.py [release/lipp-code-vVERSION.zip]
(defaults to the ZIP for package.json's version; `npm run release:check`).
Uses local fixtures and no live feeds or credentials. All requests
are intercepted. The real packaged content script renders the test controls.
"""
import json
from pathlib import Path
import sys
from urllib.parse import urlencode, urlparse
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent.parent
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
zip_path = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'release' / f'lipp-code-v{version}.zip'
# Exercise the real bundle against old titles and old preferences, with no external connections.
html = (root / 'harness/index.html').read_text(encoding='utf-8')
with ZipFile(zip_path) as archive:
    prefix = next(n for n in archive.namelist() if n.endswith('/manifest.json')).rsplit('/', 1)[0]
    files = {n[len(prefix) + 1:]: archive.read(n) for n in archive.namelist() if n.startswith(prefix + '/')}
manifest = json.loads(files['manifest.json'])
assert manifest['name'] == 'Lipp Code'
assert 'LICENSE' in files
assert files['assets/Captains-LICENSE.txt'] == (root / 'assets/Captains-LICENSE.txt').read_bytes()
for name in ['compact-sidebar.json', 'compact-sidebar.css']:
    assert files[f'presets/{name}'] == (root / 'presets' / name).read_bytes()
for asset in ['wallpaper-aurora.svg', 'wallpaper-contours.svg', 'wallpaper-facets.svg', 'wallpaper-wave.webp', 'wallpaper-sunset.webp', 'wallpaper-planet.webp']:
    assert 'assets/' + asset in files

settings = {
    'version': 2,
    'sidebar': {'profiles': True, 'bots': True, 'compactHeader': True, 'titleFirst': True},
    'home': {'widgets': True},
}
local_config = {'use': 'local', 'text': json.dumps({'version': 1, 'botMarker': '[[old:bot]]', 'profiles': []}), 'savedAt': 1}
query = urlencode({
    'group': '1',
    'config': json.dumps({'version': 1, 'profiles': []}),
    'seed': json.dumps(settings),
    'localConfig': json.dumps(local_config),
})
MIME = {'.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png'}
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def route(request):
        path = urlparse(request.request.url).path
        if path.startswith('/dist/') and path[6:] in files:
            mime = MIME.get(Path(path).suffix, 'application/octet-stream')
            request.fulfill(body=files[path[6:]], content_type=mime)
        elif path == '/harness/chrome-stub.js':
            request.fulfill(body=(root / 'harness/chrome-stub.js').read_bytes(), content_type='text/javascript')
        elif path == '/env1/a1':
            request.fulfill(body=html, content_type='text/html')
        else:
            request.fulfill(status=404, body='Fixture only')
    page.route('**/*', route)
    page.goto('https://app.t3.codes/env1/a1?' + query)
    expect(page.locator('html[data-lipp-style="oled"]')).to_have_count(1)
    expect(page.locator('[data-t3plus-group], [data-t3plus-bot], .t3plus-bot-avatar, .t3plus-profilebar')).to_have_count(0)
    expect(page.locator('html[data-t3plus-title-first], html[data-t3plus-compact-sidebar]')).to_have_count(0)
    for key, title in {
        'env1:bot1': '[[t3plus:bot:v1]] Orchestrator',
        'env2:bot2': 'Release Captain [[dither-code:bot:v1]]',
        'env2:bot3': '[[old:bot]] Inbox triage',
        'env1:o1': 'Draft the release notes',
    }.items():
        row = page.locator(f'[data-sidebar-row="{key}"]')
        expect(row.locator('.title')).to_have_text(title)
        expect(row.locator('.title')).to_be_visible()
        expect(row.locator('.project')).to_be_visible()
        expect(row.locator('.slot')).to_be_visible()
    row = page.locator('[data-sidebar-row="env1:o1"] .title')
    row.evaluate("el => el.textContent = '[[dither-code:bot:v1]] Renamed'")
    page.wait_for_timeout(600)
    expect(row).to_have_text('[[dither-code:bot:v1]] Renamed')
    expect(page.locator('[data-t3plus-bot], .t3plus-bot-avatar')).to_have_count(0)
    assert not errors, errors

    # Existing groups get a captain only after the user selects a member.
    # Exercise the built extension without starting a real chat or touching the clipboard.
    page.evaluate("""() => {
        const list = document.querySelector('[data-slot="sidebar-inner"] ul');
        list.insertAdjacentHTML('afterbegin', `
            <li><button data-sidebar-row="group:active:studio" aria-expanded="true"
              style="display:flex;align-items:center;width:100%;padding:6px;gap:8px;color:inherit;background:none;border:0">
              <svg width="12" height="12"><path d="M2 4l4 4 4-4" stroke="currentColor" fill="none"/></svg>
              <span dir="ltr" style="flex:1;text-align:left">Game Developer</span><span>2</span>
            </button></li>
            <li data-thread-item="dev:main"><div data-sidebar-row="dev:main" role="button"
              data-testid="sidebar-row-outline" style="display:flex;flex-direction:column"
              data-sidebar-parent="group:active:studio" aria-label="Planejamento, Working, Game">
              <div><span dir="ltr">Planejamento</span></div><div>AI</div></div></li>
            <li data-thread-item="dev:qa"><div data-sidebar-row="dev:qa" role="button"
              data-sidebar-parent="group:active:studio" aria-label="Teste da demo, Approval, Game">
              <span dir="ltr">Teste da demo</span></div></li>
            <li><button data-sidebar-row="group:active:versions" aria-expanded="true"><span dir="ltr">Versions</span></button></li>
            <li data-thread-item="dev:version"><div data-sidebar-row="dev:version" role="button"
              data-testid="sidebar-row-outline" style="display:flex;flex-direction:column"
              data-sidebar-parent="group:active:versions" aria-label="2.0, Done, Game">
              <div><span>2.0</span></div><div>AI</div></div></li>
            <li><button data-sidebar-row="shelf:settled" aria-expanded="false">Guardadas</button></li>
        `);
        list.querySelector('[data-sidebar-row="shelf:settled"]').onclick = e => {
          e.currentTarget.setAttribute('aria-expanded', 'true');
          list.insertAdjacentHTML('beforeend', `
            <li data-thread-item="dev:past"><div data-sidebar-row="dev:past" role="button"
              data-sidebar-parent="group:settled:studio" aria-label="Menu inicial, Done, Game">
              <span dir="ltr">Menu inicial</span></div></li>`);
        };
        list.querySelector('button').onclick = e => {
          e.currentTarget.setAttribute("aria-expanded", String(e.currentTarget.getAttribute("aria-expanded") !== "true"));
        };
        list.querySelector('[data-sidebar-row="dev:main"]').onclick = () => window.openedMain = true;
        Object.defineProperty(navigator, "clipboard", {value: {writeText: async text => {window.copied = text;}}});
    }""")
    heading = page.locator('[data-sidebar-row="group:active:studio"]')
    page.locator('[data-sidebar-row="dev:main"]').click(button='right')
    page.get_by_role('menuitem', name='Definir como capitão').click()
    panel = page.locator('dialog.lipp-c-panel')
    expect(panel).to_be_visible()
    expect(panel.get_by_text('Aguardando você')).to_be_visible()
    panel.get_by_role('button', name='Mostrar guardadas no T3').click()
    expect(panel.get_by_text('Menu inicial')).to_be_visible()
    panel.get_by_role('button', name='Perfil', exact=True).click()
    panel.get_by_role('button', name='Gato').click()
    panel.get_by_label('Memória local').fill('Revisar checkpoints')
    panel.get_by_role('button', name='Salvar perfil').click()
    panel.get_by_role('button', name='Fechar').click()
    expect(page.locator('.lipp-s-tile')).to_have_count(1)
    expect(page.locator('.lipp-s-name')).to_have_text('Game Developer')
    expect(page.locator('.lipp-s-badge')).to_have_text('3')
    links = page.locator('.lipp-s-links')
    expect(links.locator('button > span')).to_have_text(['Precisa de você', 'Em atividade', 'Entregas'])
    main_row = page.locator('[data-sidebar-row="dev:main"]')
    main_row.click(button='right')
    page.get_by_role('menuitem', name='Acompanhar entrega').click()
    work = page.locator('dialog.lipp-work')
    expect(work.get_by_label('Conversa', exact=True)).to_have_value('dev:main')
    work.get_by_label('Área', exact=True).select_option('game')
    work.get_by_label('Entrega', exact=True).fill('Demo 2')
    work.get_by_label('Etapa', exact=True).select_option('review')
    work.get_by_role('button', name='Criar entrega').click()
    expect(work.get_by_role('button', name='Editar Demo 2')).to_be_visible()
    work.get_by_role('button', name='Fechar').click()
    links.get_by_role('button', name='Precisa de você').click()
    expect(work.get_by_text('Teste da demo', exact=True)).to_be_visible()
    expect(work.get_by_text('Planejamento', exact=True)).to_have_count(0)
    work.get_by_label('Etapa de Demo 2').select_option('done')
    expect(work.get_by_role('button', name='Editar Demo 2')).to_have_count(0)
    work.get_by_role('button', name='Fechar').click()
    links.get_by_role('button', name='Em atividade').click()
    expect(work.get_by_text('Planejamento', exact=True)).to_be_visible()
    expect(work.get_by_text('Teste da demo', exact=True)).to_have_count(0)
    work.get_by_role('button', name='Fechar').click()
    art = page.locator('.lipp-s-art')
    eyes = art.locator('.lipp-c-eyes')
    page.mouse.move(0, 0)
    expect(art.locator('svg')).to_have_attribute('viewBox', '0 0 56 52')
    assert 32 <= art.bounding_box()['width'] <= 42
    expect(eyes).to_have_css('animation-name', 'none')
    assert art.evaluate('el => el.getAnimations({subtree: true}).length') == 0
    art.hover()
    expect(eyes).to_have_css('animation-name', 'lipp-c-blink')
    expect(art.locator('.lipp-c-swing').first).to_have_css('animation-name', 'lipp-c-swing')
    assert art.evaluate('''async el => {
        const animations = el.getAnimations({subtree: true});
        if (!animations.length || animations.some(a => a.effect.getTiming().iterations !== 1)) return false;
        await Promise.all(animations.map(a => a.finished));
        return el.matches(':hover') && el.getAnimations({subtree: true}).length === 0;
    }''')
    page.mouse.move(0, 0)
    art.hover()
    assert art.evaluate('el => el.getAnimations({subtree: true}).length') > 0
    page.emulate_media(reduced_motion='reduce')
    assert art.evaluate('el => el.getAnimations({subtree: true}).length') == 0
    page.emulate_media(reduced_motion='no-preference')
    page.get_by_role('button', name='Gerenciar capitães', exact=True).click()
    motion = panel.get_by_role('checkbox', name='Animar capitães')
    motion.uncheck()
    expect(eyes).to_have_count(0)
    expect(art.locator('svg')).to_be_visible()
    motion.check()
    expect(eyes).to_have_css('animation-name', 'none')
    panel.get_by_role('button', name='Fechar').click()
    version_row = page.locator('[data-sidebar-row="dev:version"]')
    for item in (main_row, version_row):
        expect(item).to_have_css('flex-direction', 'row')
        expect(item.get_by_text('AI', exact=True)).to_be_visible()
    assert main_row.bounding_box()['height'] == version_row.bounding_box()['height']
    page.locator('.lipp-s-badge').click()
    expect(panel.get_by_text('Menu inicial')).to_be_visible()
    panel.get_by_role('button', name='Fechar').click()
    page.get_by_role('button', name='Usar visão original', exact=True).click()
    expect(page.locator('.lipp-s-tile')).to_have_count(0)
    expect(version_row).to_have_css('flex-direction', 'column')
    expect(heading.locator('[data-lipp-portrait]')).to_have_count(1)
    expect(heading.locator('.lipp-c-eyes')).to_have_count(0)
    page.get_by_role('button', name='Mostrar capitães', exact=True).click()
    page.locator('.lipp-s-open').click()
    assert page.evaluate("window.openedMain === true")
    page.evaluate("window.openedMain = false")
    heading.locator('svg').first.click()
    expect(heading).to_have_attribute('aria-expanded', 'false')
    heading.get_by_text('Game Developer').click()
    expect(heading).to_have_attribute('aria-expanded', 'false')
    assert page.evaluate("window.openedMain === true")
    heading.click(button='right')
    page.get_by_role('menuitem', name='Gerenciar capitão').click()
    panel.get_by_role('button', name='Pedir resumo').click()
    assert page.evaluate("window.copied === undefined")
    panel.get_by_role('button', name='Copiar e abrir chat').click()
    expect(panel).to_have_count(0)
    assert 'Revisar checkpoints' in page.evaluate("window.copied")
    assert not errors, errors

    # The preset is applied by T3, separately from the content script.
    preset = browser.new_page()
    icon = '<span aria-hidden="true" data-slot="project-monogram">AB</span>'
    project = icon + '<span>Project</span>'
    preset.set_content(''.join(
        f'<li data-thread-item><div data-testid="sidebar-row-{kind}">'
        f'<div>{icon if kind == "outline" else ""}<span dir="ltr">Title</span><button>Settle</button></div>'
        f'<div>{project if kind == "card" else ""}<span></span><span aria-hidden="true">Provider</span></div>'
        '</div></li>' for kind in ('outline', 'folder', 'card')
    ))
    preset.add_style_tag(content=files['presets/compact-sidebar.css'].decode())
    for kind in ('outline', 'folder', 'card'):
        item = preset.locator(f'[data-testid="sidebar-row-{kind}"]')
        expect(item.get_by_text('Title')).to_be_visible()
        expect(item.get_by_role('button', name='Settle')).to_be_visible()
        expect(item.get_by_text('Provider')).to_be_visible(visible=kind == 'card')
        expect(item.locator('[data-slot="project-monogram"]:visible')).to_have_count(int(kind == 'card'))
    expect(preset.get_by_text('Project', exact=True)).to_be_visible()
    browser.close()
print(f"Lipp Code {manifest['version']} verified in Chromium with native rows and literal titles.")
