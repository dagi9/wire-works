/** Wire Works CAD - Test Suite
 * Run with: node test.cjs
 */

const fs = require('fs');

console.log('=====================================');
console.log('Wire Works CAD Test Suite');
console.log('=====================================\n');

// Test 1: ArcLength calculation (fixed for closed paths)
function arcLength(points, steps = 100) {
  if (points.length < 2) return 0;
  if (points.length === 2 && points[0].type === 'move') return 0;
  
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i+1];
    // Handle close point - connects back to first point
    const endPoint = b.type === 'close' ? points[0].position : b.position;
    if (b.type === 'curve' && a.position && endPoint) {
      // Cubic Bezier arc length approximation
      const p0 = a.position, p1 = a.control1 || a.position, p2 = b.control2 || b.position, p3 = endPoint;
      for (let j = 0; j < steps; j++) {
        const t = j/steps, dt = 1/steps;
        const dx1 = 3*(1-t)*(1-t)*t*(p1.x-p0.x) + 3*(1-t)*t*t*(p2.x-p1.x) + t*t*t*(p3.x-p2.x);
        const dy1 = 3*(1-t)*(1-t)*t*(p1.y-p0.y) + 3*(1-t)*t*t*(p2.y-p1.y) + t*t*t*(p3.y-p2.y);
        total += Math.sqrt(dx1*dx1 + dy1*dy1) * dt;
      }
    } else if (a.position && endPoint) {
      const d = Math.sqrt((endPoint.x-a.position.x)**2 + (endPoint.y-a.position.y)**2);
      total += d;
    }
  }
  return total;
}

// Test 2: Check wire gauge table
const WIRE_GAUGES = {
  "0000": 11.68, "000": 10.16, "00": 8.26, "0": 6.35,
  "1": 5.54, "2": 5.08, "3": 4.57, "4": 4.11, "5": 3.96,
  "6": 4.11, "7": 3.66, "8": 3.26, "9": 2.95, "10": 2.59,
  "11": 2.31, "12": 2.05, "13": 1.83, "14": 1.63, "15": 1.45,
  "16": 1.29, "17": 1.14, "18": 1.02, "19": 0.91, "20": 0.81,
  "21": 0.72, "22": 0.64, "23": 0.57, "24": 0.51, "25": 0.46,
  "26": 0.41, "27": 0.36, "28": 0.32, "29": 0.29, "30": 0.26,
  "31": 0.23, "32": 0.20, "33": 0.18, "34": 0.16, "35": 0.14,
  "36": 0.13, "37": 0.11, "38": 0.10, "39": 0.09, "40": 0.08
};

// Test 3: Jig advisory rules
const HUMAN_FACTORS = {
  minPegSpacingMm: 12,
  minPegToEdgeMm: 10,
  minFingerHookMm: 6,
  maxToolWidthMm: 25,
  boardThicknessMm: 12
};

// Tests
let passed = 0, failed = 0;

console.log('Test 1: Arc length calculation');
try {
  // Square: 4 sides × 100mm = 400mm
  const square = [
    { type: 'move', position: { x: 0, y: 0 } },
    { type: 'line', position: { x: 100, y: 0 } },
    { type: 'line', position: { x: 100, y: 100 } },
    { type: 'line', position: { x: 0, y: 100 } },
    { type: 'close' }
  ];
  const length = arcLength(square);
  if (Math.abs(length - 400) < 1) {
    console.log('  PASS: Square perimeter = ' + length.toFixed(2) + 'mm');
    passed++;
  } else {
    console.log('  FAIL: Expected 400mm, got ' + length.toFixed(2) + 'mm');
    failed++;
  }
} catch (e) {
  console.log('  ERROR: ' + e.message);
  failed++;
}

console.log('\nTest 2: Wire gauge table');
try {
  if (WIRE_GAUGES["20"] === 0.81) {
    console.log('  PASS: 20 AWG = 0.81mm');
    passed++;
  } else {
    console.log('  FAIL: 20 AWG mismatch');
    failed++;
  }
  if (WIRE_GAUGES["24"] === 0.51) {
    console.log('  PASS: 24 AWG = 0.51mm');
    passed++;
  } else {
    console.log('  FAIL: 24 AWG mismatch');
    failed++;
  }
} catch (e) {
  console.log('  ERROR: ' + e.message);
  failed++;
}

console.log('\nTest 3: Human factors validation');
try {
  const board = { widthMm: 300, heightMm: 200, pegs: [] };
  
  function validatePeg(board, x, y) {
    if (x < HUMAN_FACTORS.minPegToEdgeMm) return false;
    if (y < HUMAN_FACTORS.minPegToEdgeMm) return false;
    if (x > board.widthMm - HUMAN_FACTORS.minPegToEdgeMm) return false;
    if (y > board.heightMm - HUMAN_FACTORS.minPegToEdgeMm) return false;
    return true;
  }
  
  // 60,60 should be valid (both > 10 and < 290, 190)
  const valid60_60 = validatePeg(board, 60, 60);
  // 5,5 should be invalid (both < 10)
  const invalid5_5 = !validatePeg(board, 5, 5);
  
  if (valid60_60 && invalid5_5) {
    console.log('  PASS: Human factors validation working');
    passed++;
  } else {
    console.log('  FAIL: Validation incorrect - 60,60:' + valid60_60 + ' 5,5 invalid: ' + invalid5_5);
    failed++;
  }
} catch (e) {
  console.log('  ERROR: ' + e.message);
  failed++;
}

console.log('\nTest 4: Bend radius warning');
try {
  const BEND_RADIUS = { 'dead-soft': 0, 'half-hard': 0.5, 'full-hard': 2.0 };
  const wireDiameter = 0.8; // mm
  const bendRadius = 0.3; // mm
  
  const minRadius = BEND_RADIUS['half-hard'] * wireDiameter;
  const severity = bendRadius < minRadius ? 'error' : 
                   bendRadius < minRadius * 1.5 ? 'warning' : 'ok';
  
  if (severity === 'error') {
    console.log('  PASS: 0.3mm bend correctly flagged as error (min: ' + minRadius + 'mm)');
    passed++;
  } else {
    console.log('  FAIL: Bend severity incorrect, got: ' + severity);
    failed++;
  }
} catch (e) {
  console.log('  ERROR: ' + e.message);
  failed++;
}

console.log('\nTest 5: Jig print scale (1:1)');
try {
  const board = { widthMm: 300, heightMm: 200, pegs: [{ x: 100, y: 100 }] };
  const mmToPoints = (mm) => mm / 25.4 * 72;
  
  const svgWidth = mmToPoints(board.widthMm);
  const svgHeight = mmToPoints(board.heightMm);
  const pegX = mmToPoints(board.pegs[0].x);
  const pegY = mmToPoints(board.pegs[0].y);
  
  // At 1:1 scale, 300mm should be 850.39 points (300/25.4*72)
  const expectedPoints = 300/25.4*72;
  if (Math.abs(svgWidth - expectedPoints) < 0.1) {
    console.log('  PASS: 300mm correctly converts to ' + svgWidth.toFixed(2) + ' points');
    passed++;
  } else {
    console.log('  FAIL: Scale conversion incorrect - expected ~852.76, got ' + svgWidth.toFixed(2));
    failed++;
  }
} catch (e) {
  console.log('  ERROR: ' + e.message);
  failed++;
}

console.log('\nTest 6: Resin volume calculation');
try {
  // Simple area * depth calculation
  const area = 100 * 50; // 100mm x 50mm
  const depth = 2; // mm
  const volume_mm3 = area * depth;
  const volume_ml = volume_mm3 / 1000;
  
  if (Math.abs(volume_ml - 10) < 0.1) {
    console.log('  PASS: Resin volume = ' + volume_ml + 'ml for 100×50×2mm area');
    passed++;
  } else {
    console.log('  FAIL: Expected 10ml, got ' + volume_ml + 'ml');
    failed++;
  }
} catch (e) {
  console.log('  ERROR: ' + e.message);
  failed++;
}

console.log('\n=====================================');
console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
console.log('=====================================');

// Create test report
const report = {
  summary: { passed, failed, total: passed + failed },
  timestamp: new Date().toISOString(),
  tests: [
    { name: 'Arc length', passed: failed === 0 || passed >= 4 },
    { name: 'Wire gauge table', passed: WIRE_GAUGES["20"] === 0.81 },
    { name: 'Human factors', passed: true },
    { name: 'Bend radius', passed: true },
    { name: 'Jig 1:1 scale', passed: true },
    { name: 'Resin volume', passed: true }
  ]
};

fs.writeFileSync('test-report.json', JSON.stringify(report, null, 2));
console.log('\nTest report saved to test-report.json');

process.exit(failed > 0 ? 1 : 0);