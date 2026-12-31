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
