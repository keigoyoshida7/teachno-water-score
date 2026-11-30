**te(a)chne — Box300 projection and spatial sound study**  
For discussion with Guillaume Piccarreta / gcode · 30 November 2026

A cup of tea controls a physical current. The current becomes an image and a moving field of vessel sounds. This study combines the original four-point sound proposal with three projection options and an optional height layer.

一杯の茶から物理的な流れを起こし、その運動を映像と器の音へ展開します。従来の4方向の音響案に、3種類の投影と、上層スピーカーを追加する案を組み合わせた相談用スタディです。

- **Space / 空間**  
  The basin has a 3 m outer radius, a 1.5 m dry island and 20 mm water depth, holding approximately 424 L. The modeled room is 12.25 × 24.5 × 6 m. These room dimensions and all equipment positions are study assumptions based on public material. The original installation envelope is 12 × 12 m.  
  水槽は外半径3 m、乾いた島は半径1.5 m、水深20 mmで約424 Lです。モデルの室内は12.25 × 24.5 × 6 mと仮定しています。室内寸法と機材位置は公開資料を参考にした検討値です。元の設置範囲は12 m四方です。

- **Projection / 投影**  
  Compare three gauze panels at radius 3.9 m and heights 0.4–2.7 m, three inclined suspended planes at approximately 3.85–4.48 m, and an illustrative image overlay on the water. Evaluate visibility from the rim, spill, throw distance, rigging and access around the supports. The preview does not predict projector brightness or a readable image on moving water.  
  半径3.9 m・高さ0.4〜2.7 mの透過スクリーン3面、高さ約3.85〜4.48 mの斜めの吊り面3面、水面への投光表現を比較します。水際からの見え方、漏れ光、投射距離、吊り位置、支持材周辺の動線を検討します。表示上の明るさと水面上の像は見え方の概念表現です。

- **Sound / 音響**  
  Start with four perimeter mains and a subwoofer. Compare an optional four-speaker upper layer at 4.7 m. Keep the direct pour near the tea table, map measured motion to density and timbre, and discuss when to use focused objects or a diffuse field. The browser audition is stereo. Speaker gain, delay, directivity and coverage need listening checks at several near and far positions around the basin.  
  基本は周囲4点とサブウーファーです。高さ4.7 mに4点を加える上層案も比較します。注湯の直接音は茶卓付近に残し、運動量から音の密度や音色を作ります。明確な音像と拡散した音場の使い分けを相談します。ブラウザ試聴はステレオです。水際の複数地点で音量、遅延、指向性と聴取範囲を調整します。

- **Sensing / 計測**  
  The virtual camera reads 12 sectors. Thirteen jet anchors are control locations, independent of the final number of audio objects or playback channels. Keep the real overhead camera's view clear of suspended surfaces and supports. Moving projected patterns can appear as optical flow even in still water. Test stationary water with projection on and off, then establish masking, capture timing or a tested illumination arrangement.  
  仮想カメラは12区画を読みます。13基の噴流位置、音のオブジェクト数、再生チャンネル数は別々に設計します。吊り面や支持材で天井カメラの視野を遮らない配置が必要です。静止した水でも動く投影模様を運動として検出し得るため、投影の有無を比べて基準を確認し、マスク、撮影のタイミング、照明条件を実写で検討します。

The accompanying JSON defines positions in metres, with the origin on the floor below the basin centre. Positive x points right, positive y up and positive z toward the front audience. The tea access crossing points toward negative z. It provides a shared coordinate reference for the discussion. OSC messages, routing, calibration and the final source mapping remain to be agreed. IRCAM Spat is a candidate Max-based spatial processor for a later implementation. [IRCAM Spat project](https://forum.ircam.fr/projects/detail/spat/)

付属JSONは、水槽中心直下の床を原点とするメートル座標です。+xは右、+yは上、+zは正面の観客側、茶卓への通路は−z側です。相談時の共通座標として使います。OSCメッセージ、配線、校正方法と最終的な音源の割り当ては相談して決めます。後段のMax上の空間音響処理にはIRCAM Spatを候補にできます。[IRCAM Spat](https://forum.ircam.fr/projects/detail/spat/)

[Box300 official guide](https://montakanawa.jp/facilities/box300/) · [Coordinate reference JSON](Box300-audio-layout.json)
