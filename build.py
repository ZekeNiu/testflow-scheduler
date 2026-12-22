"""Assemble the single-file GitHub Pages and offline app from src/."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'


def source(name):
    return (SRC / name).read_text(encoding='utf-8')


def build():
    modules = ['engine', 'diagnostics', 'optimizer', 'auto-advice', 'xlsx-template', 'export']
    app = {name: source(f'testflow-{name}.js') for name in modules}
    worker = '\n'.join([app['engine'], app['optimizer'], source('worker.js')])
    markup = source('tf-body.html')
    for marker in ('<!--STYLES-->', '<body>', '<!--SCRIPTS-->'):
        if markup.count(marker) != 1:
            raise ValueError(f'Expected one {marker} in tf-body.html')
    css = '\n'.join(source(f'tf-{name}.css') for name in ('main', 'tables', 'opt', 'settings', 'chart', 'resources', 'library'))
    markup = markup.replace('<!--STYLES-->', f'<style data-testflow>\n{css}\n</style>')
    body = markup.split('<body>', 1)[1].split('<!--SCRIPTS-->', 1)[0]
    worker_data = json.dumps(worker, ensure_ascii=False).replace('<', '\\u003c')
    # The offline exporter reuses the blank body and the same worker source.
    scripts = (f'<template id="blank-body">{body}</template>\n'
               f'<script type="application/json" id="testflow-optimizer-worker">{worker_data}</script>')
    parts = ['legacy', 'main', 'chart', 'resources', 'edit', 'sort', 'draft', 'files', 'init', 'end']
    ui = '\n'.join(source(f'tf-{name}.js') for name in parts)
    for script in [*app.values(), source('tf-tables.js'), source('tf-opt.js'), ui]:
        scripts += f'\n<script data-app>\n{script}\n</script>\n'
    return markup.replace('<!--SCRIPTS-->', scripts)


if __name__ == '__main__':
    html = build().encode('utf-8')
    (ROOT / 'index.html').write_bytes(html)
    print('Built index.html:', len(html), 'bytes')
