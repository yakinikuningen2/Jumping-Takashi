import {readFile,writeFile} from 'node:fs/promises';
const audit=JSON.parse(await readFile(new URL('../DYNAMIC-STAGE-AUDIT.json',import.meta.url),'utf8'));
const groups=['崩れる足場','時限足場（出現・消滅）','移動足場','移動障害物','周期トゲ','スイッチ','移動ゴール','着地による選択肢変更','連動キャラクター'];
const names={collapse:'崩壊',appear:'出現',disappear:'消滅',platform:'移動足場',obstacle:'移動障害物',spike:'周期トゲ',switch:'スイッチ',goal:'移動ゴール',choices:'選択変更',companion:'連動キャラクター',spring:'加算ばね',multiply:'倍率ばね',warp:'双方向ワープ',key:'鍵',backward:'後方ジャンプ'};
const ranges=groups.map((name,i)=>`| ${51+i*5}〜${55+i*5} | ${name} |`).join('\n');
const rows=audit.stages.map(s=>`| ${s.id-10} | ${s.name} | ${[...s.mechanics,...s.legacy].map(n=>names[n]).join('・')} | ${s.turns} | ${s.winningPlans} |`).join('\n');
const text=`# 新規公式コース：従来と同じ5ステージ単位の導入

通常ステージ51〜95に45コースを追加しました。その後に既存のEX 1〜10が並びます。旧60コースのデータと保存IDを維持するため、新規コースの内部IDは61〜105、旧EXは51〜60です。表示・選択順は src/config.ts の STAGE_ORDER で統一しています。

## 構成

以前のトゲ・後方ジャンプ・ばね・ワープ・鍵と同じく、新しいギミック1系統につき5ステージです。各系統の1つ目ではその新しい仕組みだけを導入し、続く4つは既習の仕組みを組み合わせます。出現と消滅は同じ時限足場の系統で扱います。連動キャラクターの初回では、同じ距離を移動するだけの飾りにしないため、既習のワープを使います。ゲーム画面に章ナビゲーションは追加していません。

| 通常ステージ | 新しく導入する系統 |
|---|---|
${ranges}

## 制作と検証

先に各コースの新ギミック・既習の組み合わせ・手数・正解数の上限を定め、探索支援で配置と距離の候補を選別しました。実行時のランダム生成ではありません。完成データは src/dynamic-stages.json に固定し、容易に編集できます。再制作用の scripts/author-dynamic-stages.mjs はデータを上書きするため、意図して再制作する場合だけ実行します。この文書の再生成は node scripts/document-dynamic-stages.mjs です。

- 別実装による全選択列の探索と、ゲーム本体での全正解の再実行を照合します。
- 5ステージ内の手数は非減少。各系統の最後の2問は8手で、正解を各1〜2通りに絞っています。
- 同じボタンだけで完結する正解を除外します。
- 新しい仕掛けと指定した既習の仕掛けを1種類ずつ取り除き、正解集合が変わることを確認します。鍵は回収しなくても正確な終点へ届く失敗案を持ちます。
- 移動方向・接触順・有効周期・仕組みの構造が重複しないようにします。数値だけを変えた複製を除外します。
- 時限足場は実際に有効／無効が変わり、移動物体は2地点以上を移動します。
- 全正解でundoによる完全復元と、256座標以内の描画範囲を確認。幅260pxの配置図も最大127pxです。

正解数や構造検査は難易度の補助指標で、人が感じる面白さ全体を保証するものではありません。実機の目視・プレイ確認と自動テストの状況は VALIDATION.md で区別します。ゲーム画面・一覧・共有文には正解列を含めません。

## 各コース

| 通常ステージ | コース名 | 仕組み | 手数 | 正解数 |
|---:|---|---|---:|---:|
${rows}

機械可読の制作検査は DYNAMIC-STAGE-AUDIT.json、旧コースを含む全105件の独立検証は STAGE-VERIFICATION.json に保存しています。正解の選択列は含みません。
`;
await writeFile(new URL('../DYNAMIC_COURSES.md',import.meta.url),text);
