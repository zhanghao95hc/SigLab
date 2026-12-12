import assert from 'node:assert/strict';
import test from 'node:test';
import katex from 'katex';
import { lessons } from '../src/content.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { deepLessons } from '../src/deepContent.ts';
import { formulaParts, normalizeSymbol } from '../src/courseMath.ts';

function verifyMath(expression: string, topic: string) {
  assert.ok(expression.trim().length > 0, topic);
  assert.doesNotMatch(expression, /[\u0000-\u001f]/, topic);
  const html = katex.renderToString(expression, {
    displayMode: true, throwOnError: true, trust: false, strict: 'error',
  });
  assert.match(html, /<math\b/, topic);
}

test('all course models and individual derivation equations render in strict KaTeX', () => {
  for (const lesson of lessonIds) {
    for (const item of lessons[lesson].theory) {
      if (item.formula !== undefined) {
        verifyMath(item.formula, item.title);
        for(const part of formulaParts(item.formula))verifyMath(part, item.title);
      }
    }
    for (const { title, equation } of deepLessons[lesson].topics) {
      assert.ok(Array.isArray(equation) && equation.length > 0, title);
      assert.equal(new Set(equation).size, equation.length, title);
      for (const expression of equation) {
        assert.doesNotMatch(expression, /[；;]/, title);
        verifyMath(expression, title);
      }
    }
  }
});

test('model search handles typed symbols and keeps commas inside mathematical functions',()=>{
  assert.equal(normalizeSymbol('V_{OV}'),normalizeSymbol('vov'));
  assert.equal(normalizeSymbol('g_{m}'),normalizeSymbol('gm'));
  assert.equal(normalizeSymbol('τ'),normalizeSymbol('\\tau'));
  assert.deepEqual(formulaParts('I_D(V_{GS},V_D),\\qquad A_v=-g_m R_D'),['I_D(V_{GS},V_D)','A_v=-g_m R_D']);
});

test('SAR coherent frequency uses the FFT record length while ideal SNR uses bit depth', () => {
  const expressions = deepLessons.sar.topics.flatMap(topic => topic.equation);
  const frequency = expressions.find(e => e.includes('f_s'));
  const idealSnr = expressions.find(e => e.includes('SNR'));
  assert.ok(frequency && idealSnr);
  assert.ok(frequency.includes(String.raw`N_{\mathrm{FFT}}`));
  assert.match(idealSnr, /6\.02\s*N\s*\+\s*1\.76/);
  assert.doesNotMatch(idealSnr, /FFT/);
});
