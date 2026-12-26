/* 2D surface-flow solver behind the flood test. Build: sh tools/build_solver.sh
 *
 * Local inertial form of the shallow water equations (Bates, Horritt & Fewtrell 2010) with the q-centred
 * term of de Almeida et al. 2012. It balances gravity and Manning friction like the HEC-RAS 2D diffusion
 * wave option, but it is NOT HEC-RAS. SI units. Regular square cells. */
#define MAX 320000
#define G 9.81f
#define DRY 1e-3f
#define TH 0.8f
#define X(n) __attribute__((export_name(#n)))
static float z[MAX], h[MAX], n[MAX], fx[MAX], fy[MAX], qxa[MAX], qya[MAX], qxb[MAX], qyb[MAX], sc[MAX], hx[MAX], vx[MAX], on[MAX];
static float *qx = qxa, *qy = qya, *nx = qxb, *ny = qyb;
static int R, W, lo[4096], hi[4096]; static float dx;
static int eN, eI[20000]; static float eS[20000]; static double inV, outV;
X(z_ptr) float *z_ptr(void) { return z; }   X(h_ptr) float *h_ptr(void) { return h; }
X(qx_ptr) float *qx_ptr(void) { return qx; } X(qy_ptr) float *qy_ptr(void) { return qy; }   /* flow through the right and lower cell sides, m2/s; swaps every step */
X(n_ptr) float *n_ptr(void) { return n; }   X(on_ptr) float *on_ptr(void) { return on; }
X(hmax_ptr) float *hmax_ptr(void) { return hx; } X(vmax_ptr) float *vmax_ptr(void) { return vx; }
X(in_vol) double in_vol(void) { return inV; } X(out_vol) double out_vol(void) { return outV; }
static inline float mx(float a, float b) { return a > b ? a : b; }
static inline float mn(float a, float b) { return a < b ? a : b; }
static inline float ab(float a) { return __builtin_fabsf(a); }
static inline float cbrt_(float x) {                       /* bit estimate, then two Newton steps: error < 1e-5 */
  union { float f; unsigned i; } u = { x }; u.i = (unsigned)((float)u.i * 0.33333333f) + 709921077u; float y = u.f;
  y = (2.f * y + x / (y * y)) * .33333333f; return (2.f * y + x / (y * y)) * .33333333f;
}
/* open: 1 = water may leave round the outside, 0 = closed box */
X(setup) void setup(int rows, int cols, float cell, int open) {
  R = rows; W = cols; dx = cell; eN = 0; inV = outV = 0;
  for (int i = 0; i < R * W; i++) h[i] = fx[i] = fy[i] = qxa[i] = qya[i] = qxb[i] = qyb[i] = hx[i] = vx[i] = 0, sc[i] = 1;
  for (int r = 0; r < R; r++) {
    lo[r] = W; hi[r] = 0;
    for (int c = 0; c < W; c++) { int i = r * W + c; if (on[i] == 0) continue;
      if (c < lo[r]) lo[r] = c; hi[r] = c + 1;
      fx[i] = on[i + 1]; fy[i] = on[i + W];
      int k[4] = { 1, -1, W, -W };
      if (open) for (int m = 0; m < 4; m++) if (on[i + k[m]] == 0) {
        float s = on[i - k[m]] ? (z[i - k[m]] - z[i]) / dx : 0; eI[eN] = i; eS[eN++] = mx(.002f, mn(s, .1f)); }
    }
  }
}
X(clear_edges) void clear_edges(void) { eN = 0; }
X(add_edge) void add_edge(int i, float s) { eI[eN] = i; eS[eN++] = s; }
static void face(int a, int b, int o, float dt, const float *restrict q, float *restrict nq, const float *restrict f) {
  const float *restrict Z = z, *restrict D = h, *restrict N = n;
  float gd = G * dt, gx = gd / dx;
  _Pragma("clang loop vectorize(enable) vectorize_width(4)")
  for (int i = a; i < b; i++) {
    float zi = Z[i], zj = Z[i + o], hi_ = D[i], hj = D[i + o];
    float hf = mx(zi + hi_, zj + hj) - mx(zi, zj), ok = (hf > DRY && f[i] > 0) ? 1.f : 0.f, H = mx(hf, DRY);
    float q0 = TH * q[i] + (1 - TH) * .5f * (q[i - o] + q[i + o]), r = .5f * (N[i] + N[i + o]);
    float v = (q0 - gx * H * ((zj - zi) + (hj - hi_))) / (1.f + gd * r * r * ab(q[i]) / (H * H * cbrt_(H)));
    float c = H * __builtin_sqrtf(G * H);                   /* no faster than critical flow */
    nq[i] = ok * mx(-c, mn(c, v));
  }
}
/* rain in m/s on every cell; nI point inflows: index, m3/s. Returns the time step used. */
static int pI[256]; static float pQ[256];
X(in_idx) int *in_idx(void) { return pI; } X(in_q) float *in_q(void) { return pQ; }
X(step) float step(float rain, int nI, float dtMax) {
  float hm = .05f; int cells = 0;
  for (int r = 0; r < R; r++) { _Pragma("clang loop vectorize(enable) vectorize_width(4)") for (int i = r * W + lo[r]; i < r * W + hi[r]; i++) hm = mx(hm, h[i]); }
  float dt = mn(dtMax, .6f * dx / __builtin_sqrtf(G * hm)), f = dt / dx, g = dx / dt, add = rain * dt;
  for (int r = 0; r < R; r++) if (hi[r] > lo[r]) { int a = r * W + lo[r], b = r * W + hi[r]; face(a, b, 1, dt, qx, nx, fx); face(a, b, W, dt, qy, ny, fy); }
  for (int r = 0; r < R; r++) { const float *restrict x = nx, *restrict y = ny; float *restrict s = sc;   /* never take out more than a cell holds */
    for (int i = r * W + lo[r]; i < r * W + hi[r]; i++) {
      float out = mx(x[i], 0) + mx(-x[i - 1], 0) + mx(y[i], 0) + mx(-y[i - W], 0); s[i] = mn(1.f, h[i] * g / mx(out, 1e-12f)); } }
  for (int r = 0; r < R; r++) { float *restrict x = nx, *restrict y = ny; const float *restrict s = sc;
    for (int i = r * W + lo[r]; i < r * W + hi[r]; i++) { x[i] *= x[i] > 0 ? s[i] : s[i + 1]; y[i] *= y[i] > 0 ? s[i] : s[i + W]; } }
  for (int r = 0; r < R; r++) { const float *restrict x = nx, *restrict y = ny; float *restrict H = h, *restrict A = hx, *restrict V = vx; float cnt = 0;
    for (int i = r * W + lo[r]; i < r * W + hi[r]; i++) {
      float v = mx(0, H[i] + ((x[i - 1] - x[i]) + (y[i - W] - y[i])) * f) + add * on[i]; H[i] = v; A[i] = mx(A[i], v); cnt += on[i];
      float d = .5f / mx(v, .05f), u = (x[i - 1] + x[i]) * d, w = (y[i - W] + y[i]) * d, k = v > .05f ? __builtin_sqrtf(u * u + w * w) : 0; V[i] = mx(V[i], k); }
    cells += (int)cnt; }
  double A = (double)dx * dx; inV += (double)add * cells * A;
  for (int k = 0; k < nI; k++) { h[pI[k]] += pQ[k] * dt / (float)A; inV += (double)pQ[k] * dt; }
  for (int k = 0; k < eN; k++) { int i = eI[k]; float H = h[i]; if (H <= DRY) continue;   /* free outflow round the outside */
    float c3 = cbrt_(H), q = mn(H * c3 * c3 * __builtin_sqrtf(eS[k]) / n[i], H * __builtin_sqrtf(G * H)), e = mn(H, q * f); h[i] = H - e; outV += (double)e * A; }
  float *t = qx; qx = nx; nx = t; t = qy; qy = ny; ny = t; return dt;
}
X(volume) double volume(void) { double s = 0; for (int r = 0; r < R; r++) for (int i = r * W + lo[r]; i < r * W + hi[r]; i++) s += h[i]; return s * dx * dx; }
