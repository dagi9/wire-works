/** Wire Works CAD - Core Geometry Engine */
import { Point2D, Point3D, BezierPath, BendWarning, WIRE_GAUGES, BEND_RADIUS } from './models';
import { create, all, MathJsStatic } from 'mathjs';

const math = create(all, {}) as MathJsStatic;

// Arc length integration using Gauss-Legendre quadrature
export function arcLength(points: CurvePoint[], steps: number = 100): number {
  if (points.length < 2) return 0;
  if (points.length === 2 && points[0].type === 'move') return 0;
  
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    total += segmentLength(a, b, steps);
  }
  return total;
}

function segmentLength(a: CurvePoint, b: CurvePoint, steps: number): number {
  if (a.type === 'curve' && b.type === 'curve' && a.position && b.position) {
    // Cubic Bezier arc length approximation
    const p0 = a.position;
    const p1 = a.control1!;
    const p2 = b.control2!;
    const p3 = b.position!;
    
    let sum = 0;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const nextT = (i + 1) / steps;
      const d1 = bezierDerivative(p0, p1, p2, p3, t);
      const d2 = bezierDerivative(p0, p1, p2, p3, nextT);
      const avgSpeed = math.sqrt(d1.x ** 2 + d1.y ** 2 + d2.x ** 2 + d2.y ** 2) / 2;
      sum += avgSpeed / steps;
    }
    return sum;
  }
  
  if (a.type === 'arc' && b.position) {
    const center = a.control1!; // center is stored as control1
    const start = a.position!;
    const end = b.position;
    const r = math.distance(center, start);
    const angle = sweptAngle(center, start, end);
    return Math.abs(r * angle);
  }
  
  if (a.position && b.position) {
    return math.distance(a.position, b.position);
  }
  
  return 0;
}

function bezierDerivative(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const u = 1 - t;
  const x = 3 * u * u * t * (p1.x - p0.x) + 3 * u * t * t * (p2.x - p1.x) + t * t * t * (p3.x - p2.x);
  const y = 3 * u * u * t * (p1.y - p0.y) + 3 * u * t * t * (p2.y - p1.y) + t * t * t * (p3.y - p2.x);
  return { x, y };
}

function sweptAngle(center: Point2D, start: Point2D, end: Point2D): number {
  const v1 = { x: start.x - center.x, y: start.y - center.y };
  const v2 = { x: end.x - center.x, y: end.y - center.y };
  const angle1 = Math.atan2(v1.y, v1.x);
  const angle2 = Math.atan2(v2.y, v2.x);
  let angle = angle2 - angle1;
  if (angle > Math.PI) angle -= 2 * Math.PI;
  if (angle < -Math.PI) angle += 2 * Math.PI;
  return angle;
}

export function evaluateBezier(points: CurvePoint[], t: number): Point2D {
  // De Casteljau's algorithm
  const pts = points as any[]; // Simplified
  let result = { ...pts[0] };
  for (let r = 1; r <= 3; r++) {
    for (let i = 0; i <= 3 - r; i++) {
      result = {
        x: (1 - t) * pts[i].x + t * pts[i + 1].x,
        y: (1 - t) * pts[i].y + t * pts[i + 1].y
      };
      pts[i] = result;
    }
  }
  return result;
}

export function curvature(points: CurvePoint[], t: number): number {
  // Second derivative approximation
  const eps = 0.01;
  const p1 = evaluateBezier(points, Math.max(0, t - eps));
  const p2 = evaluateBezier(points, t);
  const p3 = evaluateBezier(points, Math.min(1, t + eps));
  
  const dx1 = p2.x - p1.x;
  const dy1 = p2.y - p1.y;
  const dx2 = p3.x - p2.x;
  const dy2 = p3.y - p2.y;
  
  const speed1 = math.sqrt(dx1 * dx1 + dy1 * dy1);
  const speed2 = math.sqrt(dx2 * dx2 + dy2 * dy2);
  
  if (speed1 < 0.001 || speed2 < 0.001) return 0;
  
  // Curvature = |x'y'' - y'x''| / (x'^2 + y'^2)^(3/2)
  const d2x = (dx2 - dx1) / (2 * eps);
  const d2y = (dy2 - dy1) / (2 * eps);
  
  const numerator = Math.abs(dx1 * d2y - dy1 * d2x);
  const denominator = Math.pow(dx1 * dx1 + dy1 * dy1, 1.5);
  
  if (denominator < 0.0001) return 0;
  
  const k = numerator / denominator;
  return k;
}

export function analyzeBends(path: BezierPath, wireDiameterMm: number): BendWarning[] {
  const warnings: BendWarning[] = [];
  
  for (let i = 0; i < path.points.length - 1; i++) {
    const point = path.points[i];
    if (point.type !== 'curve') continue;
    
    const t = 0.5; // Sample at midpoint
    const k = curvature(path.points.slice(i, Math.min(i + 4, path.points.length)), t);
    
    if (k > 0) {
      const radiusMm = 1 / k;
      const minRadius = BEND_RADIUS['half-hard'] * wireDiameterMm; // Use half-hard as default
      const severity = radiusMm < minRadius ? 'error' : radiusMm < minRadius * 1.5 ? 'warning' : 'ok';
      
      warnings.push({
        pointIndex: i,
        radiusMm,
        minRadiusMm: minRadius,
        severity,
        reason: severity === 'ok' ? '' : 
                severity === 'warning' ? 'Approaching minimum bend radius' : 
                                         'Bend radius too tight - will work-harden and crack'
      });
    }
  }
  
  return warnings;
}

export function tubeSweep(path: BezierPath, radius: number, segmentsPerCircle = 32): {
  positions: Point3D[];
  indices: number[];
  normals: Point3D[];
} {
  const positions: Point3D[] = [];
  const indices: number[] = [];
  const normals: Point3D[] = [];
  
  const length = arcLength(path.points);
  const resolution = Math.max(16, Math.ceil(length / 5));
  
  for (let i = 0; i <= resolution; i++) {
    const t = i / resolution;
    const pt2d = evaluateBezier(path.points, t);
    const tangent = computeTangent(path.points, t);
    
    // Get normal
    const normal = { x: -tangent.y, y: tangent.x };
    
    // Sample each circle around the wire
    for (let j = 0; j < segmentsPerCircle; j++) {
      const angle = (j / segmentsPerCircle) * 2 * Math.PI;
      const x = pt2d.x + radius * (Math.cos(angle) * normal.x + Math.sin(angle) * tangent.x);
      const y = pt2d.y + radius * (Math.cos(angle) * normal.y + Math.sin(angle) * tangent.y);
      const z = radius * Math.sin(angle);
      
      positions.push({ x, y, z });
      normals.push(normal);
    }
  }
  
  // Build indices (simplified quad strip)
  for (let i = 0; i < resolution; i++) {
    for (let j = 0; j < segmentsPerCircle - 1; j++) {
      const current = i * segmentsPerCircle + j;
      const next = current + segmentsPerCircle;
      indices.push(current, current + 1, next);
      indices.push(next, next + 1, current + 1);
    }
    // Close the circle
    const current = i * segmentsPerCircle + segmentsPerCircle - 1;
    const next = current + segmentsPerCircle;
    indices.push(current, (i + 1) * segmentsPerCircle, next);
  }
  
  return { positions, indices, normals };
}

function computeTangent(points: CurvePoint[], t: number): Point2D {
  const eps = 0.001;
  const p1 = evaluateBezier(points, Math.max(0, t - eps));
  const p2 = evaluateBezier(points, Math.min(1, t + eps));
  return { x: p2.x - p1.x, y: p2.y - p1.y };
}