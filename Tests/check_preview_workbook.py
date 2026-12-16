from datetime import datetime
from pathlib import Path
from zipfile import ZipFile
from openpyxl import load_workbook
import sys

p=Path(sys.argv[1])
with ZipFile(p) as z: assert z.testzip() is None
ws=load_workbook(p,data_only=False).active
assert ws.max_row==6, ws.max_row
assert ws.auto_filter.ref=='A2:J5'
assert ws['A1'].value.startswith('対象期間（日本時間） 2026年12月1日〜2026年12月31日')
assert [ws[f'C{i}'].value for i in range(3,6)]==[12.55,15.3,7.2]
assert ws['A3'].value==datetime(2026,12,14,10,0)
assert [ws[f'D{i}'].value for i in range(3,6)]==[30,30,30]
assert ws['C6'].value==35.05 and ws['E6'].value==1052
assert ws['G5'].value=='業務確認用'
assert [ws['I5'].value,ws['J5'].value]==['見本： 工場','見本：倉庫']
assert ws['I2'].value=='出発地' and ws['J2'].value=='到着地'
assert all('私用出発地' not in str(c.value) for row in ws.iter_rows() for c in row)
assert all('私用' not in str(c.value) for row in ws.iter_rows() for c in row)
print("ブラウザ実ファイル独立読込: 業務3件・35.050 km・¥1,052・私用データ除外")
