// Read a single asynchronous timer at a time. Polling before availability can stall the GPU.
export class GpuTiming {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery | null = null;
  private recording = false;
  private count = 0;
  private sum = 0;
  private next = 0;
  private sampled = -Infinity;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    gl.canvas.addEventListener('webglcontextrestored', () => {
      this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this.pending = null;
      this.count = this.sum = 0;
    });
  }

  begin(now: number) {
    const { gl, ext } = this;
    if (!ext || now < this.next || gl.isContextLost()) return;
    this.next = now + 250;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT) || now - this.sampled > 3000) {
      this.sum = this.count = 0;
      if (this.pending) gl.deleteQuery(this.pending);
      this.pending = null;
      this.sampled = now;
    }
    if (this.pending) {
      if (!gl.getQueryParameter(this.pending, gl.QUERY_RESULT_AVAILABLE)) return;
      const ms = gl.getQueryParameter(this.pending, gl.QUERY_RESULT) / 1e6;
      if (Number.isFinite(ms) && ms > 0) {
        this.count++;
        this.sum += ms;
        this.sampled = now;
        if (this.count >= 12) {
          this.count /= 2;
          this.sum /= 2;
        }
      }
      gl.deleteQuery(this.pending);
      this.pending = null;
    }
    if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    this.pending = gl.createQuery();
    if (!this.pending) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.pending);
    this.recording = true;
  }

  end() {
    if (!this.recording || !this.ext) return;
    this.recording = false;
    if (!this.gl.isContextLost()) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
  }

  mean(now: number) {
    return this.count >= 3 && now - this.sampled < 3000 ? this.sum / this.count : null;
  }
}
