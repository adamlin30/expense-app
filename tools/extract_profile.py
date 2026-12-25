#!/usr/bin/env python3
"""從 Money Pro 匯出的 CSV 統計示範資料用的「彙總資料檔」，給 mockup 使用。

輸出 mockup/js/mock-profile.js，內容只有彙總，不含逐筆明細：
  - 各子分類：筆數、金額中位數、常用商家（來自「代理」欄）、敘述樣本與出現比例（來自「敘述」欄）
  - 旅程關鍵字：敘述開頭的年月（如 202607）在「旅途中的連續日子」的出現密度；預訂機票等零星日期不算

敘述欄對應到本 App 的「標籤」：整段敘述依空白切成多個標籤；開頭的年月關鍵字視為旅程標籤。
來源 CSV 不會被修改。

用法：python3 tools/extract_profile.py [CSV 所在資料夾，預設 ~/Downloads]
"""
import json
import pathlib
import re
import statistics
import sys
from collections import Counter, defaultdict
from datetime import date

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from convert_moneypro import load_rows  # 分類對應、更名都集中在 convert_moneypro.py

SRC = pathlib.Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else pathlib.Path.home() / 'Downloads'
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'mockup' / 'js' / 'mock-profile.js'

MAX_MERCHANTS = 10
MAX_NOTES = 40
TRIP_KEYWORD = re.compile(r'^(20\d{2})(0[1-9]|1[0-2])(?=\s|$)')  # 開頭的 yyyymm，月份需為 01–12
MIN_DAY_ROWS = 3   # 旅途中的一天至少有幾筆帶關鍵字
MIN_TRIP_DAYS = 3  # 旅途至少連續幾天


def split_note(description):
    """敘述 → (旅程關鍵字或 None, 其餘文字)"""
    text = description.strip()
    m = TRIP_KEYWORD.match(text)
    if m:
        return m.group(0), text[m.end():].strip()
    return None, text


def travel_window(day_counts):
    """找出「旅途中」的連續日子：每天至少 MIN_DAY_ROWS 筆帶關鍵字、日子彼此相隔不超過 2 天，
    取明細最多的那一段，且至少 MIN_TRIP_DAYS 天。預訂機票、住宿等零星日期不算。回傳 (起, 迄) 或 None。"""
    days = sorted(d for d, k in day_counts.items() if k >= MIN_DAY_ROWS)
    clusters, current = [], []
    for d in days:
        if current and (date.fromisoformat(d) - date.fromisoformat(current[-1])).days <= 2:
            current.append(d)
        else:
            if current:
                clusters.append(current)
            current = [d]
    if current:
        clusters.append(current)
    if not clusters:
        return None
    best = max(clusters, key=lambda c: sum(day_counts[d] for d in c))
    span = (date.fromisoformat(best[-1]) - date.fromisoformat(best[0])).days + 1
    return (best[0], best[-1]) if span >= MIN_TRIP_DAYS else None


def main():
    files, rows = load_rows(str(SRC))

    stats = defaultdict(lambda: {'amounts': [], 'merchants': Counter(), 'notes': Counter(), 'with_note': 0})
    all_dates, keyword_dates = [], defaultdict(list)
    total = len(rows)
    for row in rows:
        day = row['日期']
        all_dates.append(day)
        s = stats[(row['分類'], row['子分類'])]
        s['amounts'].append(float(row['金額']))
        if row['商家']:
            s['merchants'][row['商家']] += 1
        keyword, note = split_note(row['標籤'])
        if keyword:
            keyword_dates[keyword].append(day)
        if note:
            s['notes'][note] += 1
            s['with_note'] += 1

    unknown = sorted({r['待整理'] for r in rows if '不在預設清單內' in r['待整理']})
    if unknown:
        print('警告：', unknown)

    profile = {}
    for (cat, sub), s in sorted(stats.items(), key=lambda kv: -len(kv[1]['amounts'])):
        n = len(s['amounts'])
        profile[f'{cat}|{sub}'] = {
            'n': n,
            'median': round(statistics.median(s['amounts'])),
            'merchants': [[m, c] for m, c in s['merchants'].most_common(MAX_MERCHANTS) if c >= 2],
            'noteRate': round(s['with_note'] / n, 2),
            'notes': [[t, c] for t, c in s['notes'].most_common(MAX_NOTES)],
        }

    date_rows = Counter(all_dates)
    trips = []
    for keyword, dates in sorted(keyword_dates.items()):
        counts = Counter(dates)
        window = travel_window(counts)
        if not window:
            continue  # 只是預訂機票、住宿等零星日期，還沒有「旅途中」的連續日子
        first, last = window
        # 旅途中每天有帶這個關鍵字的明細占當天明細的比例
        days = [[d, round(min(1, k / date_rows[d]), 2)] for d, k in sorted(counts.items()) if first <= d <= last]
        trips.append({'kw': keyword, 'days': days})

    lines = ',\n'.join(f' {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False, separators=(",", ":"))}' for k, v in profile.items())
    OUT.write_text(
        '/* 由 tools/extract_profile.py 從 Money Pro CSV 統計產生，僅含彙總（各子分類的筆數、金額、常用商家、敘述樣本與旅程期間），請勿手動編輯 */\n'
        'window.App = window.App || {};\n'
        'App.mockProfile = {\n' + lines + '\n};\n'
        'App.mockTrips = ' + json.dumps(trips, ensure_ascii=False) + ';\n', encoding='utf-8')

    print(f'{len(files)} 個檔案、{total} 筆支出 → {len(profile)} 個子分類，{len(trips)} 段旅程')
    for t in trips:
        print('  ', t['kw'], f"{len(t['days'])} 天（{t['days'][0][0]} ～ {t['days'][-1][0]}）")
    print('輸出：', OUT)


if __name__ == '__main__':
    main()
