import json

with open('/home/user/pishfactor/docs/excel_dump.json', 'r', encoding='utf-8') as f:
    data = json.load(f)

cells = {c['coord']: c for c in data['sheets']['Traction Drive Lift']['cells']}

def val(coord):
    return cells[coord]['value'] if coord in cells else None

ref_case = {
    "inputs": {
        "customerName": val("E4"),
        "location": val("E5"),
        "year": val("E6"),
        "month": val("F6"),
        "floorToFloor": val("E7"),
        "tallRoofDiff": val("E8") or 0,
        "stops": val("E9"),
        "railInstalledByClient": val("F10"),
        "shaftType": val("E10"),
        "capacity": val("E12"),
        "elevatorType": val("E13"),
        "motorBrand": val("F14"),
        "speed": val("E15"),
        "counterweightPos": val("E18"),
        "cabinStyle": val("D18"),
        "cabinHeight": val("D19"),
        "cabinSteelColor": val("F19"),
        "cabinLightLine": val("B19"),
        "landingDoorBrand": val("D20"),
        "landingDoorFinish": val("F20"),
        "doorWidth": val("C20"),
        "cabinDoorType": val("D21"),
        "cabinDoorFinish": val("F21"),
        "cabinDoorsCount": val("E22"),
        "cabinDoorLayout": val("F22"),
        "cabinPanelModel": val("F23"),
        "landingPanelType": val("B24"),
        "photocellType": val("E25"),
        "bufferType": val("E26"),
        "travelCableBrand": val("F26"),
        "controllerBrand": val("D27"),
        "ups": val("E28"),
        "railBrand": val("E29"),
        "railSpec": val("F29"),
        "bracketType": val("B29"),
        "counterweightWidth": val("E30"),
        "compChain": val("E31"),
        "newStandardItems": val("E32"),
        "workshopMode": val("E33"),
    },
    "expected": {
        "railLength": val("E11"),
        "effectiveRailLength": val("F11"),
        "motorPrice": val("E14"),
        "cabinPrice": val("E19"),
        "landingDoorPrice": val("E20"),
        "cabinDoorPrice": val("E21"),
        "controllerPrice": val("E27"),
        "partsSubtotal": val("F149"),
        "partsProfit": val("E149"),
        "installSubtotal": val("F164"),
        "installProfit": val("E164"),
        "grandTotal": val("B179"),
        "installTotalNoStd": val("B184"),
        "installTotalWithStd": val("B187"),
    }
}

with open('/home/user/pishfactor/tests/excel_reference_case.json', 'w', encoding='utf-8') as f:
    json.dump(ref_case, f, ensure_ascii=False, indent=2)

print("Reference case extracted:")
print(json.dumps(ref_case["expected"], ensure_ascii=False, indent=2))
