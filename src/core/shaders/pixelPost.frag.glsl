precision highp float;
precision highp int;

uniform sampler2D tColor;
uniform sampler2D tNormal;
uniform vec2 uResolution;
uniform float uAlphaThreshold;
uniform bool uOutlineEnabled;
uniform vec3 uOutlineColor;
uniform int uOutlineThickness;
uniform float uInnerEdgeStrength;
uniform float uDitherStrength;
uniform float uColorSteps;
uniform int uPaletteSize;
uniform vec3 uPalette[64];
uniform int uOutputMode; // 0 = final, 1 = raw, 2 = outline, 3 = normal

in vec2 vUv;
out vec4 fragColor;

const int RAW = 1;
const int OUTLINE = 2;
const int NORMAL = 3;
const vec3 RGB_WEIGHTS = vec3(0.299, 0.587, 0.114);
const int BAYER[16] = int[16](
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5
);

bool isSolid(vec2 uv) {
  return texture(tColor, uv).a >= uAlphaThreshold;
}

bool hasSolidNeighbor(vec2 uv, vec2 texel) {
  for (int distance = 1; distance <= 2; ++distance) {
    if (distance > uOutlineThickness) break;
    vec2 offset = texel * float(distance);
    if (isSolid(uv + vec2(offset.x, 0.0)) || isSolid(uv - vec2(offset.x, 0.0))
        || isSolid(uv + vec2(0.0, offset.y)) || isSolid(uv - vec2(0.0, offset.y))) {
      return true;
    }
  }
  return false;
}

bool isCrease(vec3 normal, vec2 neighbor, float threshold) {
  if (!isSolid(neighbor)) return false;
  vec3 adjacent = normalize(texture(tNormal, neighbor).rgb * 2.0 - 1.0);
  return 1.0 - dot(normal, adjacent) > threshold;
}

vec3 linearToSrgb(vec3 value) {
  return mix(1.055 * pow(value, vec3(1.0 / 2.4)) - 0.055, 12.92 * value,
    lessThanEqual(value, vec3(0.0031308)));
}

vec3 quantize(vec3 color) {
  if (uPaletteSize == 0) {
    return floor(color * uColorSteps + 0.5) / uColorSteps;
  }

  vec3 nearest = uPalette[0];
  float minDistance = 2.0;
  for (int i = 0; i < 64; ++i) {
    if (i >= uPaletteSize) break;
    vec3 delta = color - uPalette[i];
    float distance = dot(delta * delta, RGB_WEIGHTS);
    if (distance < minDistance) {
      nearest = uPalette[i];
      minDistance = distance;
    }
  }
  return nearest;
}

void main() {
  vec2 texel = 1.0 / uResolution;
  vec2 pixel = floor(vUv * uResolution);
  vec2 uv = (pixel + 0.5) * texel;
  vec4 center = texture(tColor, uv);

  // The scene target contains linear, composited RGB. Undo alpha before sRGB conversion.
  if (uOutputMode == RAW) {
    vec3 raw = linearToSrgb(clamp(center.rgb / max(center.a, 0.001), 0.0, 1.0));
    fragColor = vec4(raw * center.a, center.a);
    return;
  }

  if (center.a < uAlphaThreshold) {
    if (uOutputMode != NORMAL && uOutlineEnabled && hasSolidNeighbor(uv, texel)) {
      fragColor = uOutputMode == OUTLINE ? vec4(1.0) : vec4(uOutlineColor, 1.0);
      return;
    }
    discard;
  }

  if (uOutputMode == NORMAL) {
    fragColor = vec4(texture(tNormal, uv).rgb, 1.0);
    return;
  }

  bool crease = false;
  if (uInnerEdgeStrength > 0.0) {
    vec3 normal = normalize(texture(tNormal, uv).rgb * 2.0 - 1.0);
    float threshold = mix(1.0, 0.05, uInnerEdgeStrength);
    crease = isCrease(normal, uv + vec2(texel.x, 0.0), threshold)
      || isCrease(normal, uv + vec2(0.0, texel.y), threshold);
  }

  if (uOutputMode == OUTLINE) {
    if (!crease) discard;
    fragColor = vec4(1.0);
    return;
  }

  vec3 color = linearToSrgb(clamp(center.rgb / center.a, 0.0, 1.0));
  if (crease) color *= 0.6;

  ivec2 cell = ivec2(pixel) % 4;
  float bayer = float(BAYER[cell.y * 4 + cell.x]) / 15.0 - 0.5;
  color = clamp(color + bayer * uDitherStrength / max(uColorSteps, 4.0), 0.0, 1.0);
  fragColor = vec4(quantize(color), 1.0);
}
