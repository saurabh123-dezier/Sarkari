// Interactive 3D perspective tilt, specular sheen, scroll depth reveal, and ambient 3D canvas backdrop.
(function () {
  if (window.__SCIT_3D_EFFECTS__) return;
  window.__SCIT_3D_EFFECTS__ = true;

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouchDevice =
    window.matchMedia && window.matchMedia('(hover: none)').matches;

  function initAmbient3DBackdrop() {
    if (prefersReducedMotion || !document.body) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'scit-3d-backdrop';
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '0',
      opacity: '0.72'
    });
    document.body.prepend(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let pointerX = 0;
    let pointerY = 0;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener(
      'mousemove',
      (e) => {
        pointerX = (e.clientX / Math.max(width, 1) - 0.5) * 2;
        pointerY = (e.clientY / Math.max(height, 1) - 0.5) * 2;
      },
      { passive: true }
    );

    const palette = [
      'rgba(23, 105, 170, 0.16)',
      'rgba(8, 126, 139, 0.15)',
      'rgba(18, 52, 91, 0.12)',
      'rgba(36, 132, 209, 0.14)'
    ];

    const shapes = Array.from({ length: 14 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      z: 0.35 + Math.random() * 0.85,
      size: 18 + Math.random() * 34,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.24,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.008,
      type: i % 3, // 0: 3D sphere, 1: 3D cube wireframe, 2: tilted diamond prism
      color: palette[i % palette.length]
    }));

    function drawCube(cx, cy, size, angle, color) {
      const half = size * 0.5;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const depth = size * 0.35;

      const project = (px, py, pz) => {
        const rx = px * cos - pz * sin;
        const rz = px * sin + pz * cos;
        return [cx + rx + rz * 0.35, cy + py - rz * 0.22];
      };

      const pts = [
        project(-half, -half, -depth),
        project(half, -half, -depth),
        project(half, half, -depth),
        project(-half, half, -depth),
        project(-half, -half, depth),
        project(half, -half, depth),
        project(half, half, depth),
        project(-half, half, depth)
      ];

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7]
      ].forEach(([a, b]) => {
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b][0], pts[b][1]);
      });
      ctx.stroke();
    }

    function drawSphere(cx, cy, radius, color) {
      const grad = ctx.createRadialGradient(
        cx - radius * 0.32,
        cy - radius * 0.32,
        radius * 0.1,
        cx,
        cy,
        radius
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      grad.addColorStop(0.45, color);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawPrism(cx, cy, size, angle, color) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.7);
      ctx.lineTo(size * 0.58, 0);
      ctx.lineTo(0, size * 0.7);
      ctx.lineTo(-size * 0.58, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    let rafId = null;
    function frame() {
      if (document.hidden) {
        rafId = null;
        return;
      }

      ctx.clearRect(0, 0, width, height);

      shapes.forEach((s) => {
        s.x += s.vx;
        s.y += s.vy;
        s.angle += s.spin;

        if (s.x < -60) s.x = width + 60;
        if (s.x > width + 60) s.x = -60;
        if (s.y < -60) s.y = height + 60;
        if (s.y > height + 60) s.y = -60;

        const px = s.x + pointerX * 18 * s.z;
        const py = s.y + pointerY * 14 * s.z;

        if (s.type === 0) {
          drawSphere(px, py, s.size * 0.65, s.color);
        } else if (s.type === 1) {
          drawCube(px, py, s.size, s.angle, s.color);
        } else {
          drawPrism(px, py, s.size * 0.85, s.angle, s.color);
        }
      });

      rafId = window.requestAnimationFrame(frame);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !rafId) {
        rafId = window.requestAnimationFrame(frame);
      }
    });

    rafId = window.requestAnimationFrame(frame);
  }

  function attachTilt(el, maxTilt, lift) {
    if (!el || el.dataset.tiltAttached) return;
    el.dataset.tiltAttached = '1';
    el.setAttribute('data-tilt-3d', '');

    let raf = null;
    let targetRX = 0;
    let targetRY = 0;

    el.addEventListener('mousemove', (e) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;

      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);

      targetRY = (x - 0.5) * maxTilt * 2;
      targetRX = (0.5 - y) * maxTilt * 2;

      if (!raf) {
        raf = window.requestAnimationFrame(() => {
          raf = null;
          el.style.transform = `perspective(1000px) rotateX(${targetRX.toFixed(2)}deg) rotateY(${targetRY.toFixed(2)}deg) translateY(-${lift}px)`;
        });
      }
    });

    el.addEventListener('mouseleave', () => {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = null;
      }
      el.style.transform = '';
    });
  }

  function initInteractiveTilt() {
    if (prefersReducedMotion || isTouchDevice) return;

    document.querySelectorAll('.quick a').forEach((el) => attachTilt(el, 9, 5));
    document.querySelectorAll('.hero').forEach((el) => attachTilt(el, 2.2, 2));
    document.querySelectorAll('.panel, .info, .info-card').forEach((el) => {
      // Keep interactive form panels stable while typing in PDF.html.
      if (el.querySelector('input, textarea, select')) return;
      attachTilt(el, 2.0, 3);
    });
  }

  function initScrollReveal() {
    const targets = document.querySelectorAll('.quick a, .grid .panel, .info, .info-card');
    if (!targets.length) return;

    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );

    targets.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      el.classList.add('sr-3d-reveal');
      if (rect.top < window.innerHeight * 0.95) {
        el.style.transitionDelay = `${Math.min((idx % 4) * 55, 180)}ms`;
        window.requestAnimationFrame(() => el.classList.add('is-visible'));
      } else {
        observer.observe(el);
      }
    });
  }

  function init() {
    initAmbient3DBackdrop();
    initInteractiveTilt();
    initScrollReveal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
