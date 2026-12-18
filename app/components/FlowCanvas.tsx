"use client";

import { useEffect, useRef } from "react";
import { SOURCES, nodePercentPosition } from "./sourceVisuals";

type Point = { x: number; y: number };

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  source: number;
  age: number;
  life: number;
  size: number;
  seed: number;
  trail: Point[];
};

type Wave = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  bars: number;
  barWidth: number;
  gap: number;
};

const MAX_DPR = 2;

function hexToRgb(hex: string) {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
  const number = Number.parseInt(full, 16);
  return {
    r: (number >> 16) & 255,
    g: (number >> 8) & 255,
    b: number & 255,
  };
}

function makeSprite(color: string) {
  const sprite = document.createElement("canvas");
  sprite.width = 64;
  sprite.height = 64;
  const context = sprite.getContext("2d");
  if (!context) return sprite;
  const ctx = context;
  const { r, g, b } = hexToRgb(color);
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.2, `rgba(${r},${g},${b},0.95)`);
  gradient.addColorStop(0.5, `rgba(${r},${g},${b},0.38)`);
  gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return sprite;
}

export default function FlowCanvas({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ctx = context;
    const surface = canvas;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = motionQuery.matches;
    const sprites = SOURCES.map((source) => makeSprite(source.color));

    let width = 0;
    let height = 0;
    let dpr = 1;
    let sourcePoints: Point[] = [];
    let frame = 0;
    let lastTimestamp = 0;
    let time = 0;
    let energy = 0;
    let visible = true;
    let particles: Particle[] = [];
    // Stagger the first emission of each source so lights enter calmly.
    const emitters = SOURCES.map((_, index) => (index / SOURCES.length) * 3.2 + Math.random() * 0.3);

    let wave: Wave = {
      cx: 0,
      cy: 0,
      width: 0,
      height: 0,
      bars: 0,
      barWidth: 0,
      gap: 0,
    };

    function layoutSources() {
      sourcePoints = SOURCES.map((_, index) => {
        const position = nodePercentPosition(index);
        return {
          x: (position.x / 100) * width,
          y: (position.y / 100) * height,
        };
      });
    }

    function layoutWave() {
      const compact = width < 590;
      const waveWidth = Math.min(width * (compact ? 0.46 : 0.36), 360);
      const waveHeight = Math.min(height * 0.16, 74);
      const barCount = Math.max(18, Math.min(36, Math.round(waveWidth / 9.5)));
      const gap = Math.max(2.8, (waveWidth / barCount) * 0.42);
      const barWidth = (waveWidth - gap * (barCount - 1)) / barCount;
      wave = {
        cx: width / 2,
        cy: height / 2,
        width: waveWidth,
        height: waveHeight,
        bars: barCount,
        barWidth,
        gap,
      };
    }

    function emit(sourceIndex: number) {
      const origin = sourcePoints[sourceIndex];
      if (!origin) return;
      const dx = wave.cx - origin.x;
      const dy = wave.cy - origin.y;
      const distance = Math.hypot(dx, dy) || 1;
      const normalX = dx / distance;
      const normalY = dy / distance;
      const tangentX = -normalY;
      const tangentY = normalX;
      const drift = (Math.random() - 0.5) * 30;
      const push = 10 + Math.random() * 20;
      particles.push({
        x: origin.x,
        y: origin.y,
        vx: normalX * push + tangentX * drift,
        vy: normalY * push + tangentY * drift,
        source: sourceIndex,
        age: 0,
        life: 4 + Math.random() * 0.7,
        size: 4.2 + Math.random() * 2.4,
        seed: Math.random() * 1000,
        trail: [{ x: origin.x, y: origin.y }],
      });
    }

    function step(delta: number) {
      time += delta;
      energy *= Math.exp(-delta * 1.85);

      const compact = width < 520;
      const scale = Math.max(0.38, Math.min(width / 1000, 1));
      const maxParticles = compact ? 8 : 11;

      for (let index = 0; index < emitters.length; index += 1) {
        emitters[index] -= delta;
        if (emitters[index] > 0) continue;
        if (particles.length < maxParticles) emit(index);
        emitters[index] = (compact ? 3.4 : 2.9) + Math.random() * (compact ? 1.1 : 1);
      }

      const absorbRadius = Math.max(compact ? 16 : 20, wave.height * 0.28);
      const survivors: Particle[] = [];
      for (const particle of particles) {
        particle.age += delta;
        const dx = wave.cx - particle.x;
        const dy = wave.cy - particle.y;
        const distance = Math.hypot(dx, dy) || 1;
        if (distance < absorbRadius || particle.age > particle.life) {
          if (distance < absorbRadius) energy = Math.min(1, energy + 0.14);
          continue;
        }
        const progress = Math.min(1, particle.age / particle.life);
        const pull = (90 + 220 * progress * progress) * scale;
        // The swirl eases off near the waveform so every light lands cleanly.
        const swirl =
          10 * scale * Math.min(1, distance / (170 * scale)) * (0.65 + 0.35 * Math.sin(particle.seed + particle.age * 0.8));
        const ax = (dx / distance) * pull - (dy / distance) * swirl;
        const ay = (dy / distance) * pull + (dx / distance) * swirl;
        particle.vx += ax * delta;
        particle.vy += ay * delta;
        const damping = Math.exp(-0.55 * delta);
        particle.vx *= damping;
        particle.vy *= damping;
        const speed = Math.hypot(particle.vx, particle.vy);
        const maxSpeed = 220 * scale + 24;
        if (speed > maxSpeed) {
          particle.vx = (particle.vx / speed) * maxSpeed;
          particle.vy = (particle.vy / speed) * maxSpeed;
        }
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
        particle.trail.push({ x: particle.x, y: particle.y });
        if (particle.trail.length > (compact ? 6 : 8)) particle.trail.shift();
        survivors.push(particle);
      }
      particles = survivors;
    }

    function drawWaveform(phase: number, animate: boolean) {
      const { cx, cy, width: waveWidth, height: waveHeight, bars, barWidth, gap } = wave;
      if (!bars || barWidth <= 0) return;
      const compact = width < 590;
      const shimmer = animate ? Math.sin(phase * 0.6) * 14 : 0;
      const gradient = ctx.createLinearGradient(
        cx - waveWidth / 2 + shimmer,
        0,
        cx + waveWidth / 2 + shimmer,
        0,
      );
      gradient.addColorStop(0, "#7ee1ff");
      gradient.addColorStop(0.34, "#669bff");
      gradient.addColorStop(0.68, "#8f7eff");
      gradient.addColorStop(1, "#d095ff");
      ctx.fillStyle = gradient;
      ctx.shadowColor = `rgba(94, 145, 255, ${0.58 + energy * 0.26})`;
      ctx.shadowBlur = (compact ? 10 : 18) + energy * 8;
      const radius = barWidth / 2;
      for (let index = 0; index < bars; index += 1) {
        const u = (index + 0.5) / bars;
        const arch = Math.pow(Math.sin(Math.PI * u), 0.58);
        const texture = 0.78 + 0.22 * Math.sin(index * 1.63 + 0.7);
        const motion = animate
          ? 0.38 +
            0.62 *
              (0.5 +
                0.5 *
                  (Math.sin(phase * 2.15 + index * 0.56 + Math.sin(phase * 0.9 + index * 0.19) * 1.15) * 0.55 +
                    Math.sin(phase * 1.32 - index * 0.3 + 1.45) * 0.28 +
                    Math.sin(phase * 0.72 + index * 0.11) * 0.17))
          : 0.5 +
            0.5 *
              Math.abs(Math.sin(index * 0.71 + 0.5) * 0.62 + Math.sin(index * 0.31 + 1.2) * 0.38);
        const boost = 1 + energy * 0.26 * arch;
        const amplitude = Math.min(1.18, (0.22 + 0.78 * arch) * texture * motion * boost);
        const barHeight = Math.max(barWidth * 1.25, waveHeight * amplitude);
        const x = cx - waveWidth / 2 + index * (barWidth + gap);
        const y = cy - barHeight / 2;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, barWidth, barHeight, radius);
        else ctx.rect(x, y, barWidth, barHeight);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }

    function drawBackdrop() {
      const radius = Math.max(width, height) * 0.3;
      const glow = ctx.createRadialGradient(wave.cx, wave.cy, 0, wave.cx, wave.cy, radius);
      glow.addColorStop(0, `rgba(86, 124, 255, ${0.2 + energy * 0.06})`);
      glow.addColorStop(0.38, "rgba(88, 86, 255, 0.065)");
      glow.addColorStop(1, "rgba(7, 12, 31, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }

    function drawTrail(sprite: HTMLCanvasElement, points: Point[], size: number, fade: number) {
      const lastIndex = Math.max(1, points.length - 1);
      for (let index = 0; index < points.length; index += 1) {
        const ratio = index / lastIndex;
        const point = points[index];
        const radius = size * (0.3 + ratio * 0.72);
        ctx.globalAlpha = fade * (0.04 + ratio * 0.34);
        ctx.drawImage(sprite, point.x - radius, point.y - radius, radius * 2, radius * 2);
      }
    }

    function drawParticles() {
      ctx.globalCompositeOperation = "lighter";
      for (const particle of particles) {
        const sprite = sprites[particle.source];
        const fade = Math.min(1, particle.age * 5) * Math.max(0, Math.min(1, (particle.life - particle.age) / 0.5));
        drawTrail(sprite, particle.trail, particle.size, fade);
        const headRadius = particle.size * 1.35;
        ctx.globalAlpha = fade * 0.9;
        ctx.drawImage(sprite, particle.x - headRadius, particle.y - headRadius, headRadius * 2, headRadius * 2);
        ctx.globalAlpha = fade * 0.7;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, Math.max(0.9, particle.size * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function drawStaticLights() {
      ctx.globalCompositeOperation = "lighter";
      const bend = 0.16;
      sourcePoints.forEach((origin, sourceIndex) => {
        const dx = wave.cx - origin.x;
        const dy = wave.cy - origin.y;
        const controlX = (origin.x + wave.cx) / 2 - dy * bend;
        const controlY = (origin.y + wave.cy) / 2 + dx * bend;
        const sprite = sprites[sourceIndex];
        const trail: Point[] = [];
        for (let stepIndex = 4; stepIndex >= 0; stepIndex -= 1) {
          const t = Math.max(0, 0.56 - stepIndex * 0.018);
          const mt = 1 - t;
          trail.push({
            x: mt * mt * origin.x + 2 * mt * t * controlX + t * t * wave.cx,
            y: mt * mt * origin.y + 2 * mt * t * controlY + t * t * wave.cy,
          });
        }
        const head = trail[trail.length - 1];
        drawTrail(sprite, trail, 4.8, 0.6);
        ctx.globalAlpha = 0.72;
        ctx.drawImage(sprite, head.x - 7, head.y - 7, 14, 14);
      });
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function render(phase: number, animate: boolean, staticMode: boolean) {
      ctx.clearRect(0, 0, width, height);
      drawBackdrop();
      if (staticMode) drawStaticLights();
      else drawParticles();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      drawWaveform(phase, animate);
    }

    function renderStaticFrame() {
      particles = [];
      render(0.9, false, true);
    }

    function tick(timestamp: number) {
      if (reduced || !visible) {
        frame = 0;
        return;
      }
      if (!lastTimestamp) lastTimestamp = timestamp;
      const delta = Math.min(0.033, (timestamp - lastTimestamp) / 1000);
      lastTimestamp = timestamp;
      if (width > 0 && height > 0) {
        step(delta);
        render(time, true, false);
      }
      frame = window.requestAnimationFrame(tick);
    }

    function start() {
      if (reduced) {
        renderStaticFrame();
        return;
      }
      if (!frame) {
        lastTimestamp = 0;
        frame = window.requestAnimationFrame(tick);
      }
    }

    function stop() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
    }

    function resize() {
      const rect = surface.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const nextWidth = rect.width;
      const nextHeight = rect.height;
      const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      if (
        Math.abs(nextWidth - width) < 0.5 &&
        Math.abs(nextHeight - height) < 0.5 &&
        nextDpr === dpr
      ) {
        return;
      }
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      surface.width = Math.round(width * dpr);
      surface.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      layoutWave();
      layoutSources();
      particles = [];
      energy = 0;
      time = 0;
      if (reduced) renderStaticFrame();
      else render(0, true, false);
    }

    function handleMotionChange(event: MediaQueryListEvent) {
      reduced = event.matches;
      stop();
      particles = [];
      if (reduced) renderStaticFrame();
      else start();
    }

    const resizeObserver = new ResizeObserver(resize);
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (visible) start();
        else stop();
      },
      { threshold: 0.05 },
    );

    resizeObserver.observe(canvas);
    intersectionObserver.observe(canvas);
    motionQuery.addEventListener("change", handleMotionChange);
    resize();
    start();

    return () => {
      stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      motionQuery.removeEventListener("change", handleMotionChange);
    };
  }, []);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
