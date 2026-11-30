(() => {
  'use strict';

  const ELEVATION = `
    uniform sampler2D elevationMap;
    uniform float diameterScale;
    uniform float elevationRange;
    uniform float innerRadius;
    uniform float outerRadius;
    uniform float fill;
    float waveHeight(vec2 p) {
      vec2 sampleValue = texture2D(elevationMap, p / diameterScale + .5).rg;
      float h = ((sampleValue.r * 65280. + sampleValue.g * 255.) / 65535. - .5) * elevationRange;
      float r = length(p);
      return h * fill * smoothstep(0., .064, min(r - innerRadius, outerRadius - r));
    }
  `;

  const VERTEX = `
    varying vec3 waterPosition;
    ${ELEVATION}
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.);
      world.y += waveHeight(world.xz);
      waterPosition = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `;

  const FRAGMENT = `
    precision highp float;
    varying vec3 waterPosition;
    uniform sampler2D flowMap;
    uniform float time;
    uniform float drive;
    uniform float surge;
    uniform vec3 lightOrigin;
    uniform vec2 lightSpacing;
    uniform vec2 roomLimit;
    uniform float waterDepth;
    ${ELEVATION}

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float grain(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                 mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
    }

    vec2 materialCoordinate(vec2 p) {
      vec4 texel = texture2D(flowMap, p / diameterScale + .5);
      vec2 offset = (texel.rb * 65280. + texel.ga * 255.) / 65535. * .56 - .28;
      return p + offset * diameterScale;
    }

    vec2 rippleHeight(vec2 p, float energy) {
      vec2 q = materialCoordinate(p);
      float large = sin(dot(q, vec2(8.1, 4.5)) + sin(q.y * 3.2 - time * .27) * 1.7 + time * .66);
      float capillary = sin(dot(q, vec2(38., -31.)) + sin(q.x * 9.2 + q.y * 4.) * 2.0 + time * 1.35);
      float transverse = sin(dot(q, vec2(22., 32.)) + sin(q.x * 6. - q.y * 7.) * 1.4 - time * 1.03);
      float fine = sin(dot(q, vec2(72., -58.)) + sin(q.y * 13. + q.x * 15.) + time * 1.95);
      float collisionRipple = .0;
      if (energy > .002) {
        float chop = sin(dot(q, vec2(98., 29.)) + 3.1 * sin(dot(q, vec2(7.4, -11.2)) + time * 1.42) - time * 9.);
        collisionRipple = energy * (.0011 * chop * transverse + .0012 * fine);
      }
      float measured = waveHeight(p);
      return vec2(measured, measured + fill * (.0017 * large + (.00054 + drive * .0004) * capillary +
                  .00072 * transverse + .00018 * fine + collisionRipple));
    }

    vec3 reflectedRoom(vec3 point, vec3 ray) {
      float distanceCeil = (lightOrigin.y - point.y) / max(ray.y, .008);
      vec2 hit = point.xz + ray.xz * distanceCeil;
      vec2 extent = abs(hit);
      vec3 surround = vec3(.011, .013, .014);
      float side = pow(1. - clamp(ray.y, 0., 1.), 3.);
      surround += vec3(.016, .019, .020) * side;

      if (extent.x < roomLimit.x && extent.y < roomLimit.y && ray.y > .01) {
        vec2 relative = hit - lightOrigin.xz;
        vec2 nearest = relative - lightSpacing * floor(relative / lightSpacing + .5);
        vec2 lightGrid = floor(relative / lightSpacing + .5);
        float spot = length(nearest / vec2(.16, .13));
        float diffuser = 1. - smoothstep(.63, 1.36, spot);
        float halo = exp(-spot * spot * .16);
        float panelActive = step(0., lightGrid.x) * step(lightGrid.x, 3.) *
                            step(0., lightGrid.y) * step(lightGrid.y, 2.);
        float truss = (1. - smoothstep(.055, .115, abs(nearest.y))) *
                      panelActive;
        surround += panelActive * (diffuser * vec3(3.9, 4.1, 4.4) + halo * vec3(.14, .17, .19));
        surround *= 1. - .58 * truss * (1. - diffuser);
        float centreSpot = length((hit - vec2(0., -4.5)) / vec2(.16, .13));
        surround += (1. - smoothstep(.63, 1.36, centreSpot)) * vec3(3.9, 4.1, 4.4);
      }
      float wallWash = exp(-9. * abs(extent.x - roomLimit.x)) +
                       exp(-8. * abs(extent.y - roomLimit.y));
      return surround + vec3(.029, .037, .038) * wallWash;
    }

    void main() {
      float depth = waterDepth;
      const float e = .013;
      vec2 p = waterPosition.xz;
      vec2 activity = vec2(0.);
      if (surge > .001) activity = texture2D(elevationMap, p / diameterScale + .5).ba;
      float clash = smoothstep(.07, .66, activity.x);
      float strain = smoothstep(.17, .85, activity.y);
      float energy = surge * max(clash, .58 * strain);
      vec2 surface = rippleHeight(p, energy);
      vec2 right = rippleHeight(p + vec2(e, 0.), energy);
      vec2 left = rippleHeight(p - vec2(e, 0.), energy);
      vec2 far = rippleHeight(p + vec2(0., e), energy);
      vec2 near = rippleHeight(p - vec2(0., e), energy);
      vec2 slope = vec2(right.y - left.y, far.y - near.y) / (2. * e);
      float h = surface.y;
      vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
      vec3 viewRay = normalize(cameraPosition - waterPosition);
      float facing = clamp(dot(n, viewRay), 0., 1.);
      float fresnel = .0204 + .9796 * pow(1. - facing, 5.);
      vec3 reflected = reflectedRoom(waterPosition, reflect(-viewRay, n));

      vec3 transmitted = refract(-viewRay, n, 1. / 1.333);
      float path = max(depth + h, mix(.01, .003, surge)) / max(-transmitted.y, .33);
      vec2 floorHit = p + transmitted.xz * path;
      vec2 q = materialCoordinate(floorHit);
      float bedGrain = .38 * grain(floorHit * 81.) + .62 * grain(floorHit * 4.8);
      float bedShade = .68 + .47 * bedGrain + .16 * sin(floorHit.x * 1.95 - floorHit.y * 1.6);

      // At the shallow bed, refracted light pools in thin, broken moving ridges.
      vec2 warped = q + .25 * vec2(grain(q * 2.54 + 2.6), grain(q * 3.4 + 6.8));
      float fold = grain(warped * 5.1 + vec2(time * .032, 2.8));
      float counterFold = grain(warped * 7.5 + vec2(2.2, -time * .045));
      float mainThread = 1. - smoothstep(.006, .045, abs(fold - .49));
      float fineThread = 1. - smoothstep(.008, .035, abs(counterFold - .53));
      float pool = smoothstep(.22, .68, grain(q * 3.6 + 11.));
      float curvature = (right.y + left.y + far.y + near.y - 4. * h) / (e * e);
      float focus = clamp(1. / max(.4, 1. + .25 * depth * curvature), .75, 1.7);
      float caustic = (mainThread * (.45 + .4 * counterFold) + fineThread * .16) *
                      (.15 + .85 * pool) * focus;
      float basinLight = .48 + .52 * grain(floorHit * 1.7 + vec2(3., 1.));
      vec3 absorption = exp(-path * vec3(4.1, 1.7, 7.0));
      vec3 bottom = vec3(.044, .064, .026) * bedShade * basinLight;
      bottom += vec3(.16, .19, .11) * caustic * basinLight * (.66 + .44 * drive);

      float r = length(p);
      float wallDistance = max(0., min(r - innerRadius, outerRadius - r));
      float wetEdge = exp(-95. * wallDistance);
      vec3 color = mix(bottom * absorption, reflected, fresnel);
      color += wetEdge * (.028 + .034 * grain(q * 17.)) * vec3(.59, .73, .49);

      if (surge > .001) {
        // Opposed flow entrains air locally. Breaking crests also scatter the light above the bed.
        float waveSlope = length(vec2(right.x - left.x, far.x - near.x)) / (2. * e);
        float waveCrest = (4. * surface.x - right.x - left.x - far.x - near.x) / (e * e);
        float crest = smoothstep(.0012, .006, surface.x) * smoothstep(.018, .084, waveSlope) *
                      smoothstep(.014, .39, waveCrest);
        float aeration = surge * max(clash * (.42 + .58 * strain), .85 * crest);
        if (aeration > .006) {
          vec2 foamUV = materialCoordinate(p);
          float cells = grain(foamUV * 47. + vec2(time * .39, -time * .34));
          float cluster = grain(foamUV * 16. - vec2(time * .11, time * .17));
          float froth = smoothstep(.42, .80, .68 * cells + .32 * cluster + .18 * aeration);
          float visible = aeration * froth * smoothstep(.012, .057, wallDistance);
          vec3 scattering = vec3(.41, .47, .44) * (.47 + .53 * basinLight);
          color = mix(color, scattering, visible * .82);
        }
      }

      gl_FragColor = vec4(color, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  class TeaWater3D {
    constructor(THREE, flow, water) {
      this.flow = flow;
      this.water = water;
      this.fill = 1;
      const outer = flow.outerRadius;
      const inner = flow.innerRadius;
      const depth = flow.waterDepth;
      this.surface = new THREE.Group();
      this.surface.name = `Annular basin, Ø${outer * 2} m × ${depth * 1000} mm`;
      this.surface.position.y = flow.surfaceY;

      const fieldTexture = (data) => {
        const texture = new THREE.DataTexture(data, flow.n, flow.n, THREE.RGBAFormat);
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        return texture;
      };
      this.texture = fieldTexture(water.encoded);
      this.elevations = new Uint8Array(flow.n * flow.n * 4);
      for (let i = 0; i < this.elevations.length; i += 4) this.elevations[i] = 128;
      this.elevationMap = fieldTexture(this.elevations);
      this.uniforms = {
        flowMap: {value: this.texture},
        elevationMap: {value: this.elevationMap},
        time: {value: 0},
        drive: {value: 0},
        surge: {value: 0},
        elevationRange: {value: .012},
        fill: {value: 1},
        innerRadius: {value: inner},
        outerRadius: {value: outer},
        waterDepth: {value: depth},
        diameterScale: {value: flow.domainWidth},
        lightOrigin: {value: new THREE.Vector3(-9, 13.2, -9)},
        lightSpacing: {value: new THREE.Vector2(6, 9)},
        roomLimit: {value: new THREE.Vector2(13, 19)},
      };
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: this.uniforms,
      });
      const surface = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 256, 48), material);
      surface.name = 'Refracting water surface';
      surface.rotation.x = -Math.PI / 2;
      this.surface.add(surface);
      this.waterMesh = surface;

      const body = new THREE.MeshStandardMaterial({color: 0x252925, roughness: .55, metalness: .46});
      const wall = new THREE.MeshStandardMaterial({color: 0x404642, roughness: .44, metalness: .60});
      const brushed = new THREE.MeshStandardMaterial({color: 0x8a9286, roughness: .37, metalness: .63});
      const dry = new THREE.MeshStandardMaterial({color: 0x1b1e1a, roughness: .85, metalness: .07});
      const bed = new THREE.MeshStandardMaterial({color: 0x212619, roughness: .94});
      const ring = (name, profile, finish) => {
        const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 192);
        const mesh = new THREE.Mesh(geometry, finish);
        mesh.name = name;
        mesh.receiveShadow = true;
        this.surface.add(mesh);
      };
      ring('Outer basin apron', [[outer + .075, -flow.surfaceY], [outer + .075, .028],
                                [outer + .067, .037], [outer + .029, .037]], body);
      ring('Outer retaining wall', [[outer, .032], [outer, -depth - .004],
                                   [outer + .038, -depth - .004], [outer + .038, .032]], wall);
      ring('Brushed outer coping', [[outer + .073, .019], [outer + .073, .031], [outer + .065, .038],
                                   [outer + .014, .038], [outer + .001, .03], [outer + .001, .019]], brushed);
      ring('Inner retaining wall', [[inner - .001, -flow.surfaceY], [inner - .001, .026],
                                   [inner - .025, .026]], wall);
      ring('Brushed inner coping', [[inner, .005], [inner, .026], [inner - .006, .035],
                                   [inner - .038, .035], [inner - .046, .028], [inner - .046, .011]], brushed);

      const base = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 256), bed);
      base.rotation.x = -Math.PI / 2;
      base.position.y = -depth;
      this.surface.add(base);
      const island = new THREE.Mesh(new THREE.CircleGeometry(inner - .039, 192), dry);
      island.name = 'Dry central island';
      island.rotation.x = -Math.PI / 2;
      island.position.y = .027;
      island.receiveShadow = true;
      this.surface.add(island);
      this.update(0, 0);
    }

    bindWaves(waves) {
      this.waves = waves;
      this.lastTime = undefined;
    }

    setFill(value) {
      this.fill = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
      this.uniforms.fill.value = this.fill;
      this.uniforms.waterDepth.value = this.flow.waterDepth * this.fill;
      this.waterMesh.position.y = -this.flow.waterDepth * (1 - this.fill);
      this.waterMesh.visible = this.fill > .001;
    }

    activitySamples() {
      const { n, mask } = this.flow;
      const result = [];
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        const x = (i % n + .5) / n - .5;
        const z = (Math.floor(i / n) + .5) / n - .5;
        const radius = Math.hypot(x, z);
        const tx = -z / radius;
        const tz = x / radius;
        const offset = Math.round(tx * 3.2) + n * Math.round(tz * 3.2);
        const minus = mask[i - offset] ? i - offset : i;
        const plus = mask[i + offset] ? i + offset : i;
        result.push([
          i, mask[i - 1] ? i - 1 : i, mask[i + 1] ? i + 1 : i,
          mask[i - n] ? i - n : i, mask[i + n] ? i + n : i,
          minus, plus, tx, tz
        ]);
      }
      return result;
    }

    packActivity() {
      this.samples ??= this.activitySamples();
      const { ux, uy } = this.flow;
      for (const [i, w, e, n, s, minus, plus, tx, tz] of this.samples) {
        const approach = ux[minus] * tx + uy[minus] * tz;
        const counter = -ux[plus] * tx - uy[plus] * tz;
        const normalStrain = ux[e] - ux[w] - uy[s] + uy[n];
        const crossStrain = uy[e] - uy[w] + ux[s] - ux[n];
        const strain = Math.sqrt(normalStrain * normalStrain + crossStrain * crossStrain);
        this.elevations[i * 4 + 2] = 255 * Math.max(0, Math.min(1, Math.min(approach, counter) / .017));
        this.elevations[i * 4 + 3] = 255 * Math.min(1, strain / .039);
      }
    }

    update(dt, pump, surge = 0) {
      const time = this.water.time;
      this.uniforms.drive.value = pump;
      const agitation = Math.max(0, Math.min(1, surge));
      const elevationRange = .012 + .018 * agitation;
      this.uniforms.surge.value = agitation;
      this.uniforms.elevationRange.value = elevationRange;
      if (this.lastTime === time && this.lastSurge === agitation) return;
      if (!this.water.gl) {
        // Some devices provide WebGL 2 but block the older texture renderer.
        const {dx, dy, encoded} = this.water;
        for (let i = 0; i < dx.length; i++) {
          const vx = Math.round((dx[i] / .56 + .5) * 65535);
          const vy = Math.round((dy[i] / .56 + .5) * 65535);
          encoded[i * 4] = vx >> 8;
          encoded[i * 4 + 1] = vx & 255;
          encoded[i * 4 + 2] = vy >> 8;
          encoded[i * 4 + 3] = vy & 255;
        }
      }
      if (this.waves) {
        const height = this.waves.height;
        for (let i = 0; i < height.length; i++) {
          const packed = Math.round(Math.max(0, Math.min(1, height[i] / elevationRange + .5)) * 65535);
          this.elevations[i * 4] = packed >> 8;
          this.elevations[i * 4 + 1] = packed & 255;
        }
      }
      if (agitation > .001) this.packActivity();
      this.elevationMap.needsUpdate = true;
      this.uniforms.time.value = time;
      this.texture.needsUpdate = true;
      this.lastTime = time;
      this.lastSurge = agitation;
    }
  }

  window.TeaWater3D = TeaWater3D;
})();
