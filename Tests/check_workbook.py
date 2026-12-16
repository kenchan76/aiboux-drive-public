"""Read a real workbook using an independent reader. Requires openpyxl."""
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree
import sys
from openpyxl import load_workbook

p = Path(sys.argv[1])
with ZipFile(p) as z:
    assert z.testzip() is None
    for entry in z.namelist():
        ElementTree.fromstring(z.read(entry))
ws = load_workbook(p, data_only=False).active
assert ws.title == '走行精算'
assert ws.freeze_panes == 'A3'
assert ws.auto_filter.ref == 'A2:J4'
assert ws['A1'].value.startswith('対象期間（日本時間） 2026年12月1日〜2026年12月31日')
assert ws['A3'].value == datetime(2026, 12, 14, 10)
assert [ws[c].value for c in ['C3','D3','E3']] == [12.55,25.55,321]
assert [ws[c].value for c in ['C4','D4','E4','H4']] == [15.3,25.55,391,'GPS欠測あり']
assert [ws['I3'].value,ws['J3'].value] == ['見本：事務所','見本：取引先A']
assert ws['C5'].value == 27.85 and ws['E5'].value == 712
assert ws['G3'].data_type == 's' and ws['G3'].value.startswith('=1+1')
assert all('非出力' not in str(cell.value) for row in ws.iter_rows() for cell in row)
print('Excel読込OK: 業務2行 / 27.850 km / ¥712 / 日本時間 / 私用なし / メモは文字列')
