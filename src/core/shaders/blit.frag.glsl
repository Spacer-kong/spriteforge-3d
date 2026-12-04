precision highp float;

uniform sampler2D tFrame;

in vec2 vUv;
out vec4 fragColor;

void main() {
  fragColor = texture(tFrame, vUv);
}
