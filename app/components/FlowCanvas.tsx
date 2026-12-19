"use client";

import { useEffect, useRef } from "react";
import { useAppearance } from "./Appearance";
import { SOURCES, nodePercentPosition } from "./sourceVisuals";

// Sample a cubic with horizontal tangents at both ends. The moving highlights
// and the underlying strokes always follow exactly the same route.
function route(x: number, y: number, endX: number, endY: number) {
  const dx = endX - x;
  const dy = endY - y;
  const path = new Path2D();
  path.moveTo(x, y);
  path.bezierCurveTo(x + dx * .54, y, endX - dx * .46, endY, endX, endY);
  function at(t: number) {
    const s = 1 - t;
    return {
      x: x + dx * (3 * s * t * .54 + t ** 3),
      y: y + dy * t * t * (3 - 2 * t),
    };
  }
  return { path, at };
}

export default function FlowCanvas({ className }: { className: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [theme] = useAppearance();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dark = theme === "dark";
    const colors = dark
      ? ["#67f5ff", "#6bbaff", "#a794ff", "#f2aaff"]
      : ["#0099cd", "#356cf7", "#7451e7", "#bf4ccc"];
    let visible = true;
    let frame = 0;
    let elapsed = 0;
    let last = 0;
    let draw: (time: number) => void;

    const layout = () => {
      const { width, height } = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const compact = width < 500;
      const cx = width / 2;
      const cy = height * (compact ? .47 : .5);
      const span = width * (compact ? .48 : .37);
      const amplitude = Math.min(height * .39, span * .38);
      const bars = Math.round(span / (compact ? 7 : 9));
      const step = span / bars;
      const gradient = ctx.createLinearGradient(cx - span / 2, cy, cx + span / 2, cy);
      colors.forEach((color, i) => gradient.addColorStop(i / 3, color));
      const paths = SOURCES.map((source, index) => {
        const position = nodePercentPosition(index, compact);
        const x = width * position.x / 100;
        const underLabel = width < 944 && index % 5 === 0;
        const y = height * position.y / 100 + (underLabel ? 41 : 0);
        const distance = Math.abs(index % 5 - 2);
        const endX = cx + Math.sign(x - cx) * span * (.51 - distance * .16);
        const stroke = ctx.createLinearGradient(x, y, endX, cy);
        stroke.addColorStop(0, source.color);
        stroke.addColorStop(1, x < cx ? colors[0] : colors[3]);
        return { ...route(x, y, endX, cy), stroke };
      });

      draw = (time) => {
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = gradient;
        for (const [x, y, size] of [[-.36, -.56, 5], [-.24, .64, 3], [.19, -.7, 3], [.39, .5, 5]]) {
          ctx.save();
          ctx.translate(cx + x * span, cy + y * amplitude);
          const radius = (compact ? .75 : 1) * (size + Math.sin(x * 42 + time * 1.5));
          ctx.beginPath();
          ctx.moveTo(0, -radius);
          for (let i = 0; i < 4; i++) {
            ctx.quadraticCurveTo(0, 0, radius, 0);
            ctx.rotate(Math.PI / 2);
          }
          ctx.fill();
          ctx.restore();
        }
        paths.forEach(({ path, at, stroke }, index) => {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.15;
          ctx.globalAlpha = dark ? .36 : .49;
          ctx.stroke(path);
          const t = (.25 + time / (3.5 + index % 3 * .5) + index * .38197) % 1;
          const alpha = Math.min(1, t * 6, (1 - t) * 6);
          ctx.fillStyle = stroke;
          for (let i = 9; i >= 0; i--) {
            const { x, y } = at(Math.max(0, t - i * .009));
            ctx.globalAlpha = alpha * (1 - i / 10) ** 2;
            ctx.beginPath();
            ctx.arc(x, y, i ? 1.5 : 2.6, 0, 2 * Math.PI);
            ctx.fill();
          }
          const head = at(t);
          ctx.globalAlpha = alpha * .17;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 6, 0, 2 * Math.PI);
          ctx.fill();
        });

        // A few fine echoes behind the bars keep the shape legible even at rest.
        ctx.strokeStyle = gradient;
        ctx.globalAlpha = dark ? .18 : .2;
        ctx.lineWidth = .8;
        for (let line = -3; line <= 3; line++) {
          ctx.beginPath();
          for (let i = 0; i <= 100; i++) {
            const u = i / 100;
            const envelope = Math.sin(u * Math.PI) ** 2;
            const y = Math.sin(4 * Math.PI * u + line * .38 + time * .75);
            ctx.lineTo(cx + (u - .5) * span * 1.33, cy + y * envelope * amplitude * .51);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = gradient;
        ctx.beginPath();
        for (let i = 0; i < bars; i++) {
          const u = (i + .5) / bars;
          const envelope = Math.sin(Math.PI * u) ** .85;
          const voice = .64 + .21 * Math.sin(i * .58 - time * 2.3) + .17 * Math.sin(i * 1.87 + time * 1.3);
          const h = Math.max(step * .62, amplitude * envelope * voice);
          const x = cx + (u - .5) * span;
          ctx.roundRect(x - step * .31, cy - h / 2, step * .62, h, step * .31);
        }
        ctx.shadowColor = dark ? "#739cffac" : "#8274ff55";
        ctx.shadowBlur = 12 * ratio;
        ctx.fill();
        ctx.shadowBlur = 0;
      };
      draw(elapsed);
    };

    function tick(now: number) {
      if (last) elapsed += Math.min(.05, (now - last) / 1000);
      last = now;
      draw(elapsed);
      frame = requestAnimationFrame(tick);
    }
    function updateMotion() {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && !reduced.matches) frame = requestAnimationFrame(tick);
    }
    const size = new ResizeObserver(layout);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateMotion();
    });
    layout();
    size.observe(canvas);
    visibility.observe(canvas);
    reduced.addEventListener("change", updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      visibility.disconnect();
      reduced.removeEventListener("change", updateMotion);
    };
  }, [theme]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
