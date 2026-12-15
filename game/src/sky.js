// Sky, sun, day/night cycle, environment lighting and post-processing.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

export class Atmosphere {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.time = 15.5; // hours
    this.speed = 1 / 50; // game hours per real second (~20 min per day)
    this.sky = new Sky(); this.sky.scale.setScalar(9000); scene.add(this.sky);
    const u = this.sky.material.uniforms; u.turbidity.value = 4; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85;
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(4096, 4096); s.camera.near = 1; s.camera.far = 700; s.bias = -0.0004; s.normalBias = 0.06;
    const R = 130; Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R }); s.camera.updateProjectionMatrix();
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd6ff, 0x5a5648, 0.6); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xbfd0e0, 0.0011);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene(); this.envSky = new Sky(); this.envSky.scale.setScalar(1000); this.envScene.add(this.envSky);
    this.stars = this.makeStars(); scene.add(this.stars);
    this.night = 0; this._envT = -99; this.sunDir = new THREE.Vector3();
    // post
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    // clamp NaN/inf speculars so bloom cannot smear them into black blocks
    this.composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); vec3 v=c.rgb; if(!(v.r==v.r)||!(v.g==v.g)||!(v.b==v.b)) v=vec3(0.0); gl_FragColor=vec4(clamp(v,0.0,40.0),1.0); }' }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.6, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.apply(true);
  }
  makeStars() {
    const n = 1500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, y = Math.random() * 0.95 + 0.05, r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r * 4000, y * 4000, Math.sin(a) * r * 4000], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    return new THREE.Points(g, m);
  }
  resize(w, h) { this.composer.setSize(w, h); }
  apply(force) {
    const t = this.time, ang = ((t - 6) / 12) * Math.PI; // sunrise 6, sunset 18
    const el = Math.sin(ang) * 0.92, az = Math.cos(ang);
    const day = el > -0.12;
    // moon stands in for the sun at night
    const dir = day ? new THREE.Vector3(az, Math.max(el, 0.02) + 0.02, 0.45).normalize() : new THREE.Vector3(-az * 0.6, 0.7, -0.4).normalize();
    this.sunDir.copy(dir);
    const k = THREE.MathUtils.smoothstep(el, -0.12, 0.18); // 0 night .. 1 day
    this.night = 1 - k;
    const u = this.sky.material.uniforms;
    u.sunPosition.value.set(az, el, 0.45).normalize();
    this.sky.material.uniforms.rayleigh.value = 1.2 + (1 - k) * 1.5;
    const warm = THREE.MathUtils.smoothstep(el, 0.0, 0.45);
    this.sun.color.setRGB(1, 0.62 + 0.36 * warm, 0.38 + 0.58 * warm).lerp(new THREE.Color(0x8fa8ff), 1 - k);
    this.sun.intensity = 1.1 * (1 - k) + 4.6 * k * (0.35 + 0.65 * warm);
    this.hemi.intensity = 1.7 - 1.35 * k;
    this.hemi.color.set(0xbfd6ff).lerp(new THREE.Color(0x4a5f8f), 1 - k); this.hemi.groundColor.set(0x5a5648).lerp(new THREE.Color(0x3a3024), 1 - k);
    this.renderer.toneMappingExposure = 0.85 - 0.23 * k;
    this.scene.fog.color.set(0xc3d2e0).lerp(new THREE.Color(0xe9b98a), (1 - warm) * k).lerp(new THREE.Color(0x070b14), 1 - k);
    this.stars.material.opacity = (1 - k) * 0.9;
    this.bloom.strength = 0.18 + (1 - k) * 0.45;
    if (force || Math.abs(t - this._envT) > 0.25) {
      this._envT = t;
      const eu = this.envSky.material.uniforms; for (const key of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) eu[key].value = u[key].value; eu.sunPosition.value.copy(u.sunPosition.value);
      const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.2 + 0.35 * k; old?.dispose();
    }
  }
  update(dt, focus) {
    this.time = (this.time + dt * this.speed) % 24;
    this.apply(false);
    // shadow frustum follows the focus point, snapped to texels to avoid shimmering
    const d = 300; this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, d);
    this.sky.position.copy(this.camera.position); this.stars.position.copy(this.camera.position);
  }
  render() { this.composer.render(); }
  clock() { const h = Math.floor(this.time), m = Math.floor((this.time % 1) * 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }
}
