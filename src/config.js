// src/config.js
// Loads .reviewbuddyrc (JSON) if present and exposes merged configuration
import fs from 'fs';
import path from 'path';

const DEFAULT_CONFIG = {
  ignore: [], // glob-like patterns, simple suffix/prefix includes supported here
  scoring: {
    // penalty per type
    security: 25,
    bug: 15,
    performance: 10,
    style: 5,
    secret: 40,
    maintainability: 5,
    other: 5
  },
  severityWeights: {
    critical: 1.0,
    high: 0.8,
    medium: 0.5,
    low: 0.3
  },
  output: {
    format: 'box', // box|json|markdown|html
    outFile: ''
  },
  history: {
    enabled: true,
    file: '.code-review-buddy/history.json'
  }
};

export function getConfig(cwd = process.cwd()) {
  const rcPath = path.join(cwd, '.reviewbuddyrc');
  let user = {};
  try {
    if (fs.existsSync(rcPath)) {
      const raw = fs.readFileSync(rcPath, 'utf-8');
      user = JSON.parse(raw);
    }
  } catch (err) {
    console.error('⚠️ Failed to read .reviewbuddyrc:', err.message);
  }
  return deepMerge(DEFAULT_CONFIG, user || {});
}

function deepMerge(a, b) {
  const res = { ...a };
  Object.keys(b).forEach(k => {
    if (isObject(a[k]) && isObject(b[k])) res[k] = deepMerge(a[k], b[k]);
    else res[k] = b[k];
  });
  return res;
}

function isObject(x) {
  return x && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Simple matcher for ignore patterns. Supports:
 * - suffix match: "*.test.js" -> endsWith('.test.js')
 * - prefix match: "src/*" -> startsWith('src/')
 * - contains: any path containing '/secrets/' -> includes('/secrets/')
 */
export function isIgnored(file, patterns = []) {
  return patterns.some(p => {
    if (!p) return false;
    // **/name/** -> contains '/name/'
    if (p.startsWith('**/') && p.endsWith('/**')) {
      const mid = p.slice(3, -3);
      return file.includes(`/${mid}/`);
    }
    if (p.endsWith('/**')) return file.startsWith(p.slice(0, -3));
    if (p.startsWith('**/')) return file.includes(p.slice(3));
    if (p.startsWith('*.')) return file.endsWith(p.slice(1));
    if (p.endsWith('/*')) return file.startsWith(p.slice(0, -2));
    return file.includes(p);
  });
}
