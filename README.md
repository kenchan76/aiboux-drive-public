# AIBOUX Drive

業務の運転距離を記録し、走行単価・締め期間をもとに精算用Excelを出力するiPhone向けの開発版です。走行は業務・通勤・私用・未分類で整理できます。

## 試す

- **iPhone Simulator**：MacのXcodeで `iOS/AibouxDrive.xcodeproj` を開き、スキーム `AibouxDrive` とiPhone Simulatorを選びます。起動確認は `bash Tests/run-ios-simulator-smoke.sh` でも行えます。
- **ブラウザ試作**：`ブラウザ試作.html` を開くと、架空の走行データでカレンダー、締め日、単価、Excel出力を試せます。ブラウザ試作は位置情報を取得しません。

iOSの最低ターゲットはiOS 17です。開発時のiPhone SE（第3世代／iOS 26.2）Simulatorで、起動、日別画面、ライト・ダーク、文字拡大、模擬測位と許可拒否を確認しました。実機の自動記録・バックグラウンド測位・電池消費は未検証です。App Storeの配布版ではありません。

## 位置情報と出力

記録は初期設定でオフです。位置情報を許可して記録を使ったときだけ、アプリは走行のための測位を行います。位置と履歴は端末に保存し、保存した軌跡はAppleのMapKitで表示します。Appleの地図データが使えない環境では地図の背景を取得できないことがあります。料金計算とExcelに含めるのは利用者が業務として分類した走行だけです。ルートの座標や専用の住所欄、私用・通勤・未分類の履歴はExcelに含めません。共有は利用者本人が選択します。

このソース一式に含むテストの位置データ・住所・Excelはすべて架空の例です。

## テスト

- `python3 Tests/check_project.py`：iOSプロジェクトと構成
- `python3 Tests/check_record_button.py`：記録開始と終了の配色・読みやすさ
- `node --test Tests/core.test.cjs Tests/collector.test.cjs Tests/calendar.test.cjs Tests/closing-period.test.cjs Tests/chart.test.cjs Tests/lock.test.cjs Tests/offline-preview.test.cjs`：記録の判断、カレンダー、精算、書き出し
- PlaywrightとChromiumを用意した場合は `node --test Tests/*.test.cjs` でブラウザ試作も含めて確認できます。

## 利用条件

このリポジトリのソースコードと付属ドキュメントは [MIT License](LICENSE)（SPDX: `MIT`）で公開しています。利用・改変・再配布の際は、ライセンスに従い著作権表示と許諾文を残してください。AIBOUX Drive の名称やロゴの商標上の使用許諾を付与するものではありません。Appleのフレームワークと地図コンテンツは別途Appleの条件に従います。
