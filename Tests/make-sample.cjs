const fs = require('node:fs');
const core = require('../Core/DriveCore.js');
const t = s => new Date(s+'+09:00').valueOf();
const rows = [
  {start:t('2026-12-14T10:00:00'),end:t('2026-12-14T10:28:00'),meters:12550,category:'business',car:'営業車 01',origin:'見本：事務所',destination:'見本：取引先A',purpose:'=1+1（架空の訪問）',limited:false},
  {start:t('2026-12-15T11:00:00'),end:t('2026-12-15T11:36:00'),meters:15300,category:'business',car:'営業車 01',origin:'見本：事務所',destination:'見本：倉庫',purpose:'見本：納品・打合せ',limited:true},
  {start:t('2026-12-14T19:00:00'),end:t('2026-12-14T19:30:00'),meters:19800,category:'personal',car:'私用車',purpose:'非出力の目印',limited:false},
  {start:t('2026-12-15T08:30:00'),end:t('2026-12-15T09:00:00'),meters:7800,category:'commute',car:'私用車',purpose:'通勤・非出力',limited:false}
];
const report = core.report(rows,t('2026-12-01T00:00:00'),t('2027-01-01T00:00:00'),2555,'nearest');
const filename=process.argv[2]||'Aiboux_Drive_サンプル.xlsx';
fs.writeFileSync(filename,Buffer.from(core.workbook(report)));
console.log("明細="+report.rows.length+"件、"+(report.meters/1000)+" km、"+report.amount+"円");
