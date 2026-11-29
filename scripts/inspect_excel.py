import openpyxl
import json

wb_f = openpyxl.load_workbook('/home/user/pishfactor/Invoice.xlsx', data_only=False)
wb_v = openpyxl.load_workbook('/home/user/pishfactor/Invoice.xlsx', data_only=True)

summary = {
    "sheet_names": wb_f.sheetnames,
    "sheets": {}
}

for name in wb_f.sheetnames:
    ws_f = wb_f[name]
    ws_v = wb_v[name]
    cells = []
    for row in range(1, ws_f.max_row + 1):
        for col in range(1, ws_f.max_column + 1):
            cf = ws_f.cell(row, col)
            cv = ws_v.cell(row, col)
            if cf.value is not None or cv.value is not None:
                is_formula = isinstance(cf.value, str) and cf.value.startswith('=')
                cells.append({
                    "coord": cf.coordinate,
                    "row": row,
                    "col": col,
                    "formula": cf.value if is_formula else None,
                    "value": cv.value,
                    "raw": cf.value if not is_formula else None,
                    "data_type": cf.data_type
                })
    summary["sheets"][name] = {
        "max_row": ws_f.max_row,
        "max_column": ws_f.max_column,
        "non_empty_count": len(cells),
        "cells": cells
    }

with open('/home/user/pishfactor/docs/excel_dump.json', 'w', encoding='utf-8') as f:
    json.dump(summary, f, ensure_ascii=False, indent=2, default=str)

print("Sheets:", wb_f.sheetnames)
for name in wb_f.sheetnames:
    s = summary["sheets"][name]
    formulas = [c for c in s["cells"] if c["formula"]]
    print(f"  - {name}: {s['max_row']}x{s['max_column']}, {s['non_empty_count']} non-empty, {len(formulas)} formulas")
