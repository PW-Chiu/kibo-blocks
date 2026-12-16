// 向量與四元數工具（瀏覽器模擬與執行環境共用；與匯出 Python 的輔助函式同名同義）
// 向量 = [x, y, z]；四元數 = [x, y, z, w]（與 ROS geometry_msgs 相同順序）
(function () {
  const K = {};
  K.vec = (x, y, z) => [Number(x) || 0, Number(y) || 0, Number(z) || 0];
  K.v_add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  K.v_sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  K.v_scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  K.v_dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  K.v_cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  K.v_len = (a) => Math.sqrt(K.v_dot(a, a));
  K.v_norm = (a) => { const n = K.v_len(a); return n < 1e-12 ? [0, 0, 0] : K.v_scale(a, 1 / n); };
  K.v_dist = (a, b) => K.v_len(K.v_sub(a, b));
  K.v_clamp_len = (a, m) => { const n = K.v_len(a); return n > m && n > 1e-12 ? K.v_scale(a, m / n) : a.slice(); };

  K.q_norm = (q) => { const n = Math.hypot(q[0], q[1], q[2], q[3]); return n < 1e-12 ? [0, 0, 0, 1] : q.map((c) => c / n); };
  K.q_mul = (a, b) => {
    const [x1, y1, z1, w1] = a, [x2, y2, z2, w2] = b;
    return [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
            w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2];
  };
  K.q_inv = (q) => { const n = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3] || 1; return [-q[0] / n, -q[1] / n, -q[2] / n, q[3] / n]; };
  K.rotm = (q) => {
    const [x, y, z, w] = K.q_norm(q);
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  };
  K.body_to_world = (v, q) => { const R = K.rotm(q); return [0, 1, 2].map((i) => R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]); };
  K.world_to_body = (v, q) => { const R = K.rotm(q); return [0, 1, 2].map((i) => R[0][i] * v[0] + R[1][i] * v[1] + R[2][i] * v[2]); };
  K.q_angle_deg = (a, b) => {
    const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / ((Math.hypot(...a) * Math.hypot(...b)) || 1);
    return 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI;
  };
  // 姿態誤差向量（機體座標，弧度）：把目前姿態轉到目標姿態所需的旋轉軸 × 角度。PD 扭力 = Kp*誤差 - Kd*角速度
  K.q_error_vec = (qc, qt) => {
    let e = K.q_mul(K.q_inv(qc), qt);
    if (e[3] < 0) e = e.map((c) => -c);
    const s = Math.hypot(e[0], e[1], e[2]);
    if (s < 1e-12) return [0, 0, 0];
    const ang = 2 * Math.atan2(s, e[3]);
    return [e[0] / s * ang, e[1] / s * ang, e[2] / s * ang];
  };
  K.q_from_axis_angle = (axis, deg) => {
    const u = K.v_norm(axis), h = deg * Math.PI / 360, s = Math.sin(h);
    return [u[0] * s, u[1] * s, u[2] * s, Math.cos(h)];
  };
  K.q_slerp = (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map((c) => -c); d = -d; }
    if (d > 0.9995) return K.q_norm(a.map((c, i) => c + t * (b[i] - c)));
    const th = Math.acos(d), s = Math.sin(th);
    return K.q_norm(a.map((c, i) => (Math.sin((1 - t) * th) * c + Math.sin(t * th) * b[i]) / s));
  };
  K.camera_dir = (q) => K.body_to_world([1, 0, 0], q);
  // 讓相機(+X)從 pos 對準 target 的姿態：以 q_ref 為基礎做最小旋轉(swing)，保留原本繞視線的 roll
  K.q_look_at = (pos, target, qref) => {
    const a = K.camera_dir(qref), b = K.v_norm(K.v_sub(target, pos));
    const ax = K.v_cross(a, b), s = K.v_len(ax), c = K.v_dot(a, b);
    if (s < 1e-9) return qref.slice();
    const th = Math.atan2(s, c), h = Math.sin(th / 2);
    return K.q_norm(K.q_mul([ax[0] / s * h, ax[1] / s * h, ax[2] / s * h, Math.cos(th / 2)], qref));
  };
  // ---- 與官方 judge.py 相同的評分演算法 ----
  const twistDeg = (q, axis) => {
    let [x, y, z, w] = K.q_norm(q);
    if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    return 2 * Math.atan2(x * axis[0] + y * axis[1] + z * axis[2], w) * 180 / Math.PI;
  };
  K.judge_centering = (pos, q, marker) => {
    const va = K.v_norm(K.v_sub(marker, pos)), f = K.camera_dir(q);
    return Math.acos(Math.max(-1, Math.min(1, K.v_dot(f, va)))) * 180 / Math.PI;
  };
  K.judge_roll = (pos, q, marker, qt) => {
    const va = K.v_norm(K.v_sub(marker, pos));
    const rd = twistDeg(q, va) - twistDeg(qt, va);
    return Math.abs(((rd + 180) % 360 + 360) % 360 - 180);
  };
  K.band_level = (value, bands, key) => {
    let best = 0;
    for (const b of bands || []) if (value <= b[key] && b.level > best) best = b.level;
    return best;
  };
  window.KMath = K;
})();
