import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Lightweight single-pass background Depth of Field shader reading the scene's
 * existing DepthTexture (zero extra scene render pass).
 *
 * Guarantees the paper boat is ALWAYS 100% tack-sharp:
 *   - Uses view-space Z focus distance to the boat's visual center.
 *   - Anything at or closer than (focusDistance + focusRange) returns the exact
 *     unblurred pixel immediately (CoC = 0.0).
 *   - Only distant ocean, horizon, and clouds behind the boat soften gently.
 *
 * Runs in linear HDR space right AFTER RenderPass and BEFORE UnrealBloomPass
 * and OutputPass so ACES Filmic tone mapping & sRGB output are preserved.
 */
export function createDoFPass({ depthTexture, camera, resolution }) {
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: depthTexture },
      uResolution: { value: resolution.clone() },
      uCameraNear: { value: camera.near },
      uCameraFar: { value: camera.far },
      uFocusDistance: { value: 5.5 },
      uFocusRange: { value: 2.8 },
      uFocusFalloff: { value: 22.0 },
      uMaxBlurPx: { value: 3.2 },
      uStrength: { value: 0.0 },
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
      uniform sampler2D tDepth;
      uniform vec2 uResolution;
      uniform float uCameraNear;
      uniform float uCameraFar;
      uniform float uFocusDistance;
      uniform float uFocusRange;
      uniform float uFocusFalloff;
      uniform float uMaxBlurPx;
      uniform float uStrength;

      varying vec2 vUv;

      float linearizeDepth(float depthSample) {
        float z = depthSample * 2.0 - 1.0;
        return (2.0 * uCameraNear * uCameraFar) /
               (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear));
      }

      // Strictly background-only CoC: boat & foreground are ALWAYS 0.0 (sharp)
      float computeBgCoC(float dist) {
        if (dist <= uFocusDistance + uFocusRange) {
          return 0.0;
        }
        return clamp(
          smoothstep(uFocusDistance + uFocusRange, uFocusDistance + uFocusRange + uFocusFalloff, dist),
          0.0,
          1.0
        );
      }

      void main() {
        vec4 center = texture2D(tDiffuse, vUv);

        // Exact passthrough at Hero view (0.0) or when disabled
        if (uStrength <= 0.001) {
          gl_FragColor = center;
          return;
        }

        float rawDepth = texture2D(tDepth, vUv).x;
        float centerDepth = linearizeDepth(rawDepth);
        float centerCoC = computeBgCoC(centerDepth) * uStrength;

        // Hard guarantee: never blur the boat or anything inside the sharp focus band
        if (centerCoC <= 0.002) {
          gl_FragColor = center;
          return;
        }

        vec2 texel = (uMaxBlurPx * centerCoC) / max(uResolution, vec2(1.0));

        vec3 acc = center.rgb;
        float weightSum = 1.0;

        vec2 taps[12];
        taps[0]  = vec2(-0.326, -0.406);
        taps[1]  = vec2(-0.840, -0.074);
        taps[2]  = vec2(-0.696,  0.457);
        taps[3]  = vec2(-0.203,  0.621);
        taps[4]  = vec2( 0.962, -0.195);
        taps[5]  = vec2( 0.473, -0.480);
        taps[6]  = vec2( 0.519,  0.767);
        taps[7]  = vec2( 0.185, -0.893);
        taps[8]  = vec2( 0.507,  0.064);
        taps[9]  = vec2( 0.896,  0.412);
        taps[10] = vec2(-0.322, -0.933);
        taps[11] = vec2(-0.792, -0.598);

        for (int i = 0; i < 12; i++) {
          vec2 uv = clamp(vUv + taps[i] * texel, 0.001, 0.999);
          float sampleDepth = linearizeDepth(texture2D(tDepth, uv).x);
          // Only gather from pixels that are also in the background (zero foreground bleed!)
          float w = computeBgCoC(sampleDepth);
          acc += texture2D(tDiffuse, uv).rgb * w;
          weightSum += w;
        }

        gl_FragColor = vec4(acc / weightSum, center.a);
      }
    `,
  };

  const pass = new ShaderPass(shader);
  pass.renderToScreen = false;
  return pass;
}
