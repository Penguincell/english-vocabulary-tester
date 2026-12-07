#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 cet4-vocab-senses.xlsx 生成单文件 index.html。

数据形状：[word, variant, [义项, ...]]，义项里带词性，如 "n. 锁 v. 锁住，锁定"。
"""
import json
import os
import re
import sys
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = os.path.join(ROOT, 'cet4-vocab-senses.xlsx')
TEMPLATE = os.path.join(ROOT, 'src', 'app.html')
OUT = os.path.join(ROOT, 'index.html')

PAREN = re.compile(r'^(.*?)[（(]([^）)]*)[）)]$')
POSFIX = re.compile(r'\s(?=(?:n|v|adj|adv|prep|conj|pron|num|art|int|aux)\.\s)')


def tidy(t):
    t = re.sub(r'\s+', ' ', str(t)).strip()
    t = t.replace('(', '（').replace(')', '）')
    return t


def load_rows():
    wb = openpyxl.load_workbook(XLSX, read_only=True)
    ws = wb['义项划分']
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        if not r or r[0] is None:
            continue
        word = str(r[1]).strip()
        senses = []
        for v in r[2:]:
            if v is None:
                continue
            t = tidy(v)
            if t:
                senses.append(t)
        if not word or not senses:
            continue
        base, variant = word, ''
        m = PAREN.match(word)
        if m:
            base, variant = m.group(1).strip(), m.group(2).strip()
        rows.append([base, variant, senses])
    return rows


def load_logic(rows):
    """手写的义项串联解析；条数与表格对不上就跳过（表格改过之后防止错位）。"""
    path = os.path.join(ROOT, 'tools', 'logic.json')
    if not os.path.exists(path):
        return {}
    raw = json.load(open(path, encoding='utf-8'))
    n_of = {r[0]: len(r[2]) for r in rows}
    out = {}
    for w, item in raw.items():
        if w.startswith('_') or not isinstance(item, dict):
            continue
        steps = item.get('s') or []
        if w not in n_of:
            print('  ! 解析里的词不在表格中:', w)
            continue
        if len(steps) != n_of[w]:
            print('  ! 条数不符（表格 %d 条 / 解析 %d 条），跳过: %s' % (n_of[w], len(steps), w))
            continue
        out[w] = {'core': item.get('core', ''), 's': steps}
    return out


def main():
    rows = load_rows()
    payload = json.dumps(rows, ensure_ascii=False, separators=(',', ':'))
    payload = payload.replace('</', '<\\/')

    logic = load_logic(rows)
    logic_payload = json.dumps(logic, ensure_ascii=False, separators=(',', ':'))
    logic_payload = logic_payload.replace('</', '<\\/')

    with open(TEMPLATE, encoding='utf-8') as f:
        html = f.read()
    html = html.replace('__VOCAB_DATA__', payload)
    html = html.replace('__LOGIC_DATA__', logic_payload)
    html = html.replace('__VOCAB_COUNT__', str(len(rows)))

    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(html)

    dist = {}
    for _, _, s in rows:
        dist[len(s)] = dist.get(len(s), 0) + 1
    print('wrote', OUT, '%.1f MB' % (len(html) / 1048576), len(rows), 'words')
    print('义项数分布:', dict(sorted(dist.items())))
    print('手写解析:', len(logic), '个词')


if __name__ == '__main__':
    main()
