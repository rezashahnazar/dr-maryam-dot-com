/* Whether pictures that move are drawn by a graphics chip here, or by hand. Browsers without one still offer WebGL and do it
   in software, sometimes without saying so, but the name of the "chip" tells. Asked once for the whole visit. */
let answer;
export function byHand(gl) {
  if (answer !== undefined) return answer;
  const own = gl ?? document.createElement('canvas').getContext('webgl', { powerPreference: 'low-power' });
  if (!own) return (answer = true);
  const info = own.getExtension('WEBGL_debug_renderer_info');
  answer = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(own.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : own.RENDERER)));
  if (!gl) own.getExtension('WEBGL_lose_context')?.loseContext();
  return answer;
}
