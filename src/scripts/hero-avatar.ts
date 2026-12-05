// ============================================================
// Hero 3D 形象（GLB 网格 + 交互系统）
// ------------------------------------------------------------
// 模型：public/models/avatar.glb
//   图像转 3D 高精度网格（含烘焙贴图），优化管线：
//   83.4MB 原始 → 减面 20% → 贴图 2048 WebP(q88) → meshopt 顶点量化 → 3.81MB
//   依赖扩展：EXT_meshopt_compression（MeshoptDecoder）+ KHR_mesh_quantization
// 交互：
//   · 待机：呼吸浮动 / 微摆（reduced-motion 关闭）
//   · 页面滚动：滚动进度驱动转身「目送」（scroll-linked，不劫持滚轮）
//   · 拖拽：按住左右拖 → 自由旋转（释放带惯性）
//   · 点按：跳跃 + squash & stretch（无骨骼，整模动作）
//   · 指针悬停：整模轻微倾斜跟随
// 生命周期：
//   挂载走 document 级 astro:page-load；astro:before-swap 时 dispose
//   （renderer / 监听器 / 观察者 / geometry / material / texture 全回收）。
// 调试：window.__ORIN_AVATAR__.getState()。
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const INK = 0x141414;
const TARGET_HEIGHT = 1.8; // 归一化后人物高度（取景用）

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (p: number) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const damp = (cur: number, target: number, lambda: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** 分段曲线插值：给定点列 [(p, v), ...] 线性插值 */
function curve(p: number, points: [number, number][]) {
  if (p <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (p <= points[i][0]) {
      const [p0, v0] = points[i - 1];
      const [p1, v1] = points[i];
      return lerp(v0, v1, (p - p0) / (p1 - p0));
    }
  }
  return points[points.length - 1][1];
}

interface AvatarInstance {
  dispose(): void;
  popIn(): void;
  /** 电影感镜头：0 = 全景建立镜头，1 = 长焦推近的特写 */
  setCinema(progress: number): void;
  getState(): Record<string, unknown>;
}

/** 初始化 Hero 3D 画布。幂等：同一容器重复调用返回已有实例。 */
export function initHeroAvatar(container: HTMLElement): AvatarInstance {
  if ((container as any).__avatarInstance) return (container as any).__avatarInstance as AvatarInstance;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const modelUrl = container.dataset.model || 'models/avatar.glb';

  // ---------- 场景 / 相机 / 渲染器 ----------
  const scene = new THREE.Scene();
  // 电影感取景：从 42° 广角建立镜头，滚动推到 30° 长焦特写。
  // 长焦压缩能让人物从"网页素材"变成"镜头里的主体"。
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
  camera.position.set(0, 1.42, 4.05);
  camera.lookAt(0, 1.0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0); // 透明：卡片白底 + 海报图兜底
  // ACES：高光滚降，避免戏剧光把烘焙贴图打出死白
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'pan-y'; // 移动端纵向滚动穿透，横向拖拽留给旋转
  canvas.style.cursor = 'grab';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    '我的 Q 版 3D 形象：黑刺猬头、圆框眼镜、手持咖啡，可拖拽旋转、点击跳跃',
  );

  // 戏剧化布光：暖主光 + 冷补光 + 紫轮廓光。
  // 三者色温拉开，人物才有体积；统一白光会把模型拍成平面素材。
  scene.add(new THREE.HemisphereLight(0xf3efe2, 0x1b1626, 0.62));

  const key = new THREE.SpotLight(0xfff0d8, 26, 13, Math.PI / 4.4, 0.62, 1.35);
  key.position.set(2.7, 4.1, 3.3);
  key.target.position.set(0, 1.05, 0);
  scene.add(key, key.target);

  const fill = new THREE.DirectionalLight(0xd8e4ff, 0.52);
  fill.position.set(-3.1, 1.4, 2.6);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0x8b63ff, 2.0);
  rim.position.set(-2.7, 2.5, -2.2);
  scene.add(rim);

  // 轻雾：只在镜头推进后把背景压下去，避免人物"贴"在纸面上
  scene.fog = new THREE.Fog(0x14140f, 6.5, 13);

  const disposables: { geometry?: THREE.BufferGeometry; materials?: THREE.Material[] }[] = [];

  // 地面接触阴影（扁平贴纸风：实色半透明圆片）
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 26),
    new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.16 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  scene.add(shadow);

  // ---------- 空间层：让"人物"变成"场景" ----------
  // 只用线、点、单色：不抢人物，也不破坏极简色彩。
  // 轨道环 / 地面网格 / 悬浮微粒都随滚动镜头一起转，形成纵深参照。
  const ringGeo = new THREE.TorusGeometry(1.06, 0.0035, 6, 128);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x6c3bff, transparent: true, opacity: 0.32, depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.set(Math.PI / 2.25, 0, 0.16);
  ring.position.y = 0.94;
  scene.add(ring);
  disposables.push({ geometry: ringGeo, materials: [ringMat] });

  const outerGeo = new THREE.TorusGeometry(1.32, 0.0018, 4, 128);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x14140f, transparent: true, opacity: 0.18, depthWrite: false,
  });
  const outer = new THREE.Mesh(outerGeo, outerMat);
  outer.rotation.set(Math.PI / 2.6, 0.3, -0.1);
  outer.position.y = 0.86;
  scene.add(outer);
  disposables.push({ geometry: outerGeo, materials: [outerMat] });

  const grid = new THREE.GridHelper(2.8, 14, 0x14140f, 0x14140f);
  grid.position.y = 0.002;
  const gridMat = grid.material as THREE.Material;
  gridMat.transparent = true;
  gridMat.opacity = 0.085;
  gridMat.depthWrite = false;
  scene.add(grid);
  disposables.push({ geometry: grid.geometry, materials: [gridMat] });

  const dustCount = 54;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = (i / dustCount) * Math.PI * 2 * 1.7;
    const r = 0.85 + ((i * 37) % 11) / 22;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.12 + ((i * 23) % 17) / 10;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0x14140f, size: 0.014, transparent: true, opacity: 0.42, depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);
  disposables.push({ geometry: dustGeo, materials: [dustMat] });

  // ---------- 交互状态 ----------
  const state = {
    yaw: 0,
    dragYaw: 0,
    dragVel: 0,
    scrollYaw: 0,
    pitch: 0,
    dragging: false,
    jumping: false,
    jumpStart: -1,
    popT: -1, // popIn 出场动画进度（-1 未激活）
    popStart: -1,
    pointerNX: 0,
    pointerNY: 0,
    pointerActive: false,
    visible: true,
    modelReady: false,
    loadError: false,
    cinema: 0,          // 当前镜头进度（阻尼后）
    cinemaTarget: 0,    // 滚动写入的目标进度
  };

  // 模型容器：squash/stretch 以脚底（原点）为枢轴
  const avatar = new THREE.Group();
  scene.add(avatar);
  // 默认补播一次：3D 已成为首屏主体，模型加载完成时做一次"出场排印"。
  let pendingPop = true;

  // ---------- 指针交互 ----------
  let downX = 0, downY = 0, downT = 0, lastX = 0, lastDX = 0;

  const onPointerDown = (e: PointerEvent) => {
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 合成事件无活跃指针时忽略 */ }
    state.dragging = true;
    state.dragVel = 0;
    downX = lastX = e.clientX;
    downY = e.clientY;
    downT = performance.now();
    canvas.style.cursor = 'grabbing';
  };
  const onPointerMove = (e: PointerEvent) => {
    if (state.dragging) {
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      lastDX = dx;
      state.dragYaw += dx * 0.012;
    } else {
      const rect = container.getBoundingClientRect();
      state.pointerNX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      state.pointerNY = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
      state.pointerActive = true;
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    try { canvas.releasePointerCapture?.(e.pointerId); } catch { /* 忽略 */ }
    state.dragging = false;
    canvas.style.cursor = 'grab';
    const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
    const elapsed = performance.now() - downT;
    if (dist < 8 && elapsed < 450) {
      // 点按（非拖拽）：跳跃 + squash
      state.jumping = true;
      state.jumpStart = performance.now() / 1000;
    } else {
      state.dragVel = clamp(lastDX * 0.012, -0.25, 0.25); // 惯性
      lastDX = 0;
    }
  };
  const onPointerLeave = () => {
    state.pointerActive = false;
    state.pointerNX = 0;
    state.pointerNY = 0;
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  // ---------- 滚动联动（只读进度，不劫持滚轮） ----------
  const onScroll = () => {
    const p = clamp(window.scrollY / (window.innerHeight * 0.85), 0, 1);
    state.scrollYaw = p * 2.6; // ~150°：下滑侧后目送，回滚转回
    state.pitch = p * 0.1;
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---------- 可见性门控 ----------
  const io = new IntersectionObserver((entries) => {
    state.visible = entries[0].isIntersecting;
  });
  io.observe(container);

  // ---------- 尺寸自适应 ----------
  function fit() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(container);

  // ---------- 加载模型 ----------
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(
    modelUrl,
    (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      // 归一化：等比缩放到目标高度，脚踩 y=0，x/z 居中
      const s = TARGET_HEIGHT / size.y;
      model.scale.setScalar(s);
      model.position.set(
        -((box.min.x + box.max.x) / 2) * s,
        -box.min.y * s,
        -((box.min.z + box.max.z) / 2) * s,
      );
      avatar.add(model);

      // 收集可释放资源
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          disposables.push({ geometry: mesh.geometry, materials: Array.isArray(mesh.material) ? mesh.material : [mesh.material] });
        }
      });

      state.modelReady = true;
      // 海报只在模型真正就绪后退场，避免切换瞬间露出空画布。
      document.body.classList.add('hero-3d-ready');
      // canvas 淡入由 CSS（body.hero-3d-mode + hero-3d-ready）接管。
      // 模型加载完成前收到的弹出请求，在这里补播。
      if (pendingPop) {
        pendingPop = false;
        state.popStart = performance.now() / 1000;
        state.popT = 0;
      }
    },
    undefined,
    () => {
      // 加载失败：自动切回平面模式（海报永久兜底）
      state.loadError = true;
      document.body.classList.remove('hero-3d-mode', 'hero-3d-ready');
      const btn = document.getElementById('hero-mode-toggle');
      if (btn) btn.setAttribute('aria-pressed', 'false');
      try { localStorage.setItem('hero-mode', 'flat'); } catch { /* 忽略 */ }
    },
  );

  // ---------- 渲染循环 ----------
  let rafId = 0;
  let lastT = performance.now() / 1000;

  // 跳跃曲线（squash & stretch 四段）：
  // 0~0.14 蓄力压扁 → 0.14~0.5 跳起（y 抛物线 + 起跳拉伸）→ 0.5~0.72 落地再压扁 → 0.72~1 回弹归位
  const JUMP_MS = 950;
  const jumpY = (p: number) => curve(p, [[0, 0], [0.14, 0], [0.32, 0.24], [0.5, 0], [1, 0]]);
  const jumpSY = (p: number) => curve(p, [[0, 1], [0.14, 0.86], [0.2, 1.1], [0.32, 1.04], [0.5, 0.98], [0.6, 0.88], [0.72, 1.05], [0.85, 0.98], [1, 1]]);

  // 切入 3D 的出场弹出动画时长
  const POP_MS = 700;
  let frame = 0;

  function tick() {
    rafId = requestAnimationFrame(tick);
    // 镜头阻尼不能随可见性停摆：滚动写入的 progress 需要持续收敛，
    // 否则滚回来时相机会从旧位置突跳。渲染本身才做可见性门控。
    if (!state.modelReady) return;

    const now = performance.now() / 1000;
    const dt = clamp(now - lastT, 0, 0.05);
    lastT = now;
    const t = now;

    // ---------- 电影感运镜 ----------
    // 滚动把 progress 写进来；这里再做一层阻尼，让镜头有"重量"。
    // 广角建立镜头 → 长焦推进 + 轻微侧移 + 主光收强、轮廓光抬起。
    state.cinema = damp(state.cinema, state.cinemaTarget, 4.5, dt);
    const cp = state.cinema;
    camera.position.x = damp(camera.position.x, cp * 0.3, 5, dt);
    camera.position.y = damp(camera.position.y, 1.42 - cp * 0.19, 5, dt);
    camera.position.z = damp(camera.position.z, 4.05 - cp * 1.4, 5, dt);
    const nextFov = 42 - cp * 12;
    if (Math.abs(camera.fov - nextFov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(cp * 0.06, 1.0 + cp * 0.1, 0);
    key.intensity = 26 + cp * 9;
    rim.intensity = 2.0 + cp * 2.6;
    ringMat.opacity = 0.32 + cp * 0.2;
    grid.rotation.y = cp * 0.22;
    if (!reduceMotion) {
      ring.rotation.z += dt * 0.07;
      outer.rotation.z -= dt * 0.045;
      dust.rotation.y += dt * (0.05 + cp * 0.14);
    }

    // 目标 yaw = 滚动联动 + 拖拽偏移（含惯性衰减）
    if (!state.dragging) {
      state.dragYaw += state.dragVel;
      state.dragVel *= Math.pow(0.06, dt);
    }
    state.yaw = damp(state.yaw, state.scrollYaw + state.dragYaw, 6, dt);

    // 基础旋转：yaw（转身）+ pitch（滚动俯仰）+ 悬停倾斜 + 待机微摆
    const leanZ = state.pointerActive ? -state.pointerNX * 0.05 : 0;
    const leanX = state.pointerActive ? state.pointerNY * 0.04 : 0;
    const idleSway = reduceMotion ? 0 : Math.sin(t * 0.8) * 0.015;
    avatar.rotation.y = state.yaw;
    avatar.rotation.x = state.pitch + leanX;
    avatar.rotation.z = leanZ + idleSway;

    // 待机呼吸浮动 + 影子同步
    let bob = 0;
    if (!reduceMotion) {
      bob = Math.sin(t * 1.7) * 0.02;
      shadow.material.opacity = 0.16 - bob * 0.25;
      shadow.scale.setScalar(1 - bob * 1.2);
    }

    // 切入 3D 弹出动画：从小到大 + 过冲回弹（带轻微 y 上升）
    // 动画期间接管 scale/position，结束后交还给待机/跳跃逻辑
    if (state.popT >= 0) {
      const p = (t - state.popStart) / (POP_MS / 1000);
      if (p >= 1) {
        state.popT = -1;
      } else {
        // 弹性曲线：easeOutBack（从 0 长到 1，过冲到 1.08 再回1）
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const q = clamp(p, 0, 1);
        const s = 1 + c3 * Math.pow(q - 1, 3) + c1 * Math.pow(q - 1, 2);
        // 底部地面基准：缩放为 0 时从脚底长出（脚底固定在地面，头向上长）
        const base = 0.001;
        const scale = base + (1 - base) * s;
        avatar.scale.set(scale, scale, scale);
        // 出场伴随轻微上浮：中段抬 0.15 再落回（视觉上"跳出来"）
        avatar.position.y = bob + Math.sin(q * Math.PI) * 0.18;
        // 影子随缩放同步生长
        shadow.scale.setScalar(scale);
        shadow.material.opacity = 0.16 * scale;
      }
    }

    // 点按跳跃：squash & stretch（reduced-motion 降级为轻微原地压弹）
    if (state.jumping) {
      const p = (t - state.jumpStart) / (JUMP_MS / 1000);
      if (p >= 1) {
        state.jumping = false;
        avatar.position.y = 0;
        avatar.scale.set(1, 1, 1);
      } else if (reduceMotion) {
        const tiny = Math.sin(p * Math.PI) * 0.04;
        avatar.position.y = 0;
        avatar.scale.set(1 + tiny * 0.5, 1 - tiny, 1 + tiny * 0.5);
      } else {
        avatar.position.y = bob + jumpY(p);
        const sy = jumpSY(p);
        avatar.scale.set(1 + (1 - sy) * 0.6, sy, 1 + (1 - sy) * 0.6);
        avatar.rotation.z += Math.sin(p * Math.PI) * 0.05; // 跳跃中微歪
      }
    } else if (state.popT < 0) {
      // 非弹出、非跳跃：待机常态
      avatar.position.y = bob;
      avatar.scale.set(1, 1, 1);
    }

    // IntersectionObserver 在 ScrollTrigger 的 pin（fixed + transform）下会误报，
    // 用视口矩形复核一次；每 6 帧读一次，避免每帧强制布局。
    if (frame % 6 === 0) {
      const r = container.getBoundingClientRect();
      state.visible = r.width > 0 && r.height > 0 &&
        r.bottom > -40 && r.top < window.innerHeight + 40;
    }
    frame++;
    if (state.visible) renderer.render(scene, camera);
  }
  tick();

  const instance: AvatarInstance = {
    // 切入 3D 时调用：模型从小到大弹出（模型未就绪则标记待播，加载完自动播）
    popIn() {
      if (state.modelReady) {
        state.popStart = performance.now() / 1000;
        state.popT = 0;
        // 出场时顺便重置拖拽偏移，面向用户弹出
        state.dragYaw = 0;
        state.dragVel = 0;
      } else {
        pendingPop = true;
      }
    },
    // 由 cinema.ts 的首屏 pin/scrub 驱动，进度 0..1
    setCinema(progress: number) {
      state.cinemaTarget = clamp(progress, 0, 1);
    },
    dispose() {
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      for (const d of disposables) {
        d.geometry?.dispose();
        for (const m of d.materials || []) {
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.aoMap?.dispose();
          m.dispose();
        }
      }
      shadow.geometry.dispose();
      (shadow.material as THREE.Material).dispose();
      renderer.dispose();
      canvas.remove();
      document.body.classList.remove('hero-3d-ready');
      delete (container as any).__avatarInstance;
    },
    getState() {
      return {
        modelReady: state.modelReady,
        loadError: state.loadError,
        yaw: +state.yaw.toFixed(3),
        dragYaw: +state.dragYaw.toFixed(3),
        scrollYaw: +state.scrollYaw.toFixed(3),
        dragging: state.dragging,
        jumping: state.jumping,
        popActive: state.popT >= 0,
        pendingPop,
        pointerNX: +state.pointerNX.toFixed(3),
        pointerNY: +state.pointerNY.toFixed(3),
        pointerActive: state.pointerActive,
        cinema: +state.cinema.toFixed(3),
        cinemaTarget: +state.cinemaTarget.toFixed(3),
        cameraZ: +camera.position.z.toFixed(3),
        fov: +camera.fov.toFixed(2),
        reduceMotion,
        visible: state.visible,
        canvasAttached: !!container.contains(canvas),
      };
    },
  };
  (container as any).__avatarInstance = instance;
  (window as any).__ORIN_AVATAR__ = instance;
  return instance;
}
