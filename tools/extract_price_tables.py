#!/usr/bin/env python3
"""استخراج جدول‌های قیمتِ کارفرما از فایل اکسل و ساخت src/data/priceTables.js

استفاده:
    python3 tools/extract_price_tables.py "/path/to/جدول.xlsx"

خروجی دقیقاً به همان ترتیب و همان ستون‌های فایل اکسل است؛ فقط «قیمت»ها (که در
اکسل خالی‌اند) به‌صورت خانهٔ ویرایش‌شدنی در برنامه درمی‌آیند.
هر بلوک با تعداد ردیف انتظاری چک می‌شود تا اگر اکسل عوض شد، اسکریپت خطا بدهد
(به‌جای تولید بی‌صداي داده‌ی ناقص).
"""
import json
import sys

import openpyxl

OUT = "src/data/priceTables.js"

# (شناسه، عنوان، ردیفِ سرستون، اولین ردیف داده، آخرین ردیف داده، تعداد انتظاری)
TABLE_BLOCKS = [
    ("rail", "ریل", 3, 4, 15, 12),
    ("landing-door", "درب طبقه", 18, 19, 67, 49),
    ("cabin-door", "درب کابین", 70, 71, 119, 49),
    ("controller", "تابلو فرمان", 154, 155, 204, 50),
    ("sheave", "فلکه هرزگرد", 207, 208, 209, 2),
    ("travel-cable", "تراول کابل", 212, 213, 217, 5),
]

STEEL_PRICE_HEADERS_ROW = 126
STEEL_TABLE_HEADER_ROW = 128
STEEL_FIRST_ROW, STEEL_LAST_ROW, STEEL_EXPECTED = 129, 149, 21

HEIGHTS_TITLE_ROW, HEIGHTS_VALUES_ROW = 121, 122
RAIL_INSTALL_TITLE_ROW, RAIL_INSTALL_HEADER_ROW, RAIL_INSTALL_VALUES_ROW = 219, 220, 221
MECHANIC_TITLE_ROW, MECHANIC_HEADER_ROW, MECHANIC_VALUES_ROW = 223, 224, 225


def clean(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def read_row(ws, row, first_col=1, last_col=5):
    return [clean(ws.cell(row=row, column=c).value) for c in range(first_col, last_col + 1)]


def table_block(ws, block_id, title, header_row, first, last, expected):
    columns = [str(c) for c in read_row(ws, header_row) if str(c) != ""]
    rows = []
    for r in range(first, last + 1):
        cells = read_row(ws, r)
        if all(c == "" for c in cells):
            continue
        values = [cells[i] for i in range(len(columns))]
        rows.append({"cells": values[:-1], "price": values[-1] if values[-1] != "" else None})
    if len(rows) != expected:
        raise SystemExit(f"بلوک {block_id}: {len(rows)} ردیف خوانده شد، انتظار {expected}")
    if len(columns) != 5 and block_id not in ("rail", "sheave", "travel-cable"):
        raise SystemExit(f"بلوک {block_id}: ستون‌ها ناقص‌اند ({columns})")
    return {"id": block_id, "title": title, "kind": "table", "columns": columns, "rows": rows}


def main(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb[wb.sheetnames[0]]

    blocks = []
    for block_id, title, header_row, first, last, expected in TABLE_BLOCKS:
        blocks.append(table_block(ws, block_id, title, header_row, first, last, expected))

    heights = {
        "id": "door-height",
        "title": str(ws.cell(row=HEIGHTS_TITLE_ROW, column=1).value),
        "kind": "heights",
        "values": [clean(ws.cell(row=HEIGHTS_VALUES_ROW, column=c).value) for c in range(1, 5)],
    }

    steel_prices = [str(c) for c in read_row(ws, STEEL_PRICE_HEADERS_ROW) if str(c) != ""]
    steel_columns = [str(c) for c in read_row(ws, STEEL_TABLE_HEADER_ROW) if str(c) != ""]
    steel_rows = []
    for r in range(STEEL_FIRST_ROW, STEEL_LAST_ROW + 1):
        cells = read_row(ws, r)
        if all(c == "" for c in cells):
            continue
        steel_rows.append(
            {
                "cells": [cells[0], cells[1], cells[2]],
                "coef": cells[3],
                "price": cells[4] if cells[4] != "" else None,
            }
        )
    if len(steel_rows) != STEEL_EXPECTED:
        raise SystemExit(f"استیل درب: {len(steel_rows)} ردیف خوانده شد، انتظار {STEEL_EXPECTED}")
    steel = {
        "id": "steel",
        "title": str(ws.cell(row=125, column=1).value),
        "kind": "steel",
        "prices": steel_prices,
        "columns": steel_columns,
        "rows": steel_rows,
    }

    rail_install = {
        "id": "rail-install",
        "title": str(ws.cell(row=RAIL_INSTALL_TITLE_ROW, column=1).value),
        "kind": "params",
        "columns": [str(c) for c in read_row(ws, RAIL_INSTALL_HEADER_ROW)],
        "values": [clean(v) for v in read_row(ws, RAIL_INSTALL_VALUES_ROW)],
    }

    mechanic = {
        "id": "mechanic",
        "title": str(ws.cell(row=MECHANIC_TITLE_ROW, column=1).value),
        "kind": "params",
        "columns": [str(c) for c in read_row(ws, MECHANIC_HEADER_ROW) if str(c) != ""],
        "values": [clean(v) for v in read_row(ws, MECHANIC_VALUES_ROW)][:3],
    }

    # ترتیب دقیق اکسل: ریل، درب طبقه، درب کابین، ارتفاع بلند درب، استیل درب،
    # تابلو فرمان، فلکه هرزگرد، تراول کابل، آهنکشی و ریل، مکانیک
    by_id = {b["id"]: b for b in blocks}
    ordered = [
        by_id["rail"],
        by_id["landing-door"],
        by_id["cabin-door"],
        heights,
        steel,
        by_id["controller"],
        by_id["sheave"],
        by_id["travel-cable"],
        rail_install,
        mechanic,
    ]

    payload = json.dumps(ordered, ensure_ascii=False, indent=2)
    body = (
        "// ⚠️ این فایل خودکار از فایل اکسل کارفرما («جدول.xlsx») ساخته می‌شود.\n"
        "// بازتولید: python3 tools/extract_price_tables.py \"جدول.xlsx\"\n"
        "// دست‌کاری دستی ممنوع؛ هر تغییر ساختاری باید در اکسل و اسکریپت انجام شود.\n"
        f"export const PRICE_TABLE_BLOCKS = {payload};\n"
    )
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(body)

    counts = {b["id"]: len(b.get("rows", [])) for b in ordered}
    print("نوشته شد:", OUT)
    for b in ordered:
        print(f"  - {b['title']:14s} kind={b['kind']:8s} rows={counts[b['id']]}")
    total = sum(counts.values())
    print("جمع ردیف‌های جدولی:", total)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("مسیر فایل اکسل را بدهید: python3 tools/extract_price_tables.py جدول.xlsx")
    main(sys.argv[1])
