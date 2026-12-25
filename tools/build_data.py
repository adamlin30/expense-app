#!/usr/bin/env python3
"""把 convert_moneypro.py 轉出的 CSV，轉成 App 同步用的資料檔（放進私有資料 repo）。

輸出（預設 ~/Documents/expense-data/data/）
  categories.json   分類與子分類（識別碼、順序、顏色，來自 app/js/config.js）
  YYYY-MM.json      明細，依日期的月份分檔；每筆有識別碼與建立／更新時間

識別碼是由內容算出來的（uuid5），所以重跑不會產生重複資料，也能和 App 裡已有的資料對上。
用法：python3 tools/build_data.py [轉換後的 CSV] [輸出資料夾]
"""
import csv
import json
import os
import re
import sys
import uuid
from collections import defaultdict
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG = os.path.join(HERE, '..', 'app', 'js', 'config.js')
DATA_HOME = os.path.join(HERE, '..', '..', 'expense-data')
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DATA_HOME, 'import', 'moneypro-converted.csv')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(DATA_HOME, 'data')
SEED_AT = '2026-12-25T00:00:00.000Z'  # 必須和 config.js 的 seedAt 相同
NAMESPACE = uuid.UUID('6f1b8c3a-2d4e-4f70-9a51-3c7d0e5b1a22')


def read_config():
    """依 config.js 的順序讀出 { 分類: (顏色, [子分類…]) }。"""
    text = open(CONFIG, encoding='utf-8').read()
    seed = re.search(r"seedAt: '([^']+)'", text).group(1)
    if seed != SEED_AT:
        sys.exit(f'config.js 的 seedAt（{seed}）和本程式不同，請一起修改')
    cats = {}
    for cat, color, body in re.findall(r"^\s{6}(\S+?): \{ color: '([^']+)', subs: \[(.*?)\] \},?$", text, re.M):
        cats[cat] = (color, re.findall(r"'([^']+)'", body))
    return cats


def utc_iso(local_iso):
    return datetime.fromisoformat(local_iso).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')


def number(text):
    v = float(text)
    return int(v) if v.is_integer() else v


def main():
    cats = read_config()
    categories, subs = [], []
    for ci, (cat, (color, names)) in enumerate(cats.items(), 1):
        categories.append({'id': f'c:{cat}', 'name': cat, 'color': color, 'pos': ci, 'updatedAt': SEED_AT})
        for si, sub in enumerate(names, 1):
            subs.append({'id': f's:{cat}/{sub}', 'catId': f'c:{cat}', 'name': sub, 'pos': si, 'updatedAt': SEED_AT})

    months, seen = defaultdict(list), defaultdict(int)
    with open(SRC, encoding='utf-8-sig', newline='') as fh:
        for row in csv.DictReader(fh):
            cat, sub = row['分類'], row['子分類']
            if cat not in cats or sub not in cats[cat][1]:
                sys.exit(f'找不到分類：{cat}／{sub}（請先加進 config.js）')
            created = utc_iso(row['建立時間'])
            base = f"{created}|{row['金額']}|{row['日期']}|{row['付款人']}|{cat}/{sub}|{row['商家']}"
            seen[base] += 1  # 同一分鐘、同金額的重複列用序號區分
            entry = {
                'id': str(uuid.uuid5(NAMESPACE, f'{base}|{seen[base]}')),
                'date': row['日期'], 'amt': number(row['金額']),
                'catId': f'c:{cat}', 'subId': f's:{cat}/{sub}',
                'payer': row['付款人'], 'mer': row['商家'], 'tags': row['標籤'].split(),
                'createdAt': created, 'updatedAt': created,
            }
            months[row['日期'][:7]].append(entry)

    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'categories.json'), 'w', encoding='utf-8', newline='\n') as fh:
        json.dump({'version': 1, 'categories': categories, 'subs': subs}, fh, ensure_ascii=False, indent=1)
        fh.write('\n')
    total = 0
    for month, entries in sorted(months.items()):
        entries.sort(key=lambda e: (e['date'], e['createdAt']))
        lines = ',\n'.join(json.dumps(e, ensure_ascii=False, separators=(',', ':')) for e in entries)
        with open(os.path.join(OUT, f'{month}.json'), 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(f'{{"version":1,"month":"{month}","entries":[\n{lines}\n]}}\n')
        total += len(entries)
    ids = [e['id'] for es in months.values() for e in es]
    assert len(ids) == len(set(ids)), '識別碼重複'
    print(f'{len(categories)} 個分類、{len(subs)} 個子分類；{total} 筆明細分成 {len(months)} 個月份檔 → {os.path.abspath(OUT)}')


if __name__ == '__main__':
    main()
