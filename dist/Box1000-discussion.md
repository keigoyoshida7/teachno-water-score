# te(a)chne — Box1000
## Spatial, image and sound discussion draft

30 November 2026

A water field occupies the lower hall. A dry tea table remains at its centre. Mist and local steam rise through independent image planes toward proposed collection slots at the rear upper balcony. The lower audience meets the waterline, while the balcony sees the whole field, the hanging surfaces and their changing atmosphere.

The Box300 study remains available at https://teachno-flow-study.tender-comet-7546.chatgpt.site/ .

## Proposed scale

The study uses an outer diameter of 16 m, a 6 m dry island and 20 mm water depth. The wet area is approximately 172.79 m², containing 3,455.75 L, or about 3.46 tonnes of water. Basin structure, people and equipment add further loads.

Public material confirms Box1000 spans building B3F–B1F, with a rear upper balcony and side technical galleries. This model assumes a 26 × 38 m interior, 15 m height and a 6 m balcony deck. These dimensions, the 16 m fit and the flat-floor configuration require the technical pack and venue survey.

## Water and atmosphere

Thirteen individually directed tangential jets produce circulation, moving collision fronts and pulse surges. The simulation uses a depth-averaged velocity field with a small free-surface wave model.

The large field circulates near ambient temperature. Four small local boiler/mist modules supply the visible atmosphere. The preview compresses boiler warm-up time.

Two proposed receiving slots at the front of the rear balcony, building B1F, collect the rising atmosphere. A dedicated path runs toward a demister and cooled condenser. The demister separates droplets, while the condenser removes vapor. Condensate returns to the installation water-treatment circuit. The tea-service water has its own supply.

Source capture near the rim and distributed collection at upper level should be compared. The model shows illustrative parcel motion. It does not determine ventilation capacity, collection efficiency, condensation power or humidity conditions.

For strike, stop the sources and clear the air before transferring the basin water through low-level lines into four nominal 1,000 L tanks. At an assumed liquid transfer of 200 L/min, the ideal transfer is about 17.3 minutes. The page shows this at 20× speed. Hose head loss, tank handling and residual-water removal remain to be designed.

## Independent projection surfaces

The supplied *te(a)chne Proposal v1* provides visual references for overhead inclined planes on p.6 and an enclosing band of water imagery on p.11. It does not name the material or specify projector performance.

The page compares three proposals.

- Gauze panels suspended around the east and west edges carry enlarged liquid imagery and keep the north access and rear central view open.
- Three inclined sails distribute images above the water. Their positions need coordination with the overhead camera, lighting bridges and balcony sightlines.
- Light on water emphasizes moving reflections. Image legibility depends on the lighting, angle and surface state.

Mist adds a volume of scattered light. Trial projection should establish its brightness, spill and visual role alongside the gauze or sails. Projector optics, actual throw distances, textile transmission and edge blending require tests.

## Discussion with Guillaume Piccarreta / gcode

The artistic aim is a sound field whose movement can be traced back to physical events, while keeping room for diffusion and perceptual ambiguity.

### Sound objects

The direct tea microphone remains near the centre, establishing scale. Thirteen water objects use interpolation from the virtual camera's twelve motion sectors. Local speed sets density and level, signed motion guides circulation, and shear changes brightness and noise. The thirteen pumps, twelve sensing sectors and twelve loudspeaker outputs are independent design quantities.

Four local boiler objects rise with the atmosphere. Their spread increases during generation and gathers toward the rear upper collection positions. Real pump, vessel and collection sounds should be recorded and auditioned as source material.

The proposed output arrangement has eight lower positions on a radius of 11.1 m at 2.4 m height and four upper positions around the side galleries and rear balcony. Low-frequency playback should be agreed with house audio. All positions are schematic.

The browser provides a stereo reduction and animated object-position studies. The intended multichannel renderer, microphone routing and room response need rehearsal.

### Decisions to make together

1. Identify the floor and balcony listening zones. Compare localized objects with a more distributed sound field from several audience positions.
2. Compare suitable renderers in Max/Spat, including VBAP, DBAP, KNN or layered approaches, against the measured loudspeaker layout.
3. Decide source spread and event density so the water, tea table and upper atmosphere remain perceptible when they overlap.
4. Set gain, delay, polarity and room equalization from measurements and listening. Include the audible pumps and extraction system.
5. Define the feature smoothing, camera-to-audio delay and fallback when tracking confidence drops.
6. Agree the coordinate origin, axis directions, OSC messages, audio stems and rehearsal format.

The page's **Sound** view shows the proposed speakers and source objects. **Save audio layout** exports metre-based coordinates with an explicit Three.js axis convention, plus water-source positions and calibration topics. A Max/Spat coordinate adapter should be agreed before use.

## 日本語の相談要点

下階では水際の局所的な音、2階席では全体の流れと高さの変化を体験する構想です。水面を巡る13音源と、霧とともに上昇・回収される音像を、下層8点・上層4点の配置で検討します。

ギヨムには、観客のいる範囲ごとの定位、拡散の広がり、Spatでの描き方、実測による校正、カメラ入力の遅れ、ポンプと吸気の実音、OSCと座標系について相談する想定です。会場実寸と回収装置・投影面・音響配置は現地で詰める提案です。

## Sources

- [Box1000 official guide](https://montakanawa.jp/facilities/box1000/)
- [Official seating plan](https://montakanawa.jp/wp-content/uploads/2026/04/Box1000_sheetmap.pdf)
- [Nihon Sekkei project photographs](https://www.nihonsekkei.co.jp/projects/22620/)
- [Venue technical-document access](https://montakanawa.jp/facility-usage/)
- Supplied *te(a)chne Proposal v1*, pp.6, 11–18
- [HSE HSG258, local extraction design](https://www.hse.gov.uk/pubns/priced/hsg258.pdf)
- [IRCAM Spat](https://forum.ircam.fr/projects/detail/spat/)
- [IRCAM developer discussion of rendering from irregular arrays](https://discussion.forum.ircam.fr/t/spat5-vbap-reference-position-error/20263)
- [IRCAM developer discussion of measured delay and gain calibration](https://discussion.forum.ircam.fr/t/shoe-box-aray/57297)
- [Guillaume Piccarreta / gcode biography](https://gcode.tools/bio/)
- [gcode links](https://gcode.tools/links/)
