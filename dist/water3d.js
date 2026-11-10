(() => {
  'use strict';

  const ELEVATION = `
    uniform sampler2D elevationMap;
    uniform float diameterScale;
    float waveHeight(vec2 p) {
      vec2 sampleValue = texture2D(elevationMap, p / diameterScale + .5).rg;
      float h = (sampleValue.r * 65280. + sampleValue.g * 255.) / 65535. * .012 - .006;
      float r = length(p);
      return h * smoothstep(0., .064, min(r - 1.5, 3. - r));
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
    uniform vec3 lightOrigin;
    uniform vec2 lightSpacing;
    uniform vec2 roomLimit;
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

    float rippleHeight(vec2 p) {
      vec2 q = materialCoordinate(p);
      float large = sin(dot(q, vec2(8.1, 4.5)) + sin(q.y * 3.2 - time * .27) * 1.7 + time * .66);
      float capillary = sin(dot(q, vec2(38., -31.)) + sin(q.x * 9.2 + q.y * 4.) * 2.0 + time * 1.35);
      float transverse = sin(dot(q, vec2(22., 32.)) + sin(q.x * 6. - q.y * 7.) * 1.4 - time * 1.03);
      float fine = sin(dot(q, vec2(72., -58.)) + sin(q.y * 13. + q.x * 15.) + time * 1.95);
      return waveHeight(p) + .0017 * large + (.00054 + drive * .0004) * capillary +
             .00072 * transverse + .00018 * fine;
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
        float panelActive = step(abs(lightGrid.y), 3.);
        float truss = (1. - smoothstep(.055, .115, abs(nearest.y))) *
                      step(abs(lightGrid.y), 3.);
        surround += panelActive * (diffuser * vec3(3.9, 4.1, 4.4) + halo * vec3(.14, .17, .19));
        surround *= 1. - .58 * truss * (1. - diffuser);
      }
      float wallWash = exp(-9. * abs(extent.x - roomLimit.x)) +
                       exp(-8. * abs(extent.y - roomLimit.y));
      return surround + vec3(.029, .037, .038) * wallWash;
    }

    void main() {
      const float depth = .020;
      const float e = .013;
      vec2 p = waterPosition.xz;
      float h = rippleHeight(p);
      float right = rippleHeight(p + vec2(e, 0.));
      float left = rippleHeight(p - vec2(e, 0.));
      float far = rippleHeight(p + vec2(0., e));
      float near = rippleHeight(p - vec2(0., e));
      float dX = (right - left) / (2. * e);
      float dZ = (far - near) / (2. * e);
      vec3 n = normalize(vec3(-dX, 1., -dZ));
      vec3 viewRay = normalize(cameraPosition - waterPosition);
      float facing = clamp(dot(n, viewRay), 0., 1.);
      float fresnel = .0204 + .9796 * pow(1. - facing, 5.);
      vec3 reflected = reflectedRoom(waterPosition, reflect(-viewRay, n));

      vec3 transmitted = refract(-viewRay, n, 1. / 1.333);
      float path = max(depth + h, .01) / max(-transmitted.y, .33);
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
      float curvature = (right + left + far + near - 4. * h) / (e * e);
      float focus = clamp(1. / max(.4, 1. + .25 * depth * curvature), .75, 1.7);
      float caustic = (mainThread * (.45 + .4 * counterFold) + fineThread * .16) *
                      (.15 + .85 * pool) * focus;
      float basinLight = .48 + .52 * grain(floorHit * 1.7 + vec2(3., 1.));
      vec3 absorption = exp(-path * vec3(4.1, 1.7, 7.0));
      vec3 bottom = vec3(.044, .064, .026) * bedShade * basinLight;
      bottom += vec3(.16, .19, .11) * caustic * basinLight * (.66 + .44 * drive);

      float r = length(p);
      float wallDistance = max(0., min(r - 1.5, 3. - r));
      float wetEdge = exp(-95. * wallDistance);
      vec3 color = mix(bottom * absorption, reflected, fresnel);
      color += wetEdge * (.028 + .034 * grain(q * 17.)) * vec3(.59, .73, .49);

      gl_FragColor = vec4(color, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  class TeaWater3D {
    constructor(THREE, flow, water) {
      this.flow = flow;
      this.water = water;
      this.surface = new THREE.Group();
      this.surface.name = 'Annular basin, Ø6.0 m × 20 mm';
      this.surface.position.y = 0.22;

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
        diameterScale: {value: 3 / flow.outer},
        lightOrigin: {value: new THREE.Vector3(1.032, 5.5, 0)},
        lightSpacing: {value: new THREE.Vector2(2.064, 3.4)},
        roomLimit: {value: new THREE.Vector2(6.125, 12.25)},
      };
      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: this.uniforms,
      });
      const surface = new THREE.Mesh(new THREE.RingGeometry(1.5, 3, 192, 28), material);
      surface.name = 'Refracting water surface';
      surface.rotation.x = -Math.PI / 2;
      this.surface.add(surface);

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
      ring('Outer basin apron', [[3.075, -.22], [3.075, .028], [3.067, .037], [3.029, .037]], body);
      ring('Outer retaining wall', [[3.0, .032], [3.0, -.024], [3.038, -.024], [3.038, .032]], wall);
      ring('Brushed outer coping', [[3.073, .019], [3.073, .031], [3.065, .038], [3.014, .038],
                                   [3.001, .03], [3.001, .019]], brushed);
      ring('Inner retaining wall', [[1.499, -.22], [1.499, .026], [1.475, .026]], wall);
      ring('Brushed inner coping', [[1.500, .005], [1.500, .026], [1.494, .035], [1.462, .035],
                                   [1.454, .028], [1.454, .011]], brushed);

      const base = new THREE.Mesh(new THREE.RingGeometry(1.5, 3.0, 192), bed);
      base.rotation.x = -Math.PI / 2;
      base.position.y = -.020;
      this.surface.add(base);
      const island = new THREE.Mesh(new THREE.CircleGeometry(1.461, 160), dry);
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

    update(dt, pump) {
      const time = this.water.time;
      this.uniforms.drive.value = pump;
      if (this.lastTime === time) return;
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
          const packed = Math.round(Math.max(0, Math.min(1, height[i] / .012 + .5)) * 65535);
          this.elevations[i * 4] = packed >> 8;
          this.elevations[i * 4 + 1] = packed & 255;
        }
        this.elevationMap.needsUpdate = true;
      }
      this.uniforms.time.value = time;
      this.texture.needsUpdate = true;
      this.lastTime = time;
    }
  }

  window.TeaWater3D = TeaWater3D;
})();
