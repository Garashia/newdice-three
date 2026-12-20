# NewDice ｜ 原作コードの調査

調査対象は [Garashia/NewDice の main、a46f2d6](https://github.com/Garashia/NewDice/tree/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152)。以下は該当リビジョンを静的に読んだ結果。Windows版の実機プレイ、ビルド定義による分岐の網羅、作者の意図の確認は行っていない。

## 1. プレイを構成する処理

|観点|コードから確認した動作|根拠|
|---|---|---|
|構成|C++、DirectX。ワールドは床、プレイヤー、空、各マス分のダイスを用意。移動可能範囲を30×30で生成する。|[PlayWorld.cpp L57–84](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/PlayWorld.cpp#L57-L84)|
|操作|方向入力をカメラに応じて変換。未選択時はマップ外を拒否。Spaceで足元のダイスの選択を切り替える。選択中は占有済みの行先を拒否し、向きをダイスにも伝える。|[Player.cpp L150–244](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/Player.cpp#L150-L244)、[AreaManager.cpp](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/AreaManager.cpp)|
|回転|1移動は0.27秒で90度回転。停止状態に入ると上面を求めて消去判定。上面1は停止中にも調べる。|[DiceNeutralState.cpp](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/DiceNeutralState.cpp)|
|連結|2〜6は同じ上面を上下左右に幅優先探索。起点1個を含めて目以上なら消去対象。縮小中の同じ目に接すると探索カウントを加算後に目の値で乗算する。|[SearchNumber.cpp L96–188](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/SearchNumber.cpp#L96-L188)|
|特例|1の隣に縮小中のダイスがあれば、そのうち最大の目を取得。盤面全体のその目と起点を対象にし、起点の値を更新する。|[SearchNumber.cpp L168–256](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/SearchNumber.cpp#L168-L256)|
|得点と退場|退場状態に入った時点でダイスの保持する目を加算。3秒かけて高さを下げ、終了時に非アクティブ化。|[DiceOutState.cpp](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/DiceOutState.cpp)|
|補充|初期化でIDが90未満なら出現側へ。空き候補から位置を選び、周囲4方向と同じ上面を避ける処理がある。ゲーム中は個数・残り時間・フレーム加算のタイマーなどから再出現を指示。|[Dice.cpp](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/Dice.cpp)、[DiceSpawnState.cpp](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/DiceSpawnState.cpp)、[PlayWorld.cpp L371–396](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/PlayWorld.cpp#L371-L396)|
|終了|定数名は THREE_MINUTE だが定義は60×5＝300秒。経過時間がこれを超える、個数がマス数以上、またはL入力で結果に移る。|[PlayWorld.h](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scripts/PlayWorld.h)、上の更新処理|

## 2. 画面と入力の流れ

[TitleScene](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scene/TitleScene.cpp) のSpace入力からプレイへ。PlayWorldの導入ではカメラ演出、スキップ用入力、時間表示を扱う。本編では方向キー、Space、Q／Eのカメラ操作などを処理する。[ResultScene](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scene/ResultScene.cpp) は得点を受け取り、Spaceでタイトルに戻る。[TutorialScene.cpp](https://github.com/Garashia/NewDice/blob/a46f2d683dd21bfc3ae88808e3d9ebd409c4c152/Scene/TutorialScene.cpp) の Update と Render は空だった。別の説明用コードの有無までこの事実から断定はできない。

## 3. Web版で解く課題と判断

以下は移植にあたっての設計判断。原作についての事実認定とは分ける。

- 幅360 CSS pxに30列を均等に収めると1列12 px。ダイスの左右を読み、指で1個ずつ扱うために6列を採用。全体を固定視点で見せる。
- 「ダイスに乗る／降りる」は残す。指なら目的のダイスを直接指せるようにする。キーボードでも同じ盤面にアクセスできるようにする。
- 「どの方向へ転がすと何が出るか」と「なぜ1が消えたか」は静止画から読み取りにくい。着地予定の目、消去中の猶予、盤面全体に及ぶ効果を視覚化する。
- 追加の速さは描画フレーム数から切り離す。復帰時の時間飛び、二重入力、消えかけのダイスの再加点にテストを置く。
- 既存リポジトリは参照のみ。モデル、テクスチャ、音源、原作のソースは配布物に複製しない。
