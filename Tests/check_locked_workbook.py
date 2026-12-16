from openpyxl import load_workbook
from pathlib import Path
from zipfile import ZipFile
import sys
p=Path(sys.argv[1])
with ZipFile(p) as z:
    assert z.testzip() is None
w=load_workbook(p).active
assert w['A1'].value.startswith('対象期間（日本時間） 2026年11月16日〜2026年12月15日')
assert w.max_row==5 and [w[x].value for x in ['C5','E5']]==[27.85,712]
assert all('私用' not in str(c.value) for row in w.iter_rows() for c in row)
print('ロック済みExcelを独立読込：業務2件・27.850km・712円')
