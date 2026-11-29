import json

with open('/home/user/pishfactor/docs/excel_dump.json', 'r', encoding='utf-8') as f:
    data = json.load(f)

cells = data['sheets']['Traction Drive Lift']['cells']
by_row = {}
for c in cells:
    by_row.setdefault(c['row'], []).append(c)

# Print summary of rows 67 to 200 (columns A-L)
print("=== MAIN TABLE ROWS 67-200 (Cols A-L) ===")
for r in sorted(by_row.keys()):
    if 67 <= r <= 200:
        row_cells = [c for c in sorted(by_row[r], key=lambda x: x['col']) if c['col'] <= 12]
        if not row_cells:
            continue
        items = []
        for c in row_cells:
            val = c['formula'] if c['formula'] else c['value']
            sval = str(val).replace('\n', ' ')
            if len(sval) > 35:
                sval = sval[:32] + '...'
            items.append(f"{c['coord']}:{sval}")
        print(f"Row {r:3d}: " + " | ".join(items))
