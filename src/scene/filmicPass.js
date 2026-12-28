import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Whisper-light filmic color grade + delicate optical edge vignette.
 *   - Warm sunlit cream highlights / serene cool slate-blue shadows
 *   - Ultra-subtle vignette (0.14) preserving a luminous, open cerulean sky
 */
export function createFilmicPass() {
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      uVignette: { value: 0.14 },
      uWarmth: { value: 0.032 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uWarmth;
      varying vec2 vUv;

      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        vec3 col = texel.rgb;

        // Soft filmic split-tone: whisper-warm highlights, gentle cool shadow depth
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 shadowTint = vec3(-0.014, 0.004, 0.024) * (1.0 - smoothstep(0.0, 0.48, luma));
        vec3 hiTint = vec3(uWarmth, uWarmth * 0.48, -uWarmth * 0.36) * smoothstep(0.45, 1.0, luma);
        col = clamp(col + shadowTint + hiTint, 0.0, 1.0);

        // Very gentle optical contrast S-curve
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.10);

        // Delicate radial vignette keeping the upper sky bright and airy
        vec2 p = vUv - vec2(0.5, 0.46);
        p.x *= 1.15;
        float vig = smoothstep(0.58, 1.24, length(p));
        col *= 1.0 - vig * uVignette;

        gl_FragColor = vec4(col, texel.a);
      }
    `,
  };

  return new ShaderPass(shader);
}
