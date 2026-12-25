#!/usr/bin/env python3
"""把 Money Pro 匯出的交易 CSV 轉成記帳 App 的匯入格式，供使用者在 Excel 整理後再匯入。

用法：python3 tools/convert_moneypro.py [輸入資料夾] [輸出檔]
預設：輸入 ~/Downloads 內最新一批 'Money*Pro*交易*.csv'，輸出 ~/Documents/expense-data/import/moneypro-converted.csv（私有資料 repo）
轉換後的分類、子分類若不在 mockup/js/config.js 的預設清單內，會在「待整理」欄標註，讓使用者在 Excel 整理。
也供 extract_profile.py 匯入使用（load_rows）。
"""
import csv
import glob
import os
import re
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG = os.path.join(HERE, '..', 'mockup', 'js', 'config.js')

CAT_MAP = {'食物': '食', '服裝美容': '衣', '住宅': '住', '交通': '行', '汽車': '行',
           '教育': '育', '娛樂': '樂', '醫療': '醫', '其他': '他'}
PAYERS = {'Adam錢包': 'Adam', 'Evelyn錢包': 'Evelyn'}

# 併入「行」後的子分類更名（Money Pro 的「汽車」分類併進「行」，名稱不再需要「汽車」前綴）
SUB_RENAME = {
    ('汽車', '稅金'): '稅金',
    ('汽車', '保險'): '保險',
    ('汽車', '維修保養費'): '維修保養',
    ('汽車', '貸款'): '車貸',
    ('娛樂', '其他'): '遊樂場',   # 湯姆熊代幣、夾娃娃機
}


def parse_amount(s):
    return float(re.sub(r'[^\d.\-]', '', s))


def parse_datetime(s):
    m = re.match(r'(\d+)/(\d+)/(\d+)\s*(\S+?)(\d+):(\d+)', s)
    y, mo, d, period, h, mi = m.groups()
    h, mi = int(h), int(mi)
    if period in ('下午', '晚上'):
        h = h % 12 + 12 if h != 12 or period == '下午' else 0
    elif period == '中午':
        h = h if h == 12 else h + 12
    elif period in ('凌晨', '清晨', '上午'):
        h = 0 if (h == 12 and period == '凌晨') else h
    return f'{int(y):04d}-{int(mo):02d}-{int(d):02d}', f'{int(y):04d}-{int(mo):02d}-{int(d):02d}T{h:02d}:{mi:02d}:00+08:00'


def config_subs():
    """從 config.js 讀出目前的預設分類與子分類。"""
    result = {}
    text = open(CONFIG, encoding='utf-8').read()
    for cat, body in re.findall(r"^\s{6}(\S+?): \{ color: '[^']+', subs: \[(.*?)\] \},?$", text, re.M):
        result[cat] = set(re.findall(r"'([^']+)'", body))
    return result


def convert(r, known=None):
    old_cat, _, old_sub = r['分類'].partition(': ')
    note = []
    merchant = r['代理'].strip()
    tags = ' '.join(r['敘述'].split())
    if old_cat == '好市多':
        # 好市多不再是分類：統一記成食／食材，商家填好市多（使用者已確認 164 筆維持這樣）
        cat, sub = '食', '食材'
        merchant = merchant or '好市多'
    else:
        cat = CAT_MAP[old_cat]
        sub = SUB_RENAME.get((old_cat, old_sub), old_sub)
        if sub == '遊樂場' and '望遠鏡' in tags:   # 使用者指定：望遠鏡改放樂／活動
            sub = '活動'
    if known is not None and sub not in known.get(cat, set()):
        note.append(f'子分類「{cat}／{sub}」不在預設清單內')
    date, created = parse_datetime(r['日期'])
    return {
        '日期': date,
        '金額': f'{parse_amount(r["金額"]):g}',
        '分類': cat,
        '子分類': sub,
        '付款人': PAYERS[r['帳戶']],
        '商家': merchant,
        '標籤': ' '.join(r['敘述'].split()),
        '建立時間': created,
        '原分類': r['分類'],
        '待整理': '；'.join(note),
    }


def load_rows(src):
    """讀取 src 資料夾內最新一批 Money Pro 匯出，回傳轉換後的支出列（依日期排序）。"""
    files = sorted(glob.glob(os.path.join(src, 'Money*Pro*交易*.csv')))
    if not files:
        sys.exit(f'在 {src} 找不到 Money Pro CSV')
    # 檔名含 U+2009 窄空白，且同一批匯出的時間戳相同
    latest = max(re.search(r'(\d{4}-\d{2}-\d{2}\s+\S+?\d{4})', f).group(1) for f in files)
    files = [f for f in files if latest in f]
    known, out = config_subs(), []
    for f in files:
        with open(f, encoding='utf-8-sig') as fh:
            out += [convert(r, known) for r in csv.DictReader(fh) if r['交易類型'] == '費用']
    out.sort(key=lambda r: (r['日期'], r['建立時間']))
    return files, out


def main():
    src = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else '~/Downloads')
    dest = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', '..', 'expense-data', 'import', 'moneypro-converted.csv')
    files, out = load_rows(src)
    os.makedirs(os.path.dirname(os.path.abspath(dest)), exist_ok=True)
    with open(dest, 'w', encoding='utf-8-sig', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)
    print(f'{len(files)} 個檔案 → {len(out)} 筆，{out[0]["日期"]} ~ {out[-1]["日期"]}')
    print('待整理：', dict(Counter(r['待整理'] for r in out if r['待整理'])))
    print('已寫入', os.path.abspath(dest))


if __name__ == '__main__':
    main()
