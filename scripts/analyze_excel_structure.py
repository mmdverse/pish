import json

with open('/home/user/pishfactor/docs/excel_dump.json', 'r', encoding='utf-8') as f:
    data = json.load(f)

cells = data['sheets']['Traction Drive Lift']['cells']

# Group by row to see the layout
by_row = {}
for c in cells:
    r = c['row']
    by_row.setdefault(r, []).append(c)

print(f"Total non-empty rows: {len(by_row)}")
# Print first 60 rows summary (coord: value/formula)
for r in sorted(by_row.keys())[:60]:
    row_cells = sorted(by_row[r], key=lambda x: x['col'])
    items = []
    for c in row_cells[:8]:
        val = c['formula'] if c['formula'] else c['value']
        sval = str(val).replace('\n', ' ')
        if len(sval) > 35:
            sval = sval[:32] + '...'
        items.append(f"{c['coord']}:{sval}")
    more = f" (+{len(row_cells)-8} more)" if len(row_cells) > 8 else ""
    print(f"Row {r:3d}: " + " | ".join(items) + more)
