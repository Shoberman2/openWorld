// A shader that works costs one question; one that does not is still reported in full.
import assert from 'node:assert/strict';
import test from 'node:test';
import { reportFailuresOnly } from './shaderReports.ts';

test('only a shader that could not be made is reported on', () => {
  let asked: string[] = [];
  const gl = {
    LINK_STATUS: 1, linked: true as boolean | null,
    getProgramParameter() { asked.push('linked?'); return this.linked; },
    getProgramInfoLog() { asked.push('program'); return `log of the program, ${this.linked}`; },
    getShaderInfoLog(s: string) { asked.push(s); return `log of ${s}`; },
  };
  reportFailuresOnly(gl as never);
  const reports = () => { asked = []; return [gl.getProgramInfoLog(), gl.getShaderInfoLog('vertex'), gl.getShaderInfoLog('fragment')]; };
  assert.deepEqual(reports(), ['', '', '']);
  assert.deepEqual(asked, ['linked?']);
  gl.linked = false;
  assert.deepEqual(reports(), ['log of the program, false', 'log of vertex', 'log of fragment']);
  gl.linked = true;
  assert.deepEqual(reports(), ['', '', ''], 'and the next one that works is quiet again');
});
