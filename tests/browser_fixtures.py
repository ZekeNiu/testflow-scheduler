"""Synthetic version 4 plan for browser regressions, independent of the new empty home."""
import json


def baseline_plan():
    def site(identifier, name, seconds, capacity, reset, interval=0, kind='independent'):
        return dict(id=identifier, name=name, duration=seconds, cap=capacity, kind=kind,
                    enabled=True, gap=interval, reset=reset, policy='full')

    return dict(version=4, timeUnit='sec', format='sec', n=24, start='',
                mode='个人流水线', groups='', arrivalMode='auto', arrivalBatchSize='',
                arrivalLead=300, prep=300, close=120, buffer=300, breaks=[],
                stations=[site('fixture-1', '身高体重', 30, 2, 5),
                          site('fixture-2', '30 米冲刺', 45, 1, 10, 120),
                          site('fixture-3', '垂直纵跳', 60, 2, 10, 60),
                          site('fixture-4', '握力测试', 40, 2, 5, 30),
                          site('fixture-5', '有氧测试', 300, 6, 30, kind='batch')])


def seed_existing_plan(context):
    # Seed once per origin, preserving any subsequent real changes across reloads.
    value = json.dumps(dict(state=baseline_plan(), title='体能测试排程', version=2))
    context.add_init_script(
        "if (!localStorage.getItem('testflow-studio-v1')) "
        f"localStorage.setItem('testflow-studio-v1',{json.dumps(value)});"
    )


def bundled_plan_html(html):
    # Same placement as an offline export. Also usable when localStorage throws.
    marker = '\n<template id="blank-body">'
    assert html.count(marker) == 1
    plan = json.dumps(baseline_plan())
    payload = f'<script id="bundled-plan" type="application/json" data-scope="-fixture">{plan}</script>'
    return html.replace(marker, payload + marker, 1)
