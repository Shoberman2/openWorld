/*
 * three.js reads three reports about every shader on its first use, to be able to say what is wrong with it. The page
 * stands still for each of them until the graphics process answers, and a city has a hundred shaders. So it is asked
 * first whether the shader could be made (which has to be known anyway), and only one that could not is reported on.
 */
type Asked = Pick<WebGLRenderingContext, 'getProgramInfoLog' | 'getShaderInfoLog' | 'getProgramParameter' | 'LINK_STATUS'>;
export function reportFailuresOnly(gl: Asked) {
  const ofProgram = gl.getProgramInfoLog.bind(gl), ofShader = gl.getShaderInfoLog.bind(gl);
  let failed = false;
  gl.getProgramInfoLog = (program) => ((failed = !gl.getProgramParameter(program, gl.LINK_STATUS)) ? ofProgram(program) : '');
  gl.getShaderInfoLog = (shader) => (failed ? ofShader(shader) : '');
}
