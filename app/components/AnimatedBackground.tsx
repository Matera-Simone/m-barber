'use client';

import { useEffect, useRef } from 'react';

// Piccoli cerchi ambra/moss (stessa palette di accento di rust/moss in
// tailwind.config.ts, non colori nuovi) che fluttuano lentamente e
// "wrappano" ai bordi (escono da un lato, rientrano dall'opposto) invece
// di rimbalzare — un movimento continuo, mai a scatti.
const PARTICLE_COLORS = ['rgba(184, 114, 46, 0.55)', 'rgba(46, 111, 100, 0.55)'];
const PARTICLE_COUNT = 48;
const MIN_RADIUS = 1;
const MAX_RADIUS = 3;
const MAX_SPEED = 0.12;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
}

function createParticles(width: number, height: number): Particle[] {
  return Array.from({ length: PARTICLE_COUNT }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * MAX_SPEED * 2,
    vy: (Math.random() - 0.5) * MAX_SPEED * 2,
    radius: MIN_RADIUS + Math.random() * (MAX_RADIUS - MIN_RADIUS),
    color: PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)],
  }));
}

/**
 * Sfondo decorativo, mai interattivo (pointer-events-none, dietro a
 * tutto il resto con un z-index negativo): montato una sola volta nel
 * layout root, cosi' e' presente su ogni pagina dell'app senza che
 * ciascuna debba occuparsene. Rispetta prefers-reduced-motion disegnando
 * le particelle una sola volta, ferme, invece di animarle — mai un ciclo
 * di animazione per chi ha chiesto al sistema di ridurre il movimento.
 */
export default function AnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let particles = createParticles(width, height);
    let animationFrame: number | null = null;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas!.width = width * dpr;
      canvas!.height = height * dpr;
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      ctx!.clearRect(0, 0, width, height);
      for (const particle of particles) {
        ctx!.beginPath();
        ctx!.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        ctx!.fillStyle = particle.color;
        ctx!.fill();
      }
    }

    function step() {
      for (const particle of particles) {
        particle.x += particle.vx;
        particle.y += particle.vy;

        if (particle.x < -particle.radius) particle.x = width + particle.radius;
        if (particle.x > width + particle.radius) particle.x = -particle.radius;
        if (particle.y < -particle.radius) particle.y = height + particle.radius;
        if (particle.y > height + particle.radius) particle.y = -particle.radius;
      }
      draw();
      animationFrame = requestAnimationFrame(step);
    }

    resize();

    if (prefersReducedMotion) {
      // Un solo frame statico, nessun requestAnimationFrame: le
      // particelle restano visibili come texture, ma immobili.
      draw();
    } else {
      animationFrame = requestAnimationFrame(step);
    }

    function handleResize() {
      resize();
      particles = createParticles(width, height);
      if (prefersReducedMotion) draw();
    }
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10"
    />
  );
}
