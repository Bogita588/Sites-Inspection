import { brushOf, segmentWidth, type SketchPoint, type SketchStroke } from '@/lib/sketch';

type Ctx = CanvasRenderingContext2D;

/** A small seeded random number generator, so the grain of pencil and charcoal is the same each time a stroke is drawn again. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Marker and highlighter are see-through. Drawn straight on the picture, each join in the line would show darker, so they are laid on a spare layer and put down at once. */
export function usesLiveLayer(stroke: Pick<SketchStroke, 'tool' | 'brush'>): boolean {
  if (stroke.tool !== 'brush') return false;
  const brush = brushOf(stroke.brush);
  return brush.kind === 'line' && brush.alpha < 1;
}

function line(ctx: Ctx, from: SketchPoint, to: SketchPoint, width: number, cap: CanvasLineCap) {
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  if (from === to) {
    ctx.beginPath();
    ctx.arc(to.x, to.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

/** One piece of a stroke, from a point to the next. `ctx` is the picture, or the spare layer when the brush is see-through. */
export function drawSegment(ctx: Ctx, stroke: SketchStroke, from: SketchPoint, to: SketchPoint, rng: () => number): void {
  const width = segmentWidth(stroke, stroke.pointerType, to.pressure);
  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    line(ctx, from, to, width, 'round');
    ctx.globalCompositeOperation = 'source-over';
    return;
  }
  const brush = brushOf(stroke.brush);
  ctx.strokeStyle = stroke.colour;
  ctx.fillStyle = stroke.colour;
  if (brush.kind === 'line') {
    ctx.globalAlpha = 1;
    line(ctx, from, to, width, stroke.brush === 'highlighter' ? 'square' : 'round');
    return;
  }
  // Grain: a scatter of tiny specks along the line. Pencil also keeps a thin faint core so it reads as a line.
  if (stroke.brush === 'pencil') {
    ctx.globalAlpha = 0.5;
    line(ctx, from, to, Math.max(1, width * 0.3), 'round');
  }
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const spacing = Math.max(1, width / 6);
  const steps = Math.min(200, Math.max(1, Math.ceil(distance / spacing)));
  const specks = stroke.brush === 'charcoal' ? 6 : 3;
  for (let step = 0; step < steps; step += 1) {
    const t = steps === 1 ? 1 : step / (steps - 1);
    const cx = from.x + (to.x - from.x) * t;
    const cy = from.y + (to.y - from.y) * t;
    for (let speck = 0; speck < specks; speck += 1) {
      const angle = rng() * Math.PI * 2;
      const reach = Math.sqrt(rng()) * (width / 2);
      const size = stroke.brush === 'charcoal' ? 0.8 + rng() * 2.2 : 0.6 + rng();
      ctx.globalAlpha = brush.alpha * (0.3 + rng() * 0.7);
      ctx.fillRect(cx + Math.cos(angle) * reach - size / 2, cy + Math.sin(angle) * reach - size / 2, size, size);
    }
  }
  ctx.globalAlpha = 1;
}

/** Puts a finished see-through stroke from the spare layer onto the picture, at the brush's own opacity, and clears the layer. */
export function commitLive(ink: Ctx, live: Ctx, liveCanvas: { width: number; height: number }, stroke: SketchStroke): void {
  ink.globalAlpha = brushOf(stroke.brush).alpha;
  ink.globalCompositeOperation = 'source-over';
  ink.drawImage(live.canvas, 0, 0);
  ink.globalAlpha = 1;
  live.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
}

/** Draws a whole stroke again, as after an undo. */
export function replayStroke(ink: Ctx, getLive: () => Ctx, liveCanvas: { width: number; height: number }, stroke: SketchStroke): void {
  const first = stroke.points[0];
  if (!first) return;
  const rng = makeRng(stroke.seed);
  const live = usesLiveLayer(stroke);
  const target = live ? getLive() : ink;
  drawSegment(target, stroke, first, first, rng);
  for (let index = 1; index < stroke.points.length; index += 1) drawSegment(target, stroke, stroke.points[index - 1]!, stroke.points[index]!, rng);
  if (live) commitLive(ink, target, liveCanvas, stroke);
}
