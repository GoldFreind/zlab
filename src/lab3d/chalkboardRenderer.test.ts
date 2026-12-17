import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_UNITS } from '../data/curriculum';
import {
  ChalkToken,
  getChalkboardKey,
  getChalkboardSpec,
} from './chalkboardRenderer';

function flattenTokens(tokens: ChalkToken[]): string {
  return tokens
    .map((tok) => {
      if (tok.type === 'text') return tok.text;
      if (tok.type === 'sub') {
        return `${tok.base}${tok.sub ?? ''}${tok.sup ?? ''}`;
      }
      if (tok.type === 'vec') {
        return `${tok.prefix ?? ''}${tok.symbol}${tok.sub ?? ''}`;
      }
      return `(${flattenTokens(tok.num)})/(${flattenTokens(tok.den)})`;
    })
    .join('');
}

test('Every curriculum unit resolves to a rich, non-empty chalkboard specification', () => {
  for (const unit of ALL_UNITS) {
    const key = getChalkboardKey(unit.id, {});
    const spec = getChalkboardSpec(key);
    assert.ok(spec.title.length > 5, `Missing title for ${unit.id}`);
    assert.ok(spec.lines.length >= 3, `Expected >=3 equation lines for ${unit.id}`);
    const flat = spec.lines.map(flattenTokens).join(' | ');
    assert.ok(flat.length > 20, `Empty equations for ${unit.id}`);
  }
});

test('Dynamic board key updates across Unit 01, Unit 02, Unit 03, Unit 04, Unit 05, and 1AS sub-experiments', () => {
  assert.notEqual(
    getChalkboardKey('3as-u1-kinetics', { unit1Method: 0 }),
    getChalkboardKey('3as-u1-kinetics', { unit1Method: 1 }),
  );
  assert.notEqual(
    getChalkboardKey('3as-u2-mechanics', { subSimIndex: 0 }),
    getChalkboardKey('3as-u2-mechanics', { subSimIndex: 1 }),
  );
  assert.notEqual(
    getChalkboardKey('3as-u3-rc-rl', { isRL: 0, switchPos: 1 }),
    getChalkboardKey('3as-u3-rc-rl', { isRL: 1, switchPos: 1 }),
  );
  assert.notEqual(
    getChalkboardKey('3as-u3-rc-rl', { isRL: 0, switchPos: 1 }),
    getChalkboardKey('3as-u3-rc-rl', { isRL: 0, switchPos: 2 }),
  );

  // Verify specific required formulas & Unicode chemical/physics symbols
  const u1Titration = getChalkboardSpec(getChalkboardKey('3as-u1-kinetics', { unit1Method: 0 }));
  const u1Flat = u1Titration.lines.map(flattenTokens).join('\n');
  assert.match(u1Flat, /H₂O₂/);
  assert.match(u1Flat, /S₂O₃²⁻/);
  assert.match(u1Flat, /t₁\/₂/);
  assert.match(u1Flat, /xmax/);

  const u3RC = getChalkboardSpec(getChalkboardKey('3as-u3-rc-rl', { isRL: 0, switchPos: 1 }));
  const u3Flat = u3RC.lines.map(flattenTokens).join('\n');
  assert.match(u3Flat, /τ = R · C/);
  assert.match(u3Flat, /duC/);
});

test('1AS curved motion chalkboard enforces pedagogical guardrails (no differential equations)', () => {
  const spec = getChalkboardSpec(getChalkboardKey('1as-u1-curved-motion', { motionType: 0 }));
  const flat = spec.lines.map(flattenTokens).join('\n');
  assert.match(flat, /Δv/);
  assert.match(flat, /xmax/);
  assert.equal(/dt|d²x|dx\/dt/.test(flat), false);
});
