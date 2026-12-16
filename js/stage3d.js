// 3D 舞台：Kibo 艙段、Int-Ball2、檢查點範圍球、AR marker、相機視線、軌跡
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

const K = window.KMath;
// 模擬座標 → three.js 座標：(x, y, z) 照用，z 朝上
function v3(p) { return new THREE.Vector3(p[0], p[1], p[2]); }

export class Stage {
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e1726);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 100);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(3.5, -4.2, 3.0);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(3.4, 0, 0.6);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xdde8ff, 0x223344, 1.6));
    const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(2, -3, 5); this.scene.add(dl);
    this.missionGroup = new THREE.Group(); this.scene.add(this.missionGroup);
    this._buildModule();
    this._buildRobot();
    this.trailGeo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(6000 * 3);
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trail = new THREE.Line(this.trailGeo, new THREE.LineBasicMaterial({ color: 0xffd54a }));
    this.scene.add(this.trail);
    this.follow = false;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    // 舞台藏起來、或正在拖積木時不重畫，把效能留給拖曳（平板才不會卡）
    const loop = () => {
      requestAnimationFrame(loop);
      const ws = window.KiboWS;
      if (!el.offsetParent && !el.classList.contains('fs')) return;
      if (ws && ws.isDragging()) return;
      this.controls.update(); this.renderer.render(this.scene, this.camera);
    };
    loop();
  }
  resize() {
    const w = this.el.clientWidth || 300, h = this.el.clientHeight || 200;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  _buildModule() {
    // 簡化的 Kibo 艙段外框：x -0.1~7.3 m，y ±1.06 m，z -0.25~1.95 m（AR marker 都貼在牆上）
    const g = new THREE.BoxGeometry(7.4, 2.12, 2.2);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x3d5a80 }));
    edges.position.set(3.6, 0, 0.85); this.scene.add(edges);
    const grid = new THREE.GridHelper(7.4, 37, 0x2a3f5f, 0x1b2a40);
    grid.rotation.x = Math.PI / 2; grid.position.set(3.6, 0, -0.25);
    grid.scale.set(1, 1, 2.12 / 7.4); this.scene.add(grid);
    const axes = new THREE.AxesHelper(0.5); axes.position.set(-0.1, -0.95, -0.4); this.scene.add(axes);
  }
  _buildRobot() {
    const r = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.5 }));
    r.add(body);
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 24), new THREE.MeshStandardMaterial({ color: 0x1565c0, emissive: 0x0d47a1 }));
    eye.rotation.z = Math.PI / 2; eye.position.x = 0.08; r.add(eye);
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.08, 0, 0), 0.35, 0x4fc3f7, 0.07, 0.04);
    r.add(arrow);
    r.add(new THREE.AxesHelper(0.12));
    this.robot = r; this.scene.add(r);
    this.sight = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: 0xff8a80, dashSize: 0.04, gapSize: 0.03 }));
    this.sight.visible = false; this.scene.add(this.sight);
  }
  setMission(world) {
    this.missionGroup.clear();
    this.cpMeshes = {};
    const gid = world.mission.goalpoint_id;
    for (const cp of world.mission.checkpoints) {
      const g = new THREE.Group();
      const isGoal = cp.checkpoint_id === gid;
      const col = isGoal ? 0x66bb6a : 0xffb74d;
      const radii = (cp.score_bands || []).map((b) => b.radius).sort((a, b) => a - b);
      radii.forEach((rad, i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 24, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: i === 0 ? 0.28 : 0.08, depthWrite: false }));
        g.add(m);
      });
      g.position.copy(v3(cp.position));
      const lbl = makeLabel((isGoal ? '終點 ' : '') + cp.checkpoint_id, isGoal ? '#a5d6a7' : '#ffe0b2');
      lbl.position.set(0, 0, 0.36); g.add(lbl);
      if (cp.attitude && cp.attitude.quaternion) {
        const tq = cp.attitude.quaternion;
        const ar = new THREE.ArrowHelper(v3(K.camera_dir(tq)), new THREE.Vector3(), 0.25, 0xffffff, 0.05, 0.03);
        ar.line.material.transparent = true; ar.line.material.opacity = 0.5; g.add(ar);
      }
      this.missionGroup.add(g);
      if (cp.marker_pose) {
        const mk = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xe53935, side: THREE.DoubleSide }));
        mk.position.copy(v3(cp.marker_pose.position));
        const mq = cp.marker_pose.quaternion || [0, 0, 0, 1];
        mk.quaternion.set(mq[0], mq[1], mq[2], mq[3]);
        mk.rotateY(Math.PI / 2);
        this.missionGroup.add(mk);
        const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([v3(cp.position), v3(cp.marker_pose.position)]),
          new THREE.LineBasicMaterial({ color: 0xe57373, transparent: true, opacity: 0.35 }));
        this.missionGroup.add(ln);
      }
      this.cpMeshes[cp.checkpoint_id] = g;
    }
    this.update(world, null);
  }
  markResult(cid, band) {
    const g = this.cpMeshes && this.cpMeshes[cid]; if (!g) return;
    const col = band >= 3 ? 0x42a5f5 : band === 2 ? 0xab47bc : band === 1 ? 0xef5350 : 0x616161;
    g.children.forEach((c) => { if (c.isMesh) c.material.color.setHex(col); });
  }
  update(world, focusCp) {
    this.robot.position.copy(v3(world.p));
    this.robot.quaternion.set(world.q[0], world.q[1], world.q[2], world.q[3]);
    const n = world.trail.length;
    for (let i = 0; i < n; i++) { const p = world.trail[i][1]; this.trailPos.set([p[0], p[1], p[2]], i * 3); }
    this.trailGeo.setDrawRange(0, n); this.trailGeo.attributes.position.needsUpdate = true;
    if (focusCp && focusCp.marker_pose) {
      this.sight.geometry.setFromPoints([v3(world.p), v3(focusCp.marker_pose.position)]);
      this.sight.computeLineDistances(); this.sight.visible = true;
    } else this.sight.visible = false;
    if (this.follow) this.controls.target.lerp(v3(world.p), 0.15);
  }
  clearTrail() { this.trailGeo.setDrawRange(0, 0); }
}
function makeLabel(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); x.font = 'bold 40px sans-serif'; x.fillStyle = color; x.textAlign = 'center'; x.fillText(text, 128, 46);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(0.5, 0.125, 1); return s;
}
window.KiboStage = Stage;
window.dispatchEvent(new Event('kibo-stage-ready'));
