// In development Three supplies the original strings directly.
declare const __SHADER_ASSET__: string;
export let shaders: string[] = [];

export async function loadShaders() {
  if (!import.meta.env.PROD) return;
  const response = await fetch(__SHADER_ASSET__);
  if (!response.ok) throw new Error('Could not load the shader library');
  shaders = await response.json();
}
