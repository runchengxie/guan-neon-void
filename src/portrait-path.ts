// Avatar keys stay root-relative in game data. Resolve only at the DOM boundary.
export function portraitPath(path: string): string {
  return path.startsWith('/avatars/') ? `.${path}` : path;
}
