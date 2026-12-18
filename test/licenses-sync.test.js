'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { LICENSES } = require('../backend/helpers/licenses');

test('frontend license list matches the backend list', () => {
  const source = fs.readFileSync(path.join(__dirname, '../frontend/src/lib/licenses.js'), 'utf8');
  const codes = [...source.matchAll(/code: '([^']+)', label: '([^']+)'/g)].map(m => ({ code: m[1], label: m[2] }));
  assert.deepEqual(codes, LICENSES);
});
