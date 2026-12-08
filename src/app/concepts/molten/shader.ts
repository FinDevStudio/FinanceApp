export const VERTEX = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;

/** Raymarched liquid gold that can set into a coin or break into a ring of droplets. */
export const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uScale, uCoin, uSwarm, uSpin, uTilt, uPointerOn;
uniform vec3 uCenter, uPointer, uTint;
uniform vec4 uRipple;

float smin(float a, float b, float k){ float h = clamp(.5 + .5*(b-a)/k, 0., 1.); return mix(b, a, h) - k*h*(1.-h); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; return length(pa - ba*clamp(dot(pa,ba)/dot(ba,ba), 0., 1.)); }

float rupee(vec2 p){
  float d = min(seg(p, vec2(-.30,.42), vec2(.30,.42)), seg(p, vec2(-.30,.20), vec2(.30,.20)));
  vec2 q = p - vec2(-.10,.20);
  float bowl = q.x > 0. ? abs(length(q) - .22) : min(length(q - vec2(0.,.22)), length(q + vec2(0.,.22)));
  d = min(d, bowl);
  d = min(d, seg(p, vec2(-.10,-.02), vec2(-.28,-.02)));
  return min(d, seg(p, vec2(-.24,-.03), vec2(.17,-.46)));
}

float coin(vec3 p){
  float r = length(p.xy);
  float h = .115 + .035*r*r;
  vec2 d = vec2(r - 1.0 + .04, abs(p.z) - h + .04);
  float body = min(max(d.x, d.y), 0.) + length(max(d, 0.)) - .04;
  float face = abs(p.z) - h;
  float rim = max(abs(r - .90) - .038, abs(face) - .03);
  float a = atan(p.y, p.x), step_ = 6.2831853/44.;
  float ba = mod(a, step_) - step_*.5;
  float beads = length(vec3(cos(ba)*r - .79, sin(ba)*r, face)) - .028;
  vec2 s = p.xy; if (p.z < 0.) s.x = -s.x;
  float mark = max(rupee(s*.92) - .048, abs(face) - .045);
  body += r > .94 ? .004*sin(a*90.) : 0.;
  return smin(body, min(min(rim, beads), mark), .018);
}

float liquid(vec3 p){
  float d = length(p) - .66 + .045*sin(3.2*p.x + uTime*1.4)*sin(3.0*p.y + uTime*1.1)*sin(3.4*p.z + uTime*.8);
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    vec3 c = vec3(sin(uTime*(.33 + f*.07) + f*2.1)*.84, cos(uTime*(.29 + f*.05) + f*1.3)*.92, sin(uTime*(.23 + f*.04) + f)*.45);
    d = smin(d, length(p - c) - (.17 + .13*fract(f*.37)), .42);
  }
  return d;
}

float swarm(vec3 p){
  float d = 10.;
  for (int i = 0; i < 16; i++) {
    float f = float(i), a = f/16.*6.2831853 + uTime*.16;
    float r = 1.55 + .14*sin(f*3. + uTime);
    vec3 c = vec3(cos(a)*r*1.28, sin(a)*r*.76, sin(a*2. + uTime*.6)*.3);
    d = smin(d, length(p - c) - (.085 + .085*fract(f*.618)), .2);
  }
  return d;
}

float map(vec3 w){
  vec3 p = (w - uCenter)/uScale;
  p.xz *= rot(uSpin);
  p.yz *= rot(uTilt);
  float d;
  if (uCoin > .999) d = coin(p);
  else if (uSwarm > .999) d = swarm(p);
  else {
    d = liquid(p);
    if (uCoin > .001) d = mix(d, coin(p), uCoin);
    if (uSwarm > .001) d = mix(d, swarm(p), uSwarm);
  }
  d *= uScale;
  if (uPointerOn > .01) d = smin(d, length(w - uPointer) - .2*uPointerOn, .42);
  if (uRipple.w < 2.4) {
    float l = distance(w, uRipple.xyz);
    d += .032*sin(17.*l - 15.*uRipple.w)*exp(-1.9*uRipple.w)*exp(-.9*l);
  }
  return d;
}

vec3 normalAt(vec3 p){
  const vec2 e = vec2(1., -1.)*.0025;
  return normalize(e.xyy*map(p+e.xyy) + e.yyx*map(p+e.yyx) + e.yxy*map(p+e.yxy) + e.xxx*map(p+e.xxx));
}

/* The studio the gold reflects: a few soft boxes in a wine-red room. */
vec3 room(vec3 r){
  vec3 c = mix(vec3(.045,.006,.016), vec3(.42,.13,.10), smoothstep(-.9, .9, r.y));
  float a = atan(r.x, r.z);
  c += vec3(2.1,1.85,1.45)*smoothstep(.42,.72,r.y)*smoothstep(1.5,.5,abs(a - .5));
  c += vec3(1.7,1.35,.95)*smoothstep(.34,.12,abs(a + 1.25))*smoothstep(1.0,.2,abs(r.y));
  c += vec3(1.1,.95,.8)*smoothstep(.45,.1,abs(a - 1.7))*smoothstep(.9,.1,abs(r.y - .1));
  c += vec3(.95,.72,.46)*smoothstep(.55, 1., r.z)*smoothstep(-.35,.55, r.y - r.x*.6);
  c += vec3(.5,.28,.12)*pow(max(dot(r, normalize(vec3(.3,-.7,.6))), 0.), 3.);
  c += vec3(3.0,2.5,1.8)*pow(max(dot(r, normalize(vec3(-.45,.55,.7))), 0.), 70.);
  return c;
}

vec3 aces(vec3 x){ return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); }

void main(){
  vec2 uv = (gl_FragCoord.xy - .5*uRes)/uRes.y;
  vec3 ro = vec3(0., 0., 5.), rd = normalize(vec3(uv, -1.6));

  vec2 onPlane = uv*5./1.6 - uCenter.xy;
  float glow = exp(-dot(onPlane, onPlane)*.32/(uScale*uScale));
  vec3 col = mix(vec3(.075,.008,.030), vec3(.165,.022,.058), smoothstep(1.25, .0, length(uv - vec2(.25,.25))));
  col += vec3(.20,.085,.012)*glow*.75;

  float bound = 2.55*uScale;
  if (uPointerOn > .01) bound = max(bound, distance(uPointer, uCenter) + .5);
  vec3 oc = ro - uCenter;
  float b = dot(oc, rd), h = b*b - (dot(oc, oc) - bound*bound);

  if (h > 0.) {
    float t = max(0., -b - sqrt(h)), far = -b + sqrt(h), near = 10., nearT = t;
    bool hit = false;
    float px = 1.6/uRes.y;
    for (int i = 0; i < 72; i++) {
      float d = map(ro + rd*t);
      float cover = d/(t*px);
      if (cover < near) { near = cover; nearT = t; }
      if (d < .0015*t) { hit = true; break; }
      t += d*.82;
      if (t > far) break;
    }
    float alpha = hit ? 1. : 1. - smoothstep(.2, 1.4, near);
    if (alpha > .001) {
      vec3 p = ro + rd*(hit ? t : nearT), n = normalAt(p), r = reflect(rd, n);
      float facing = clamp(dot(n, -rd), 0., 1.);
      vec3 f = uTint + (1. - uTint)*pow(1. - facing, 5.);
      float ao = clamp(map(p + n*.14)/.14, 0., 1.);
      vec3 metal = room(r)*f*(.34 + .66*ao);
      metal += uTint*uTint*.05;
      col = mix(col, pow(aces(metal*1.08), vec3(.4545)), alpha);
    }
  }

  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)) + uTime)*43758.5453) - .5)/90.;
  gl_FragColor = vec4(col, 1.);
}
`;
